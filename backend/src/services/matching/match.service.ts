import { createHash } from "node:crypto";
import type { MatchStatus, Prisma, ReportStatus } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { env } from "../../config/env.js";
import { HttpError } from "../../utils/http-error.js";
import { logger } from "../../utils/logger.js";
import { paginate, paged, reportRef } from "../../utils/http.js";
import { isAdminRole } from "../../utils/roles.js";
import { getSettings } from "../config.service.js";
import { embedText, embedTexts, ensureEmbeddings } from "../ai.service.js";
import { audit } from "../audit.service.js";
import { notify, NotificationType } from "../notification.service.js";
import { queueMatchFoundEmail } from "../email/email.service.js";
import { clipPrompt, DISTRACTOR_PROMPTS, distractorPrompt, scoreMatch, SCORING_VERSION, type MatchInput } from "./engine.js";

type Tx = Prisma.TransactionClient | typeof prisma;

/** Report statuses that participate in matching. */
export const MATCHABLE: Record<"LOST" | "FOUND", ReportStatus[]> = {
  LOST: ["OPEN"],
  FOUND: ["OPEN", "UNDER_REVIEW"],
};
export const ACTIVE_MATCH: MatchStatus[] = ["SUGGESTED", "VIEWED", "CONFIRMED"];

const reportInclude = {
  category: true,
  location: true,
  images: { where: { kind: "ITEM_IMAGE" as const }, include: { embedding: true }, orderBy: { createdAt: "asc" as const } },
} satisfies Prisma.ItemReportInclude;
type ReportWithRelations = Prisma.ItemReportGetPayload<{ include: typeof reportInclude }>;

export function reportFingerprint(r: {
  type: string; name: string; description: string; brand?: string | null; color?: string | null; identifyingMarks?: string | null;
  additionalInfo?: string | null; categoryId: string; locationId: string; eventDate: Date; imageShas?: string[];
}) {
  const payload = JSON.stringify([r.type, r.name, r.description, r.brand ?? "", r.color ?? "", r.identifyingMarks ?? "", r.additionalInfo ?? "", r.categoryId, r.locationId, r.eventDate.toISOString().slice(0, 10), [...(r.imageShas ?? [])].sort()]);
  return createHash("sha256").update(payload).digest("hex").slice(0, 32);
}

function toInput(r: ReportWithRelations, textEmbedding?: number[]): MatchInput {
  return {
    id: r.id, name: r.name, description: r.description, brand: r.brand, color: r.color, identifyingMarks: r.identifyingMarks, additionalInfo: r.additionalInfo,
    categoryId: r.categoryId, categoryName: r.category.name, locationId: r.locationId, locationName: r.location.name, building: r.location.building, floor: r.location.floor,
    eventDate: r.eventDate,
    imageHashes: r.images.map((i) => i.perceptualHash).filter((h): h is string => !!h),
    embeddings: r.images.map((i) => i.embedding?.vector).filter((v): v is number[] => !!v && v.length > 0),
    textEmbedding,
  };
}

// ---------------------------------------------------------------- job queue (async, DB-backed)

export async function enqueueMatching(reportId: string, tx: Tx = prisma) {
  const pending = await tx.matchJob.findFirst({ where: { reportId, status: "PENDING" } });
  if (!pending) await tx.matchJob.create({ data: { reportId } });
  setImmediate(() => kickWorker());
}

let timer: NodeJS.Timeout | null = null;
let running = false;
let kicked = false;

export function startMatchWorker() {
  if (timer || !env.MATCH_WORKER_ENABLED) return;
  timer = setInterval(() => void tick(), env.MATCH_WORKER_INTERVAL_MS);
  timer.unref();
  logger.info("Match worker started", { intervalMs: env.MATCH_WORKER_INTERVAL_MS });
}
/** Stop scheduling new ticks and wait (up to `timeoutMs`) for a batch that is already running to finish. */
export async function stopMatchWorker(timeoutMs = 10_000) {
  if (timer) clearInterval(timer);
  timer = null;
  const deadline = Date.now() + timeoutMs;
  while (running && Date.now() < deadline) await new Promise((r) => setTimeout(r, 100));
  return !running;
}
function kickWorker() {
  if (!timer) return; // in tests the worker is driven explicitly via processPendingJobs()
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
      if (!timer) break; // stopping: don't start another batch
      kicked = false;
      await processPendingJobs(25);
    } while (kicked);
  } catch (error) {
    logger.error("Match worker tick failed", { error });
  } finally {
    running = false;
  }
}

