/**
 * Email notifications: a database outbox plus a background sender.
 *
 * - queueEmail() writes a row (optionally inside the caller's transaction) – it never talks to the mail server,
 *   so requests stay fast and still succeed when SMTP is down.
 * - The worker claims due rows with SKIP LOCKED, sends them, and retries failures with back-off
 *   (1, 5, 15, 60 min) before marking them FAILED. Delivery is at-least-once: a crash between "sent" and
 *   "marked sent" can repeat one email; `dedupeKey` prevents duplicates for the same event otherwise.
 * - Everything is a no-op unless EMAIL_ENABLED=true.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { env } from "../../config/env.js";
import { logger } from "../../utils/logger.js";
import { reportRef } from "../../utils/http.js";
import { deliver } from "./mailer.js";
import { matchFoundEmail, type EmailContent } from "./templates.js";

type Db = Prisma.TransactionClient | typeof prisma;

export const MAX_EMAIL_ATTEMPTS = 5;
const RETRY_MINUTES = [1, 5, 15, 60];
const STALE_SENDING_MS = 10 * 60_000;

export type QueueEmailInput = { userId?: string | null; toEmail: string; template: string; dedupeKey: string } & EmailContent;

/** Add an email to the outbox. Returns false if it is a duplicate (same dedupeKey) or email is disabled. */
export async function queueEmail(input: QueueEmailInput, db: Db = prisma) {
  if (!env.EMAIL_ENABLED) return false;
  // createMany + skipDuplicates = INSERT … ON CONFLICT DO NOTHING: safe inside a transaction (a failed
  // unique insert would abort the caller's transaction).
  const r = await db.emailOutbox.createMany({
    data: [{ userId: input.userId ?? null, toEmail: input.toEmail, template: input.template, dedupeKey: input.dedupeKey, subject: input.subject, textBody: input.text, htmlBody: input.html }],
    skipDuplicates: true,
  });
  if (r.count) setImmediate(() => kick());
  return r.count > 0;
}

// ---------------------------------------------------------------- events

type MatchFoundEvent = {
  matchId: string;
  score: number;
  lost: { name: string; refNo: number; creator: { id: string; email: string; displayName: string; isActive: boolean; notifyMatches: boolean; emailNotifications: boolean } };
  found: { name: string; refNo: number; eventDate: Date; category: { name: string }; location: { name: string } };
};

/** "Your lost item may have been found" – to the lost report's owner, once per match. */
export async function queueMatchFoundEmail(e: MatchFoundEvent, db: Db = prisma) {
  const owner = e.lost.creator;
  if (!owner.isActive || !owner.notifyMatches || !owner.emailNotifications) return false;
  const content = matchFoundEmail({
    recipientName: owner.displayName,
    lostName: e.lost.name,
    lostRef: reportRef("LOST", e.lost.refNo),
    foundName: e.found.name,
    foundRef: reportRef("FOUND", e.found.refNo),
    category: e.found.category.name,
    location: e.found.location.name,
    foundDate: e.found.eventDate.toISOString().slice(0, 10),
    score: e.score,
    matchId: e.matchId,
  });
  return queueEmail({ userId: owner.id, toEmail: owner.email, template: "match-found", dedupeKey: `match-found:${e.matchId}`, ...content }, db);
}

// ---------------------------------------------------------------- sender

/** SENDING rows untouched for 10 minutes were abandoned by a crash/restart: put them back in the queue. */
export async function reclaimStaleEmails() {
  // Same UTC rule as the matching queue: stored timestamps are UTC, so compare with UTC.
  await prisma.$executeRaw`
    UPDATE "EmailOutbox" SET status = 'PENDING'::"EmailStatus", "updatedAt" = (now() AT TIME ZONE 'UTC')
    WHERE status = 'SENDING'::"EmailStatus" AND "updatedAt" < (now() AT TIME ZONE 'UTC') - make_interval(secs => ${STALE_SENDING_MS / 1000}::float8)`;
}

/** Send due emails (up to `limit`). Returns how many were attempted. */
export async function processEmailQueue(limit = 20) {
  if (!env.EMAIL_ENABLED) return 0;
  await reclaimStaleEmails();
  let attempted = 0;
  for (let i = 0; i < limit; i++) {
    const rows = await prisma.$queryRaw<{ id: string; toEmail: string; subject: string; textBody: string; htmlBody: string; attempts: number }[]>`
      UPDATE "EmailOutbox" SET status = 'SENDING'::"EmailStatus", attempts = attempts + 1, "updatedAt" = (now() AT TIME ZONE 'UTC')
      WHERE id = (
        SELECT id FROM "EmailOutbox" WHERE status = 'PENDING'::"EmailStatus" AND "runAfter" <= (now() AT TIME ZONE 'UTC')
        ORDER BY "createdAt" LIMIT 1 FOR UPDATE SKIP LOCKED
      )
      RETURNING id, "toEmail", subject, "textBody", "htmlBody", attempts`;
    const job = rows[0];
    if (!job) break;
    attempted++;
    try {
      await deliver({ to: job.toEmail, subject: job.subject, text: job.textBody, html: job.htmlBody });
      await prisma.emailOutbox.update({ where: { id: job.id }, data: { status: "SENT", sentAt: new Date(), lastError: null } });
    } catch (error) {
      const failed = job.attempts >= MAX_EMAIL_ATTEMPTS;
      const delayMin = RETRY_MINUTES[Math.min(job.attempts - 1, RETRY_MINUTES.length - 1)];
      await prisma.emailOutbox.update({
        where: { id: job.id },
        data: { status: failed ? "FAILED" : "PENDING", lastError: String((error as Error).message).slice(0, 500), runAfter: new Date(Date.now() + delayMin * 60_000) },
      }).catch(() => undefined);
      logger.warn(failed ? "Email failed permanently" : "Email send failed; will retry", { emailId: job.id, attempt: job.attempts, error: (error as Error).message });
    }
  }
  return attempted;
}

let timer: NodeJS.Timeout | null = null;
let running = false;
let kicked = false;

export function startEmailWorker() {
  if (timer || !env.EMAIL_ENABLED) return;
  timer = setInterval(() => void tick(), env.EMAIL_WORKER_INTERVAL_MS);
  timer.unref();
  logger.info("Email worker started", { transport: env.EMAIL_TRANSPORT, intervalMs: env.EMAIL_WORKER_INTERVAL_MS });
}

/** Stop scheduling and wait (up to `timeoutMs`) for an in-flight batch. */
export async function stopEmailWorker(timeoutMs = 10_000) {
  if (timer) clearInterval(timer);
  timer = null;
  const deadline = Date.now() + timeoutMs;
  while (running && Date.now() < deadline) await new Promise((r) => setTimeout(r, 100));
  return !running;
}

function kick() {
  if (!timer) return; // tests drive processEmailQueue() directly
  if (running) {
    kicked = true;
    return;
  }
  void tick();
}

async function tick() {
  if (running) return;
  running = true;
  try {
    do {
      if (!timer) break;
      kicked = false;
      await processEmailQueue();
    } while (kicked);
  } catch (error) {
    logger.error("Email worker tick failed", { error });
  } finally {
    running = false;
  }
}
