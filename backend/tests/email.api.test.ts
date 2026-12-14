import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { env } from "../src/config/env.js";
import { prisma } from "../src/config/prisma.js";
import { MAX_EMAIL_ATTEMPTS, processEmailQueue } from "../src/services/email/email.service.js";
import { memoryFailures, memoryOutbox } from "../src/services/email/mailer.js";
import { matchFoundEmail } from "../src/services/email/templates.js";
import { agentFor, createReport, createUser, isoDaysAgo, resetDb, runMatching, seedCatalog } from "./helpers.js";

let cat: Awaited<ReturnType<typeof seedCatalog>>;
const original = env.EMAIL_ENABLED;
beforeEach(async () => {
  await resetDb();
  cat = await seedCatalog();
  env.EMAIL_ENABLED = true;
  memoryOutbox.length = 0;
  memoryFailures.remaining = 0;
});
afterEach(() => {
  env.EMAIL_ENABLED = original;
});

/** Owner reports a lost bottle; later someone else reports finding a similar one. */
async function lostThenFound(ownerOverrides: Partial<{ emailNotifications: boolean; notifyMatches: boolean }> = {}) {
  const owner = await createUser("EMPLOYEE", { displayName: "Asha Owner" });
  if (Object.keys(ownerOverrides).length) await prisma.user.update({ where: { id: owner.id }, data: ownerOverrides });
  const finder = await createUser("EMPLOYEE", { displayName: "Finn Finder" });
  const ownerAgent = await agentFor(owner);
  const finderAgent = await agentFor(finder);
  const lost = await createReport(ownerAgent, "lost", { name: "Blue Water Bottle", color: "Navy blue", brand: "Milton", categoryId: cat.bottles.id, locationId: cat.cafeteria.id, description: "Navy steel bottle with bamboo lid", identifyingMarks: "cat sticker", eventDate: isoDaysAgo(2) });
  await runMatching();
  const found = await createReport(finderAgent, "found", { name: "Blue bottle", color: "Blue", categoryId: cat.bottles.id, locationId: cat.cafeteria.id, description: "Blue steel bottle with wooden lid and a cat sticker", identifyingMarks: "initials RK scratched under the lid", eventDate: isoDaysAgo(2) });
  await runMatching();
  return { owner, finder, ownerAgent, lost, found };
}

const rewindRunAfter = () => prisma.$executeRaw`UPDATE "EmailOutbox" SET "runAfter" = (now() AT TIME ZONE 'UTC') - interval '1 second'`;

describe("'Your lost item may have been found' email", () => {
  it("emails the lost-report owner once, with the found item's details and a link to the match", async () => {
    const { owner, lost, found } = await lostThenFound();
    const match = await prisma.itemMatch.findFirstOrThrow({ where: { lostReportId: lost.id, foundReportId: found.id } });
    expect(await processEmailQueue()).toBe(1);

    expect(memoryOutbox).toHaveLength(1);
    const email = memoryOutbox[0];
    expect(email.to).toBe(owner.email);
    expect(email.subject).toBe('Good news – your lost "Blue Water Bottle" may have been found');
    for (const part of ["Hi Asha Owner", "Blue bottle (F-0", "Bottles", "Cafeteria", lost.ref, `/matches/${match.id}`]) {
      expect(email.text).toContain(part);
      expect(email.html).toContain(part);
    }
    // Privacy: no identifying marks, no finder identity.
    for (const secret of ["initials RK", "Finn Finder", "finder"]) {
      expect(email.text.toLowerCase()).not.toContain(secret.toLowerCase());
    }
    const row = await prisma.emailOutbox.findFirstOrThrow();
    expect(row).toMatchObject({ status: "SENT", template: "match-found", userId: owner.id, attempts: 1 });
    expect(row.sentAt).not.toBeNull();
  });

  it("never sends twice for the same match when matching re-runs", async () => {
    const { found } = await lostThenFound();
    await processEmailQueue();
    await prisma.matchJob.create({ data: { reportId: found.id } });
    await runMatching();
    await processEmailQueue();
    expect(memoryOutbox).toHaveLength(1);
    expect(await prisma.emailOutbox.count()).toBe(1);
  });

  it("respects the owner's email preference (the in-app alert is still created)", async () => {
    const { owner } = await lostThenFound({ emailNotifications: false });
    await processEmailQueue();
    expect(memoryOutbox).toHaveLength(0);
    expect(await prisma.notification.count({ where: { userId: owner.id, type: "MATCH_FOUND" } })).toBe(1);
  });

  it("is not sent when the owner turned match alerts off", async () => {
    await lostThenFound({ notifyMatches: false });
    await processEmailQueue();
    expect(memoryOutbox).toHaveLength(0);
    expect(await prisma.emailOutbox.count()).toBe(0);
  });

  it("does nothing when email is disabled on the server", async () => {
    env.EMAIL_ENABLED = false;
    await lostThenFound();
    expect(await processEmailQueue()).toBe(0);
    expect(await prisma.emailOutbox.count()).toBe(0);
  });
});