/** A RUNNING job not touched for this long is assumed abandoned (the process crashed or was restarted mid-job). */
export const STALE_JOB_MS = 10 * 60_000;
const MAX_JOB_ATTEMPTS = 3;

/**
 * Put abandoned RUNNING jobs back in the queue, or mark them FAILED once they have used all their attempts.
 * Without this a job interrupted by a crash or restart stays RUNNING forever and its report is never rescored.
 */
export async function reclaimStaleJobs(staleMs = STALE_JOB_MS) {
  const stale = { status: "RUNNING" as const, updatedAt: { lt: new Date(Date.now() - staleMs) } };
  const failed = await prisma.matchJob.updateMany({ where: { ...stale, attempts: { gte: MAX_JOB_ATTEMPTS } }, data: { status: "FAILED", lastError: "Abandoned while running (the API stopped mid-job)" } });
  const retried = await prisma.matchJob.updateMany({ where: stale, data: { status: "PENDING", runAfter: new Date() } });
  if (failed.count || retried.count) logger.warn("Reclaimed abandoned matching jobs", { retried: retried.count, failed: failed.count });
  return { retried: retried.count, failed: failed.count };
}

/** Claim and process queued jobs. Uses SKIP LOCKED so multiple workers never process the same job. */
export async function processPendingJobs(limit = 25) {
  await reclaimStaleJobs();
  let processed = 0;
  for (let i = 0; i < limit; i++) {
    // Timestamps are stored as UTC in TIMESTAMP (no time zone) columns, so the database clock must be read as
    // UTC too: a bare now() is converted with the server's TimeZone setting (e.g. Asia/Kolkata), which shifted
    // these values by hours on machines whose PostgreSQL isn't set to UTC.
    const rows = await prisma.$queryRaw<{ id: string; reportId: string; attempts: number }[]>`
      UPDATE "MatchJob" SET status = 'RUNNING'::"JobStatus", attempts = attempts + 1, "updatedAt" = (now() AT TIME ZONE 'UTC')
      WHERE id = (
        SELECT id FROM "MatchJob" WHERE status = 'PENDING'::"JobStatus" AND "runAfter" <= (now() AT TIME ZONE 'UTC')
        ORDER BY "createdAt" LIMIT 1 FOR UPDATE SKIP LOCKED
      )
      RETURNING id, "reportId", attempts`;
    const job = rows[0];
    if (!job) break;
    try {
      await runMatchingForReport(job.reportId);
      await prisma.matchJob.delete({ where: { id: job.id } });
    } catch (error) {
      const failed = job.attempts >= MAX_JOB_ATTEMPTS;
      await prisma.matchJob.update({
        where: { id: job.id },
        data: { status: failed ? "FAILED" : "PENDING", lastError: String((error as Error).message).slice(0, 500), runAfter: new Date(Date.now() + 30_000) },
      }).catch(() => undefined);
      logger.error("Matching job failed", { jobId: job.id, reportId: job.reportId, error });
    }
    processed++;
  }
  return processed;
}

// ---------------------------------------------------------------- core matching

