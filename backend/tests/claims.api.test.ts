import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/config/prisma.js";
import { agentFor, createClaim, createReport, createUser, isoDaysAgo, pngBuffer, resetDb, runMatching, seedCatalog } from "./helpers.js";

let cat: Awaited<ReturnType<typeof seedCatalog>>;
beforeEach(async () => {
  await resetDb();
  cat = await seedCatalog();
});

async function setup() {
  const finder = await createUser("EMPLOYEE", { displayName: "Finder" });
  const claimant = await createUser("EMPLOYEE", { displayName: "Claimant" });
  const admin = await createUser("ADMIN", { displayName: "Desk Admin" });
  const [finderA, claimantA, adminA] = await Promise.all([agentFor(finder), agentFor(claimant), agentFor(admin)]);
  const found = await createReport(finderA, "found", { name: "Black headphones", categoryId: cat.electronics.id, locationId: cat.room2.id, eventDate: isoDaysAgo(1) });
  return { finder, claimant, admin, finderA, claimantA, adminA, found };
}

const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");

describe("claims & ownership verification", () => {
  it("submits a claim with private evidence, moves the item to UNDER_REVIEW and notifies admins", async () => {
    const { claimantA, admin, found } = await setup();
    const res = await createClaim(claimantA, found.id, {}, [{ buf: pdf, name: "receipt.pdf", type: "application/pdf" }, { buf: await pngBuffer(), name: "photo.png", type: "image/png" }]);
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe("PENDING");
    expect(res.body.data.evidence).toHaveLength(2);
    expect((await prisma.itemReport.findUniqueOrThrow({ where: { id: found.id } })).status).toBe("UNDER_REVIEW");
    expect(await prisma.notification.count({ where: { userId: admin.id, type: "CLAIM_SUBMITTED" } })).toBe(1);
    const queue = await (await agentFor(admin)).get("/api/admin/claims?status=PENDING");
    expect(queue.body.data.map((c: { id: string }) => c.id)).toContain(res.body.data.id);
  });

  it("keeps evidence private: other employees and the finder cannot see the claim or its files", async () => {
    const { claimantA, finderA, adminA, found } = await setup();
    const claim = (await createClaim(claimantA, found.id, {}, [{ buf: pdf, name: "receipt.pdf", type: "application/pdf" }])).body.data;
    const fileUrl = claim.evidence[0].url;
    const stranger = await agentFor(await createUser());
    expect((await stranger.get(`/api/claims/${claim.id}`)).status).toBe(404);
    expect((await finderA.get(`/api/claims/${claim.id}`)).status).toBe(404);
    expect((await stranger.get(fileUrl)).status).toBe(404);
    expect((await finderA.get(fileUrl)).status).toBe(404);
    expect((await claimantA.get(fileUrl)).status).toBe(200);
    const asAdmin = await adminA.get(fileUrl);
    expect(asAdmin.status).toBe(200);
    expect(asAdmin.headers["content-disposition"]).toMatch(/^attachment/);
  });

  it("rejects self-claims, duplicate active claims and non-found items", async () => {
    const { finderA, claimantA, found } = await setup();
    expect((await createClaim(finderA, found.id)).status).toBe(409);
    await createClaim(claimantA, found.id).expect(201);
    const dup = await createClaim(claimantA, found.id);
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe("DUPLICATE_CLAIM");
    const lost = await createReport(finderA, "lost", { name: "Wallet", categoryId: cat.bags.id, locationId: cat.room1.id });
    expect((await createClaim(claimantA, lost.id)).status).toBe(404);
  });

  it("requires an explanation and the accuracy declaration", async () => {
    const { claimantA, found } = await setup();
    const res = await claimantA.post("/api/claims").field("data", JSON.stringify({ foundReportId: found.id, explanation: "mine", declaration: false }));
    expect(res.status).toBe(400);
    expect(res.body.error.details.explanation).toBeDefined();
    expect(res.body.error.details.declaration).toBeDefined();
  });

  it("an employee can never approve or reject a claim (API denies)", async () => {
    const { claimantA, finderA, found } = await setup();
    const claim = (await createClaim(claimantA, found.id)).body.data;
    expect((await claimantA.post(`/api/admin/claims/${claim.id}/approve`).send({})).status).toBe(403);
    expect((await finderA.post(`/api/admin/claims/${claim.id}/reject`).send({ reason: "nope nope" })).status).toBe(403);
    expect((await prisma.claim.findUniqueOrThrow({ where: { id: claim.id } })).status).toBe("PENDING");
  });

  it("admin review → approval records reviewer/timestamp and notifies the claimant", async () => {
    const { claimantA, claimant, adminA, admin, found } = await setup();
    const claim = (await createClaim(claimantA, found.id)).body.data;
    const review = await adminA.post(`/api/admin/claims/${claim.id}/start-review`);
    expect(review.body.data.status).toBe("UNDER_REVIEW");
    expect(await prisma.notification.count({ where: { userId: claimant.id, type: "CLAIM_UNDER_REVIEW" } })).toBe(1);
    const approved = await adminA.post(`/api/admin/claims/${claim.id}/approve`).send({ reason: "Serial number verified" });
    expect(approved.status).toBe(200);
    const row = await prisma.claim.findUniqueOrThrow({ where: { id: claim.id } });
    expect(row).toMatchObject({ status: "APPROVED", reviewerId: admin.id });
    expect(row.decidedAt).toBeInstanceOf(Date);
    expect((await prisma.itemReport.findUniqueOrThrow({ where: { id: found.id } })).status).toBe("AWAITING_HANDOVER");
    expect(await prisma.notification.count({ where: { userId: claimant.id, type: "CLAIM_APPROVED" } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: "CLAIM_APPROVED", targetId: claim.id, actorId: admin.id } })).toBe(1);
  });

  it("rejection requires a reason, records it, notifies the claimant and reopens the item", async () => {
    const { claimantA, claimant, adminA, found } = await setup();
    const claim = (await createClaim(claimantA, found.id)).body.data;
    expect((await adminA.post(`/api/admin/claims/${claim.id}/reject`).send({})).status).toBe(400);
    const res = await adminA.post(`/api/admin/claims/${claim.id}/reject`).send({ reason: "Description does not match the item" });
    expect(res.body.data.status).toBe("REJECTED");
    expect(res.body.data.decisionReason).toBe("Description does not match the item");
    expect(await prisma.notification.count({ where: { userId: claimant.id, type: "CLAIM_REJECTED" } })).toBe(1);
    expect((await prisma.itemReport.findUniqueOrThrow({ where: { id: found.id } })).status).toBe("OPEN");
    expect((await adminA.post(`/api/admin/claims/${claim.id}/approve`).send({})).status).toBe(409); // invalid transition
  });

  it("claimant can withdraw a pending claim; withdrawn claims cannot be approved", async () => {
    const { claimantA, adminA, found } = await setup();
    const claim = (await createClaim(claimantA, found.id)).body.data;
    expect((await claimantA.post(`/api/claims/${claim.id}/withdraw`)).body.data.status).toBe("WITHDRAWN");
    expect((await adminA.post(`/api/admin/claims/${claim.id}/approve`).send({})).status).toBe(409);
    expect((await prisma.itemReport.findUniqueOrThrow({ where: { id: found.id } })).status).toBe("OPEN");
  });

  it("conflicting claims: only one can be approved; handover completes one and closes the rest", async () => {
    const { claimantA, adminA, found } = await setup();
    const second = await createUser("EMPLOYEE", { displayName: "Second" });
    const secondA = await agentFor(second);
    const c1 = (await createClaim(claimantA, found.id)).body.data;
    const c2 = (await createClaim(secondA, found.id)).body.data;
    expect((await adminA.get(`/api/claims/${c1.id}`)).body.data.hasConflict).toBe(true);
    expect((await adminA.get(`/api/admin/claims?conflictsOnly=true`)).body.meta.total).toBe(2);

    // Concurrent approvals of both claims – exactly one may succeed.
    const [a, b] = await Promise.all([adminA.post(`/api/admin/claims/${c1.id}/approve`).send({}), adminA.post(`/api/admin/claims/${c2.id}/approve`).send({})]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const winner = a.status === 200 ? c1 : c2;
    const loser = a.status === 200 ? c2 : c1;
    expect((a.status === 409 ? a : b).body.error.code).toBe("CONFLICTING_APPROVAL");

    // The non-approved claim cannot complete a recovery.
    const bad = await adminA.post("/api/admin/recoveries").send({ claimId: loser.id, handedOverAt: new Date().toISOString(), recipientName: "Someone", identityVerified: true });
    expect(bad.status).toBe(409);

    const ok = await adminA.post("/api/admin/recoveries").send({ claimId: winner.id, handedOverAt: new Date().toISOString(), recipientName: "Owner In Person", identityVerified: true, notes: "ID badge checked" });
    expect(ok.status).toBe(201);
    expect((await prisma.claim.findUniqueOrThrow({ where: { id: winner.id } })).status).toBe("COMPLETED");
    expect((await prisma.claim.findUniqueOrThrow({ where: { id: loser.id } })).status).toBe("REJECTED");
    // Recovery cannot be recorded twice.
    expect((await adminA.post("/api/admin/recoveries").send({ claimId: winner.id, handedOverAt: new Date().toISOString(), recipientName: "x y", identityVerified: true })).status).toBe(409);
    expect(await prisma.recoveryRecord.count()).toBe(1);
  });

  it("reviewer messages visible to the claimant and claimant replies (internal notes stay hidden)", async () => {
    const { claimantA, claimant, adminA, found } = await setup();
    const claim = (await createClaim(claimantA, found.id)).body.data;
    await adminA.post(`/api/claims/${claim.id}/notes`).send({ body: "Internal: check CCTV", visibleToClaimant: false }).expect(201);
    await adminA.post(`/api/claims/${claim.id}/notes`).send({ body: "Please describe the case", visibleToClaimant: true }).expect(201);
    expect(await prisma.notification.count({ where: { userId: claimant.id, type: "CLAIM_MESSAGE" } })).toBe(1);
    await claimantA.post(`/api/claims/${claim.id}/notes`).send({ body: "Grey zip case with a red tag" }).expect(201);
    const asClaimant = (await claimantA.get(`/api/claims/${claim.id}`)).body.data.notes.map((n: { body: string }) => n.body);
    expect(asClaimant).toEqual(["Please describe the case", "Grey zip case with a red tag"]);
    expect((await adminA.get(`/api/claims/${claim.id}`)).body.data.notes).toHaveLength(3);
  });

  it("full recovery links the claimant's lost report, resolves it and notifies everyone", async () => {
    const { claimantA, claimant, finder, adminA, admin, found } = await setup();
    const lost = await createReport(claimantA, "lost", { name: "Headphones", categoryId: cat.electronics.id, locationId: cat.room2.id, eventDate: isoDaysAgo(1) });
    await runMatching();
    const claim = (await createClaim(claimantA, found.id, { lostReportId: lost.id })).body.data;
    await adminA.post(`/api/admin/claims/${claim.id}/approve`).send({}).expect(200);
    const rec = await adminA.post("/api/admin/recoveries").send({ claimId: claim.id, handedOverAt: new Date().toISOString(), recipientName: "Claimant", identityVerified: true });
    expect(rec.status).toBe(201);
    expect(rec.body.data).toMatchObject({ recipientName: "Claimant", verifier: { id: admin.id } });
    expect((await prisma.itemReport.findUniqueOrThrow({ where: { id: found.id } })).status).toBe("RETURNED");
    expect((await prisma.itemReport.findUniqueOrThrow({ where: { id: lost.id } })).status).toBe("RESOLVED");
    expect(await prisma.notification.count({ where: { userId: claimant.id, type: "ITEM_HANDED_OVER" } })).toBe(1);
    expect(await prisma.notification.count({ where: { userId: finder.id, type: "ITEM_RETURNED" } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: "RECOVERY_RECORDED" } })).toBe(1);
    // The recipient can view the recovery record; a stranger cannot.
    expect((await claimantA.get(`/api/recoveries/${rec.body.data.id}`)).status).toBe(200);
    expect((await (await agentFor(await createUser())).get(`/api/recoveries/${rec.body.data.id}`)).status).toBe(404);
    // Handover requires identity confirmation and a non-future time.
    expect((await adminA.post("/api/admin/recoveries").send({ claimId: claim.id, handedOverAt: new Date(Date.now() + 86_400_000).toISOString(), recipientName: "X Y", identityVerified: true })).status).toBe(400);
  });
});