describe("email queue", () => {
  it("retries a failed send later, then delivers it", async () => {
    await lostThenFound();
    memoryFailures.remaining = 1;
    await processEmailQueue();
    let row = await prisma.emailOutbox.findFirstOrThrow();
    expect(row).toMatchObject({ status: "PENDING", attempts: 1, lastError: "Simulated SMTP failure" });
    expect(row.runAfter.getTime()).toBeGreaterThan(Date.now() + 30_000); // backed off, not retried immediately
    expect(await processEmailQueue()).toBe(0); // not due yet
    await rewindRunAfter();
    await processEmailQueue();
    row = await prisma.emailOutbox.findFirstOrThrow();
    expect(row.status).toBe("SENT");
    expect(memoryOutbox).toHaveLength(1);
  });

  it(`gives up after ${MAX_EMAIL_ATTEMPTS} attempts`, async () => {
    await lostThenFound();
    await prisma.emailOutbox.updateMany({ data: { attempts: MAX_EMAIL_ATTEMPTS - 1 } });
    memoryFailures.remaining = 1;
    await processEmailQueue();
    expect((await prisma.emailOutbox.findFirstOrThrow()).status).toBe("FAILED");
    expect(memoryOutbox).toHaveLength(0);
  });

  it("re-queues an email left SENDING by a crash", async () => {
    await lostThenFound();
    await prisma.$executeRaw`UPDATE "EmailOutbox" SET status = 'SENDING'::"EmailStatus", "updatedAt" = (now() AT TIME ZONE 'UTC') - interval '11 minutes'`;
    await processEmailQueue();
    expect((await prisma.emailOutbox.findFirstOrThrow()).status).toBe("SENT");
  });
});

describe("email preference API", () => {
  it("lets a user turn email off and tells the UI whether the server sends email", async () => {
    const user = await createUser();
    const agent = await agentFor(user);
    expect((await agent.get("/api/profile")).body.data).toMatchObject({ emailNotifications: true, emailDelivery: true });
    const res = await agent.patch("/api/profile/preferences").send({ emailNotifications: false });
    expect(res.status).toBe(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).emailNotifications).toBe(false);
    env.EMAIL_ENABLED = false;
    expect((await agent.get("/api/profile")).body.data.emailDelivery).toBe(false);
  });
});

describe("email template", () => {
  it("escapes user-provided text in the HTML version", () => {
    const e = matchFoundEmail({ recipientName: "<b>Eve</b>", lostName: 'Bag "x" <script>', lostRef: "L-00001", foundName: "Bag & co", foundRef: "F-00002", category: "Bags", location: "Lobby", foundDate: "2026-12-10", score: 71, matchId: "m1" });
    expect(e.html).not.toContain("<script>");
    expect(e.html).toContain("&lt;script&gt;");
    expect(e.html).toContain("&lt;b&gt;Eve&lt;/b&gt;");
    expect(e.html).toContain("Bag &amp; co");
    expect(e.text).toContain("Date found: 10 Dec 2026");
  });
});

describe("test-only addresses", () => {
  it("recognises reserved test domains that can never receive mail", async () => {
    const { isUndeliverableTestAddress } = await import("../src/services/email/mailer.js");
    for (const a of ["sara.thomas@findit.local", "x@y.test", "a@b.example", "q@w.invalid", "me@localhost"]) expect(isUndeliverableTestAddress(a)).toBe(true);
    for (const a of ["nemallapudip@gmail.com", "arjun@company.co.in", "x@local.com"]) expect(isUndeliverableTestAddress(a)).toBe(false);
  });
});