export async function runMatchingForReport(reportId: string) {
  const settings = await getSettings();
  await ensureEmbeddings(reportId); // no-op unless AI is enabled and reachable
  const report = await prisma.itemReport.findUnique({ where: { id: reportId }, include: reportInclude });
  if (!report) return { created: 0, updated: 0, removed: 0 };

  const side = report.type === "LOST" ? "lostReportId" : "foundReportId";
  if (!MATCHABLE[report.type].includes(report.status)) {
    // Report is no longer active – withdraw unreviewed suggestions (reviewed ones are kept for history).
    const removed = await prisma.itemMatch.deleteMany({ where: { [side]: reportId, status: { in: ["SUGGESTED", "VIEWED"] } } });
    return { created: 0, updated: 0, removed: removed.count };
  }

  const oppositeType = report.type === "LOST" ? "FOUND" : "LOST";
  const windowMs = settings.matching.dateWindowDays * 86_400_000;
  const loadCandidates = () =>
    prisma.itemReport.findMany({
      where: {
        type: oppositeType,
        status: { in: MATCHABLE[oppositeType] },
        creatorId: { not: report.creatorId },
        eventDate: { gte: new Date(report.eventDate.getTime() - windowMs), lte: new Date(report.eventDate.getTime() + windowMs) },
      },
      include: reportInclude,
      orderBy: { createdAt: "desc" },
      take: 1000,
    });
  let candidates = await loadCandidates();
  if (env.AI_ENABLED) {
    const missing = candidates.filter((c) => c.images.some((i) => !i.embedding));
    for (const c of missing) await ensureEmbeddings(c.id);
    if (missing.length) candidates = await loadCandidates(); // pick up the vectors just stored
  }

  const existing = await prisma.itemMatch.findMany({ where: { [side]: reportId } });
  const existingByPair = new Map(existing.map((m) => [`${m.lostReportId}:${m.foundReportId}`, m]));
  // CLIP description-to-photo: embed the text of photo-less reports that face a report with photos.
  const hasVectors = (r: ReportWithRelations) => r.images.some((i) => (i.embedding?.vector.length ?? 0) > 0);
  const textVectors = new Map<string, number[]>();
  let textDistractors: Record<string, number[]> | undefined;
  if (env.AI_ENABLED) {
    const needText = hasVectors(report) ? candidates.filter((c) => !hasVectors(c)) : candidates.some(hasVectors) ? [report] : [];
    if (needText.length) {
      const families = Object.keys(DISTRACTOR_PROMPTS);
      textDistractors = (await embedTexts(Object.fromEntries(families.map((f) => [f, distractorPrompt(f)])))) ?? undefined;
      if (textDistractors) for (const r of needText) { const v = await embedText(clipPrompt(r)); if (v) textVectors.set(r.id, v); }
    }
  }
  const opts = { weights: settings.matching.weights, unknownSignalCredit: settings.matching.unknownSignalCredit, imageEnabled: env.AI_ENABLED, textDistractors };

  let created = 0, updated = 0, removed = 0;
  const seen = new Set<string>();
  for (const c of candidates) {
    const lost = report.type === "LOST" ? report : c;
    const found = report.type === "LOST" ? c : report;
    const result = scoreMatch(toInput(lost, textVectors.get(lost.id)), toInput(found, textVectors.get(found.id)), opts);
    const key = `${lost.id}:${found.id}`;
    seen.add(key);
    const prev = existingByPair.get(key);
    const fingerprint = createHash("sha256").update(`${lost.matchFingerprint ?? ""}|${found.matchFingerprint ?? ""}`).digest("hex").slice(0, 32);
    const data = { score: result.score, signals: result.signals as unknown as Prisma.InputJsonValue, reasons: result.reasons, differences: result.differences, scoringVersion: SCORING_VERSION, fingerprint, calculatedAt: new Date() };

    if (result.score >= settings.matching.threshold) {
      if (!prev) {
        // FR-MATCH-05: the unique (lost, found) constraint prevents duplicates even under concurrency.
        const createdRow = await prisma.itemMatch.upsert({
          where: { lostReportId_foundReportId: { lostReportId: lost.id, foundReportId: found.id } },
          update: data,
          create: { ...data, lostReportId: lost.id, foundReportId: found.id },
          include: { lostReport: { include: { creator: true } } },
        });
        created++;
        if (createdRow.lostReport.creator.notifyMatches && createdRow.lostReport.creator.isActive) {
          await notify({
            userId: lost.creatorId,
            type: NotificationType.MATCH_FOUND,
            title: "A potential match was found for your lost item",
            message: `"${found.name}" (${reportRef("FOUND", found.refNo)}) looks ${result.score}% similar to your report "${lost.name}". Review it and submit a claim if it is yours.`,
            entityType: "MATCH",
            entityId: createdRow.id,
          });
          // "Your lost item may have been found" email (no-op unless email is enabled and the owner wants it).
          await queueMatchFoundEmail({ matchId: createdRow.id, score: result.score, lost: { ...lost, creator: createdRow.lostReport.creator }, found });
        }
      } else {
        // OQ-11: a dismissal holds until either report's matching fields change.
        const resetDismissal = prev.status === "DISMISSED" && prev.fingerprint !== fingerprint;
        await prisma.itemMatch.update({ where: { id: prev.id }, data: { ...data, ...(resetDismissal ? { status: "SUGGESTED", reviewedById: null, reviewedAt: null, reviewNote: null } : {}) } });
        updated++;
      }
    } else if (prev) {
      if (prev.status === "SUGGESTED" || prev.status === "VIEWED") {
        await prisma.itemMatch.delete({ where: { id: prev.id } });
        removed++;
      } else {
        await prisma.itemMatch.update({ where: { id: prev.id }, data });
        updated++;
      }
    }
  }
  // Pairs whose counterpart is no longer a candidate (closed, out of window…)
  for (const prev of existing) {
    if (!seen.has(`${prev.lostReportId}:${prev.foundReportId}`) && (prev.status === "SUGGESTED" || prev.status === "VIEWED")) {
      await prisma.itemMatch.delete({ where: { id: prev.id } });
      removed++;
    }
  }
  return { created, updated, removed };
}

