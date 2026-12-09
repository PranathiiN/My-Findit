import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/config/prisma.js";
import { agentFor, createClaim, createReport, createUser, isoDaysAgo, resetDb, seedCatalog } from "./helpers.js";

let cat: Awaited<ReturnType<typeof seedCatalog>>;
beforeEach(async () => {
  await resetDb();
  cat = await seedCatalog();
});

describe("notifications", () => {
  it("lists, counts unread, marks one and all as read – scoped to the owner", async () => {
    const user = await createUser();
    const other = await createUser();
    const agent = await agentFor(user);
    await prisma.notification.createMany({ data: [1, 2, 3].map((i) => ({ userId: user.id, type: "MATCH_FOUND", title: `n${i}`, message: "m", entityType: "MATCH", entityId: "x" })) });
    const foreign = await prisma.notification.create({ data: { userId: other.id, type: "MATCH_FOUND", title: "theirs", message: "m" } });
    expect((await agent.get("/api/notifications/unread-count")).body.data.count).toBe(3);
    const list = await agent.get("/api/notifications");
    expect(list.body.meta).toMatchObject({ total: 3, unreadCount: 3 });
    await agent.patch(`/api/notifications/${list.body.data[0].id}/read`).expect(200);
    expect((await agent.get("/api/notifications?unread=true")).body.meta.total).toBe(2);
    await agent.patch(`/api/notifications/${list.body.data[0].id}/unread`).expect(200);
    expect((await agent.post("/api/notifications/read-all")).body.data.updated).toBe(3);
    expect((await agent.get("/api/notifications/unread-count")).body.data.count).toBe(0);
    expect((await agent.patch(`/api/notifications/${foreign.id}/read`)).status).toBe(404);
  });

  it("respects the match-alert preference", async () => {
    const owner = await createUser();
    const ownerA = await agentFor(owner);
    await ownerA.patch("/api/profile/preferences").send({ notifyMatches: false }).expect(200);
    const finderA = await agentFor(await createUser());
    await createReport(ownerA, "lost", { name: "Headphones", categoryId: cat.electronics.id, locationId: cat.room1.id });
    await createReport(finderA, "found", { name: "Headphones", categoryId: cat.electronics.id, locationId: cat.room1.id });
    const { processPendingJobs } = await import("../src/services/matching/match.service.js");
    await processPendingJobs();
    expect(await prisma.itemMatch.count()).toBe(1);
    expect(await prisma.notification.count({ where: { userId: owner.id, type: "MATCH_FOUND" } })).toBe(0);
  });
});

