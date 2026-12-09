import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/config/prisma.js";
import { agentFor, createReport, createUser, isoDaysAgo, pngBuffer, resetDb, seedCatalog } from "./helpers.js";

let cat: Awaited<ReturnType<typeof seedCatalog>>;
beforeEach(async () => {
  await resetDb();
  cat = await seedCatalog();
});

describe("lost & found reporting", () => {
  it("creates a valid lost report owned by the creator with an initial OPEN status", async () => {
    const user = await createUser();
    const agent = await agentFor(user);
    const r = await createReport(agent, "lost", { name: "Blue bottle", categoryId: cat.bottles.id, locationId: cat.cafeteria.id, color: "Blue" });
    expect(r.status).toBe("OPEN");
    expect(r.ref).toMatch(/^L-\d{5}$/);
    const row = await prisma.itemReport.findUniqueOrThrow({ where: { id: r.id } });
    expect(row.creatorId).toBe(user.id);
    expect(row.createdAt).toBeInstanceOf(Date);
    expect(await prisma.matchJob.count({ where: { reportId: r.id } })).toBe(1); // matching queued asynchronously
    expect(await prisma.auditLog.count({ where: { action: "LOST_REPORT_CREATED", targetId: r.id } })).toBe(1);
  });

  it("rejects an invalid lost report with field errors and creates nothing", async () => {
    const agent = await agentFor(await createUser());
    const res = await agent.post("/api/reports/lost").field("data", JSON.stringify({ name: "x", description: "short", categoryId: "not-a-uuid", eventDate: "2026-13-45" }));
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.details)).toEqual(expect.arrayContaining(["name", "description", "categoryId", "locationId", "eventDate"]));
    expect(await prisma.itemReport.count()).toBe(0);
  });

  it("rejects future dates and inactive categories", async () => {
    const agent = await agentFor(await createUser());
    const future = await agent.post("/api/reports/lost").field("data", JSON.stringify({ name: "Phone", description: "Black phone with case", categoryId: cat.electronics.id, locationId: cat.room1.id, eventDate: isoDaysAgo(-3) }));
    expect(future.status).toBe(400);
    await prisma.category.update({ where: { id: cat.bags.id }, data: { isActive: false } });
    const inactive = await agent.post("/api/reports/found").field("data", JSON.stringify({ name: "Bag", description: "Black backpack found", categoryId: cat.bags.id, locationId: cat.room1.id, eventDate: isoDaysAgo(0) }));
    expect(inactive.status).toBe(400);
    expect(inactive.body.error.details.categoryId).toBeDefined();
  });

  it("creates a valid found report with an image, stored privately and served only to signed-in users", async () => {
    const agent = await agentFor(await createUser());
    const r = await createReport(agent, "found", { name: "Laptop bag", categoryId: cat.bags.id, locationId: cat.parking.id, additionalInfo: "At reception" }, [await pngBuffer()]);
    const detail = await agent.get(`/api/reports/${r.id}`);
    expect(detail.body.data.images).toHaveLength(1);
    expect(detail.body.data.additionalInfo).toBe("At reception");
    const file = await agent.get(detail.body.data.images[0].url);
    expect(file.status).toBe(200);
    expect(file.headers["content-type"]).toBe("image/webp"); // re-encoded, metadata stripped
    expect(file.headers["x-content-type-options"]).toBe("nosniff");
    const { default: request } = await import("supertest");
    const { app } = await import("./helpers.js");
    expect((await request(app).get(detail.body.data.images[0].url)).status).toBe(401);
  });

  it("rejects an invalid image (wrong content disguised as .png) and oversized files", async () => {
    const agent = await agentFor(await createUser());
    const data = JSON.stringify({ name: "Keys", description: "Car keys on a ring", categoryId: cat.electronics.id, locationId: cat.room1.id, eventDate: isoDaysAgo(0) });
    const fake = await agent.post("/api/reports/lost").field("data", data).attach("images", Buffer.from("<script>alert(1)</script>"), { filename: "evil.png", contentType: "image/png" });
    expect(fake.status).toBe(400);
    expect(fake.body.error.code).toBe("INVALID_FILE_CONTENT");
    const big = await agent.post("/api/reports/lost").field("data", data).attach("images", Buffer.alloc(6 * 1024 * 1024, 1), { filename: "big.png", contentType: "image/png" });
    expect(big.status).toBe(400);
    expect(await prisma.itemReport.count()).toBe(0);
  });

  it("lets the creator edit an open report (audited, re-queues matching) but blocks other users", async () => {
    const owner = await agentFor(await createUser());
    const other = await agentFor(await createUser());
    const r = await createReport(owner, "lost", { name: "Umbrella", categoryId: cat.bags.id, locationId: cat.room1.id });
    await prisma.matchJob.deleteMany();
    const edit = await owner.patch(`/api/reports/${r.id}`).field("data", JSON.stringify({ color: "Green", removeImageIds: [] }));
    expect(edit.status).toBe(200);
    expect(edit.body.data.color).toBe("Green");
    expect(await prisma.matchJob.count({ where: { reportId: r.id } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: "REPORT_UPDATED", targetId: r.id } })).toBe(1);
    const forbidden = await other.patch(`/api/reports/${r.id}`).field("data", JSON.stringify({ color: "Red" }));
    expect(forbidden.status).toBe(403);
    expect((await other.post(`/api/reports/${r.id}/withdraw`).send({})).status).toBe(403);
  });

  it("supports image removal and replacement on edit", async () => {
    const owner = await agentFor(await createUser());
    const r = await createReport(owner, "lost", { name: "Mug", categoryId: cat.bottles.id, locationId: cat.cafeteria.id }, [await pngBuffer("#ff0000")]);
    const before = (await owner.get(`/api/reports/${r.id}`)).body.data.images;
    const res = await owner.patch(`/api/reports/${r.id}`).field("data", JSON.stringify({ removeImageIds: [before[0].id] })).attach("images", await pngBuffer("#00ff00"), { filename: "new.png", contentType: "image/png" });
    expect(res.status).toBe(200);
    expect(res.body.data.images).toHaveLength(1);
    expect(res.body.data.images[0].id).not.toBe(before[0].id);
  });

  it("withdraws (never hard-deletes) an open report and hides it from other employees", async () => {
    const owner = await agentFor(await createUser());
    const other = await agentFor(await createUser());
    const r = await createReport(owner, "lost", { name: "Scarf", categoryId: cat.bags.id, locationId: cat.room1.id });
    const res = await owner.post(`/api/reports/${r.id}/withdraw`).send({ reason: "Found it" });
    expect(res.body.data.status).toBe("WITHDRAWN");
    expect(await prisma.itemReport.count({ where: { id: r.id } })).toBe(1);
    expect((await other.get(`/api/reports/${r.id}`)).status).toBe(404);
    expect((await owner.get(`/api/reports/${r.id}`)).status).toBe(200);
    expect((await owner.patch(`/api/reports/${r.id}`).field("data", JSON.stringify({ color: "Red" }))).status).toBe(409);
  });

  it("hides identifying marks of found items from other employees but not from the finder or admins", async () => {
    const finder = await agentFor(await createUser());
    const other = await agentFor(await createUser());
    const admin = await agentFor(await createUser("ADMIN"));
    const r = await createReport(finder, "found", { name: "Watch", categoryId: cat.electronics.id, locationId: cat.room1.id, identifyingMarks: "engraved 'To R, love M'" });
    expect((await other.get(`/api/reports/${r.id}`)).body.data).toMatchObject({ identifyingMarks: null, identifyingMarksHidden: true });
    expect((await finder.get(`/api/reports/${r.id}`)).body.data.identifyingMarks).toContain("engraved");
    expect((await admin.get(`/api/reports/${r.id}`)).body.data.identifyingMarks).toContain("engraved");
    // …and cannot be discovered through keyword search either.
    expect((await other.get(`/api/reports?q=engraved`)).body.meta.total).toBe(0);
  });
});