/** Admin: re-queue every active report (e.g. after changing weights / threshold). */
export async function refreshAllMatches(actorId: string) {
  const reports = await prisma.itemReport.findMany({ where: { OR: [{ type: "LOST", status: { in: MATCHABLE.LOST } }, { type: "FOUND", status: { in: MATCHABLE.FOUND } }] }, select: { id: true } });
  for (const r of reports) await enqueueMatching(r.id);
  await audit({ actorId, action: "MATCHES_REFRESHED", targetType: "ItemMatch", after: { queuedReports: reports.length } });
  return reports.length;
}

// ---------------------------------------------------------------- queries

const matchInclude = {
  lostReport: { include: { category: true, location: true, creator: { select: { id: true, displayName: true } }, images: { where: { kind: "ITEM_IMAGE" as const }, select: { id: true }, take: 1 } } },
  foundReport: { include: { category: true, location: true, creator: { select: { id: true, displayName: true } }, images: { where: { kind: "ITEM_IMAGE" as const }, select: { id: true }, take: 1 } } },
  reviewedBy: { select: { id: true, displayName: true } },
} satisfies Prisma.ItemMatchInclude;
type MatchRow = Prisma.ItemMatchGetPayload<{ include: typeof matchInclude }>;

function summarizeReport(r: MatchRow["lostReport"], hideMarks: boolean) {
  return {
    id: r.id, ref: reportRef(r.type, r.refNo), type: r.type, name: r.name, description: r.description, brand: r.brand, color: r.color,
    identifyingMarks: hideMarks ? null : r.identifyingMarks, identifyingMarksHidden: hideMarks && !!r.identifyingMarks,
    status: r.status, eventDate: r.eventDate, approximateTime: r.approximateTime,
    category: { id: r.category.id, name: r.category.name }, location: { id: r.location.id, name: r.location.name },
    creator: r.creator, imageId: r.images[0]?.id ?? null,
  };
}

export async function serializeMatch(m: MatchRow, viewer: { id: string; role: string }) {
  const settings = await getSettings();
  const isAdmin = isAdminRole(viewer.role);
  const hideFoundMarks = settings.privacy.hideFoundIdentifyingMarks && !isAdmin && m.foundReport.creatorId !== viewer.id;
  return {
    id: m.id, score: m.score, status: m.status, reasons: m.reasons, differences: m.differences, signals: m.signals,
    scoringVersion: m.scoringVersion, calculatedAt: m.calculatedAt, createdAt: m.createdAt, reviewedAt: m.reviewedAt,
    reviewNote: isAdmin ? m.reviewNote : null, reviewedBy: isAdmin ? m.reviewedBy : null,
    lostReport: summarizeReport(m.lostReport, false),
    foundReport: summarizeReport(m.foundReport, hideFoundMarks),
    viewerSide: m.lostReport.creatorId === viewer.id ? "LOST_OWNER" : m.foundReport.creatorId === viewer.id ? "FOUND_REPORTER" : isAdmin ? "ADMIN" : "NONE",
  };
}

const activeReportsFilter: Prisma.ItemMatchWhereInput = {
  lostReport: { status: { in: MATCHABLE.LOST } },
  foundReport: { status: { in: MATCHABLE.FOUND } },
};

export async function listMatchesForUser(viewer: { id: string; role: string }, q: { page: number; pageSize: number; reportId?: string; includeDismissed?: boolean }) {
  const where: Prisma.ItemMatchWhereInput = {
    AND: [
      { OR: [{ lostReport: { creatorId: viewer.id } }, { foundReport: { creatorId: viewer.id } }] },
      q.reportId ? { OR: [{ lostReportId: q.reportId }, { foundReportId: q.reportId }] } : {},
      q.includeDismissed ? {} : { status: { in: ACTIVE_MATCH }, ...activeReportsFilter },
    ],
  };
  const [rows, total] = await prisma.$transaction([
    prisma.itemMatch.findMany({ where, include: matchInclude, orderBy: [{ score: "desc" }, { createdAt: "desc" }], ...paginate(q.page, q.pageSize) }),
    prisma.itemMatch.count({ where }),
  ]);
  return paged(await Promise.all(rows.map((r) => serializeMatch(r, viewer))), total, q.page, q.pageSize);
}

