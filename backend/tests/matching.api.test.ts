import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/config/prisma.js";
import { runMatchingForReport } from "../src/services/matching/match.service.js";
import { agentFor, createReport, createUser, isoDaysAgo, resetDb, runMatching, seedCatalog } from "./helpers.js";

let cat: Awaited<ReturnType<typeof seedCatalog>>;
beforeEach(async () => {
  await resetDb();
  cat = await seedCatalog();
});

async function pair() {
  const owner = await createUser("EMPLOYEE", { displayName: "Owner" });
  const finder = await createUser("EMPLOYEE", { displayName: "Finder" });
  const ownerAgent = await agentFor(owner);
  const finderAgent = await agentFor(finder);
  const lost = await createReport(ownerAgent, "lost", { name: "Blue Water Bottle", color: "Navy blue", brand: "Milton", categoryId: cat.bottles.id, locationId: cat.cafeteria.id, description: "Navy steel bottle with bamboo lid", identifyingMarks: "cat sticker", eventDate: isoDaysAgo(2) });
  const found = await createReport(finderAgent, "found", { name: "Blue bottle", color: "Blue", categoryId: cat.bottles.id, locationId: cat.cafeteria.id, description: "Blue steel bottle with wooden lid and a cat sticker", eventDate: isoDaysAgo(2) });
  await runMatching();
  return { owner, finder, ownerAgent, finderAgent, lost, found };
}

describe("matching workflow", () => {
  it("generates an explainable match asynchronously and notifies the lost-report owner", async () => {
    const { owner, ownerAgent, lost } = await pair();
    const matches = await prisma.itemMatch.findMany();
    expect(matches).toHaveLength(1);
    expect(matches[0].score).toBeGreaterThanOrEqual(55);
    expect(matches[0].reasons.length).toBeGreaterThan(0);
    const n = await prisma.notification.findMany({ where: { userId: owner.id, type: "MATCH_FOUND" } });
    expect(n).toHaveLength(1);
    const mine = await ownerAgent.get(`/api/matches?reportId=${lost.id}`);
    expect(mine.body.data[0]).toMatchObject({ viewerSide: "LOST_OWNER" });
    expect(mine.body.data[0].foundReport.identifyingMarksHidden).toBe(false); // no marks given on found report
  });

  it("a suggestion never changes ownership or report status (FR-MATCH-04)", async () => {
    const { lost, found } = await pair();
    expect((await prisma.itemReport.findUniqueOrThrow({ where: { id: lost.id } })).status).toBe("OPEN");
    expect((await prisma.itemReport.findUniqueOrThrow({ where: { id: found.id } })).status).toBe("OPEN");
    expect(await prisma.claim.count()).toBe(0);
  });

  it("does not create duplicate match records when matching re-runs (FR-MATCH-05)", async () => {
    const { lost, found, owner } = await pair();
    await runMatchingForReport(lost.id);
    await runMatchingForReport(found.id);
    await runMatchingForReport(lost.id);
    expect(await prisma.itemMatch.count()).toBe(1);
    expect(await prisma.notification.count({ where: { userId: owner.id, type: "MATCH_FOUND" } })).toBe(1);
  });

  it("refreshes on material update and drops suggestions that fall below the threshold", async () => {
    const { finderAgent, found } = await pair();
    await finderAgent.patch(`/api/reports/${found.id}`).field("data", JSON.stringify({ name: "Laptop charger", description: "65W charger with cable", categoryId: cat.electronics.id, locationId: cat.parking.id, color: "White" }));
    await runMatching();
    expect(await prisma.itemMatch.count()).toBe(0);
  });

  it("no match: unrelated report stays open for future matching (FR-MATCH-08)", async () => {
    const a = await agentFor(await createUser());
    const b = await agentFor(await createUser());
    const lost = await createReport(a, "lost", { name: "Wireless Headphones", categoryId: cat.electronics.id, locationId: cat.room2.id });
    await createReport(b, "found", { name: "Green umbrella", categoryId: cat.bags.id, locationId: cat.parking.id, color: "Green", eventDate: isoDaysAgo(30) });
    await runMatching();
    expect(await prisma.itemMatch.count()).toBe(0);
    expect((await prisma.itemReport.findUniqueOrThrow({ where: { id: lost.id } })).status).toBe("OPEN");
    // A later matching report is still found.
    await createReport(b, "found", { name: "Headphones", categoryId: cat.electronics.id, locationId: cat.room2.id });
    await runMatching();
    expect(await prisma.itemMatch.count()).toBe(1);
  });

  it("lets the owner dismiss a suggestion, audited; other employees cannot", async () => {
    const { ownerAgent, finderAgent } = await pair();
    const stranger = await agentFor(await createUser());
    const m = await prisma.itemMatch.findFirstOrThrow();
    expect((await stranger.get(`/api/matches/${m.id}`)).status).toBe(404);
    expect((await finderAgent.post(`/api/matches/${m.id}/review`).send({ action: "DISMISS" })).status).toBe(403);
    const res = await ownerAgent.post(`/api/matches/${m.id}/review`).send({ action: "DISMISS", note: "Not mine" });
    expect(res.body.data.status).toBe("DISMISSED");
    expect(await prisma.auditLog.count({ where: { action: "MATCH_DISMISS", targetId: m.id } })).toBe(1);
    // Dismissed matches are hidden from the default list…
    expect((await ownerAgent.get("/api/matches")).body.meta.total).toBe(0);
    // …and stay dismissed when matching re-runs without changes.
    await runMatchingForReport(m.lostReportId);
    expect((await prisma.itemMatch.findUniqueOrThrow({ where: { id: m.id } })).status).toBe("DISMISSED");
  });

  it("works with AI disabled – the image signal is absent and matching still succeeds (fallback)", async () => {
    await pair();
    const m = await prisma.itemMatch.findFirstOrThrow();
    const signals = m.signals as { signal: string }[];
    expect(signals.some((s) => s.signal === "image")).toBe(false);
  });

  it("admin can list, filter by score and re-run matching for all reports", async () => {
    await pair();
    const admin = await agentFor(await createUser("ADMIN"));
    expect((await admin.get("/api/admin/matches?minScore=50")).body.meta.total).toBe(1);
    expect((await admin.get("/api/admin/matches?minScore=100")).body.meta.total).toBe(0);
    const refresh = await admin.post("/api/admin/matches/refresh");
    expect(refresh.status).toBe(202);
    expect(refresh.body.data.queuedReports).toBe(2);
  });
});