describe("admin management", () => {
  it("report management: valid transitions only, reason required, audited, reporter notified", async () => {
    const reporter = await createUser();
    const adminA = await agentFor(await createUser("ADMIN"));
    const r = await createReport(await agentFor(reporter), "lost", { name: "Jacket", categoryId: cat.bags.id, locationId: cat.room1.id });
    expect((await adminA.post(`/api/admin/reports/${r.id}/status`).send({ status: "RETURNED", reason: "nope" })).status).toBe(409);
    expect((await adminA.post(`/api/admin/reports/${r.id}/status`).send({ status: "CLOSED" })).status).toBe(400);
    const ok = await adminA.post(`/api/admin/reports/${r.id}/status`).send({ status: "CLOSED", reason: "Duplicate report" });
    expect(ok.body.data.status).toBe("CLOSED");
    expect(ok.body.data.allowedTransitions).toEqual(["OPEN", "ARCHIVED"]);
    expect(await prisma.notification.count({ where: { userId: reporter.id, type: "REPORT_STATUS_CHANGED" } })).toBe(1);
    const flag = await adminA.post(`/api/admin/reports/${r.id}/flag`).send({ flagged: true, reason: "Suspicious" });
    expect(flag.body.data.isFlagged).toBe(true);
    const upd = await adminA.patch(`/api/admin/reports/${r.id}`).send({ internalNote: "Called the reporter" });
    expect(upd.body.data.internalNote).toBe("Called the reporter");
    expect((await adminA.get(`/api/admin/reports?flagged=true`)).body.meta.total).toBe(1);
    const actions = (await prisma.auditLog.findMany({ where: { targetId: r.id } })).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(["REPORT_STATUS_CHANGED", "REPORT_FLAGGED", "ADMIN_REPORT_UPDATED"]));
    // Internal note is never exposed to the employee.
    expect((await (await agentFor(reporter)).get(`/api/reports/${r.id}`)).body.data.internalNote).toBeUndefined();
  });

  it("claim-driven statuses cannot be changed manually while claims are active", async () => {
    const finderA = await agentFor(await createUser());
    const claimantA = await agentFor(await createUser());
    const adminA = await agentFor(await createUser("ADMIN"));
    const found = await createReport(finderA, "found", { name: "Phone", categoryId: cat.electronics.id, locationId: cat.room1.id });
    await createClaim(claimantA, found.id).expect(201);
    const res = await adminA.post(`/api/admin/reports/${found.id}/status`).send({ status: "CLOSED", reason: "test reason" });
    expect(res.status).toBe(409);
  });

  it("user management: admins manage employees; only super admins manage roles/admins; last super admin protected", async () => {
    const superA = await createUser("SUPER_ADMIN");
    const admin = await createUser("ADMIN");
    const employee = await createUser();
    const adminA = await agentFor(admin);
    const superAgent = await agentFor(superA);
    const empAgent = await agentFor(employee);

    expect((await adminA.get("/api/admin/users?role=EMPLOYEE")).body.meta.total).toBe(1);
    const off = await adminA.patch(`/api/admin/users/${employee.id}/status`).send({ isActive: false, reason: "Left company" });
    expect(off.body.data.isActive).toBe(false);
    expect((await empAgent.get("/api/auth/me")).status).toBe(401); // sessions revoked
    expect((await adminA.patch(`/api/admin/users/${superA.id}/status`).send({ isActive: false })).status).toBe(403);
    expect((await adminA.patch(`/api/admin/users/${admin.id}/status`).send({ isActive: false })).status).toBe(409); // self
    expect((await adminA.patch(`/api/admin/users/${employee.id}/role`).send({ role: "ADMIN" })).status).toBe(403);

    const promoted = await superAgent.patch(`/api/admin/users/${employee.id}/role`).send({ role: "ADMIN", reason: "New desk staff" });
    expect(promoted.body.data.role).toBe("ADMIN");
    expect(await prisma.auditLog.count({ where: { action: "USER_ROLE_CHANGED", targetId: employee.id } })).toBe(1);
    expect((await superAgent.patch(`/api/admin/users/${superA.id}/role`).send({ role: "EMPLOYEE" })).status).toBe(409);
  });

  it("category management: create, rename, deactivate; delete blocked when in use", async () => {
    const adminA = await agentFor(await createUser("ADMIN"));
    const created = await adminA.post("/api/admin/categories").send({ name: "Sports gear", description: "Rackets, balls" });
    expect(created.status).toBe(201);
    expect((await adminA.post("/api/admin/categories").send({ name: "sports GEAR" })).status).toBe(409);
    expect((await adminA.patch(`/api/admin/categories/${created.body.data.id}`).send({ name: "Sports equipment" })).body.data.name).toBe("Sports equipment");
    await createReport(await agentFor(await createUser()), "lost", { name: "Racket", categoryId: created.body.data.id, locationId: cat.room1.id });
    const del = await adminA.delete(`/api/admin/categories/${created.body.data.id}`);
    expect(del.status).toBe(409);
    await adminA.patch(`/api/admin/categories/${created.body.data.id}`).send({ isActive: false }).expect(200);
    const active = (await adminA.get("/api/categories")).body.data.map((c: { name: string }) => c.name);
    expect(active).not.toContain("Sports equipment");
    const unused = (await adminA.post("/api/admin/categories").send({ name: "Temp" })).body.data;
    expect((await adminA.delete(`/api/admin/categories/${unused.id}`)).status).toBe(204);
  });

  it("location management mirrors category rules", async () => {
    const adminA = await agentFor(await createUser("ADMIN"));
    const loc = (await adminA.post("/api/admin/locations").send({ name: "Roof terrace", building: "Main", floor: "5" })).body.data;
    expect(loc.building).toBe("Main");
    expect((await adminA.patch(`/api/admin/locations/${loc.id}`).send({ isActive: false })).body.data.isActive).toBe(false);
    expect((await adminA.delete(`/api/admin/locations/${cat.cafeteria.id}`)).status).toBe(204); // unused seed location
    expect(await prisma.auditLog.count({ where: { action: { in: ["LOCATION_CREATED", "LOCATION_DEACTIVATED", "LOCATION_DELETED"] } } })).toBe(3);
  });

  it("audit logs are queryable by admins only and never contain secrets", async () => {
    await agentFor(await createUser()); // login
    const adminA = await agentFor(await createUser("ADMIN"));
    await createReport(adminA, "found", { name: "Pen", categoryId: cat.bags.id, locationId: cat.room1.id, eventDate: isoDaysAgo(0) });
    const res = await adminA.get("/api/admin/audit-logs?action=FOUND_REPORT_CREATED");
    expect(res.body.meta.total).toBe(1);
    expect(res.body.meta.actions).toContain("FOUND_REPORT_CREATED");
    const all = await prisma.auditLog.findMany();
    expect(JSON.stringify(all)).not.toMatch(/argon2|TestPassword/);
    expect((await (await agentFor(await createUser())).get("/api/admin/audit-logs")).status).toBe(403);
  });

  it("dashboards return database-backed figures scoped correctly", async () => {
    const emp = await createUser();
    const empA = await agentFor(emp);
    const adminA = await agentFor(await createUser("ADMIN"));
    await createReport(empA, "lost", { name: "Keys", categoryId: cat.bags.id, locationId: cat.room1.id });
    await createReport(adminA, "found", { name: "Mug", categoryId: cat.bottles.id, locationId: cat.room1.id });
    const mine = (await empA.get("/api/dashboard")).body.data;
    expect(mine.cards).toMatchObject({ lostActive: 1, foundTotal: 0, pendingClaims: 0 });
    const admin = (await adminA.get("/api/admin/dashboard")).body.data;
    expect(admin.cards).toMatchObject({ lostTotal: 1, foundTotal: 1, openReports: 2 });
    expect(admin.trend).toHaveLength(14);
    expect(admin.ai.enabled).toBe(false);
  });

  it("settings: admins can read; only super admins can update (validated)", async () => {
    const admin = await agentFor(await createUser("ADMIN"));
    const superA = await agentFor(await createUser("SUPER_ADMIN"));
    const current = (await admin.get("/api/admin/settings")).body.data.settings;
    expect((await admin.put("/api/admin/settings").send(current)).status).toBe(403);
    expect((await superA.put("/api/admin/settings").send({ ...current, matching: { ...current.matching, threshold: 500 } })).status).toBe(400);
    const ok = await superA.put("/api/admin/settings").send({ ...current, matching: { ...current.matching, threshold: 70 } });
    expect(ok.body.data.matching.threshold).toBe(70);
    expect(await prisma.auditLog.count({ where: { action: "SETTINGS_UPDATED" } })).toBe(1);
  });
});