export async function listMatchesAdmin(viewer: { id: string; role: string }, q: { page: number; pageSize: number; status?: MatchStatus; minScore?: number; maxScore?: number; q?: string; activeOnly?: boolean }) {
  const where: Prisma.ItemMatchWhereInput = {
    ...(q.status ? { status: q.status } : {}),
    score: { gte: q.minScore ?? 0, lte: q.maxScore ?? 100 },
    ...(q.activeOnly ? activeReportsFilter : {}),
    ...(q.q ? { OR: [{ lostReport: { name: { contains: q.q, mode: "insensitive" } } }, { foundReport: { name: { contains: q.q, mode: "insensitive" } } }] } : {}),
  };
  const [rows, total] = await prisma.$transaction([
    prisma.itemMatch.findMany({ where, include: matchInclude, orderBy: [{ createdAt: "desc" }], ...paginate(q.page, q.pageSize) }),
    prisma.itemMatch.count({ where }),
  ]);
  return paged(await Promise.all(rows.map((r) => serializeMatch(r, viewer))), total, q.page, q.pageSize);
}

export async function getMatch(viewer: { id: string; role: string }, id: string) {
  const m = await prisma.itemMatch.findUnique({ where: { id }, include: matchInclude });
  if (!m) throw new HttpError(404, "NOT_FOUND", "Match not found");
  const isAdmin = isAdminRole(viewer.role);
  if (!isAdmin && m.lostReport.creatorId !== viewer.id && m.foundReport.creatorId !== viewer.id) throw new HttpError(404, "NOT_FOUND", "Match not found");
  if (!isAdmin && m.status === "SUGGESTED" && m.lostReport.creatorId === viewer.id) {
    await prisma.itemMatch.update({ where: { id }, data: { status: "VIEWED" } });
    m.status = "VIEWED";
  }
  return serializeMatch(m, viewer);
}

/** Statuses each review action may start from. */
const REVIEW_FROM: Record<"DISMISS" | "RESTORE" | "CONFIRM", MatchStatus[]> = {
  DISMISS: ["SUGGESTED", "VIEWED", "CONFIRMED"],
  CONFIRM: ["SUGGESTED", "VIEWED", "DISMISSED"],
  RESTORE: ["DISMISSED"],
};

/** FR-MATCH-06: dismiss / restore / confirm-for-review a suggestion. */
export async function reviewMatch(viewer: { id: string; role: string }, id: string, action: "DISMISS" | "RESTORE" | "CONFIRM", note?: string, ip?: string) {
  const m = await prisma.itemMatch.findUnique({ where: { id }, include: { lostReport: true, foundReport: true } });
  if (!m) throw new HttpError(404, "NOT_FOUND", "Match not found");
  const isAdmin = isAdminRole(viewer.role);
  const isLostOwner = m.lostReport.creatorId === viewer.id;
  if (!isAdmin && !isLostOwner) throw new HttpError(403, "FORBIDDEN", "Only the lost-report owner or an administrator can review this match");
  const status: MatchStatus = action === "DISMISS" ? "DISMISSED" : action === "CONFIRM" ? "CONFIRMED" : "SUGGESTED";
  // Repeating DISMISS or CONFIRM is a no-op (double clicks, retries). RESTORE is only valid from DISMISSED, so a
  // match that is already SUGGESTED/VIEWED falls through to the transition check below and gets a 409.
  if (m.status === status && action !== "RESTORE") return m;
  if (!REVIEW_FROM[action].includes(m.status)) {
    throw new HttpError(409, "INVALID_TRANSITION", `A ${m.status.toLowerCase()} match cannot be ${action === "RESTORE" ? "restored" : action === "CONFIRM" ? "confirmed" : "dismissed"}`);
  }
  // Dismissing is always allowed; confirming or restoring only makes sense while both reports are still active.
  if (action !== "DISMISS" && (!MATCHABLE.LOST.includes(m.lostReport.status) || !MATCHABLE.FOUND.includes(m.foundReport.status))) {
    throw new HttpError(409, "MATCH_INACTIVE", "One of these reports is no longer active, so this match can't be changed");
  }
  const updated = await prisma.$transaction(async (tx) => {
    // Conditional update: a concurrent review that already moved the match makes this one a clean 409.
    const r = await tx.itemMatch.updateMany({ where: { id, status: { in: REVIEW_FROM[action] } }, data: { status, reviewedById: viewer.id, reviewedAt: new Date(), reviewNote: note ?? null } });
    if (r.count === 0) throw new HttpError(409, "INVALID_TRANSITION", "This match was changed by someone else. Refresh and try again.");
    await audit({ actorId: viewer.id, action: `MATCH_${action}`, targetType: "ItemMatch", targetId: id, before: { status: m.status }, after: { status, note }, ipAddress: ip }, tx);
    return tx.itemMatch.findUniqueOrThrow({ where: { id } });
  });
  return updated;
}
