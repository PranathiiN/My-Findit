import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/config/prisma.js";
import { officeDayStart, officeNextDayStart } from "../src/utils/dates.js";
import { isAdminRole } from "../src/utils/roles.js";
import { agentFor, app, createReport, createUser, isoDaysAgo, PASSWORD, resetDb, runMatching, seedCatalog } from "./helpers.js";

let cat: Awaited<ReturnType<typeof seedCatalog>>;
beforeEach(async () => {
  await resetDb();
  cat = await seedCatalog();
});

const login = (email: string, password: string) => request(app).post("/api/auth/login").send({ email, password });

describe("per-account login lockout", () => {
  it("locks an account after 5 failures – even the correct password is refused while locked", async () => {
    const user = await createUser();
    for (let i = 0; i < 5; i++) expect((await login(user.email, "WrongPass#999")).status).toBe(401);
    const locked = await login(user.email, PASSWORD);
    expect(locked.status).toBe(429);
    expect(locked.body.error.code).toBe("ACCOUNT_TEMPORARILY_LOCKED");
    expect(locked.body.error.details.retryAfterSeconds).toBeGreaterThan(0);
    expect(await prisma.auditLog.count({ where: { action: "LOGIN_LOCKED", targetId: user.id } })).toBe(1);
  });

  it("treats unknown emails exactly like real ones, so the lock reveals nothing", async () => {
    const user = await createUser();
    for (let i = 0; i < 5; i++) {
      await login(user.email, "WrongPass#999");
      await login("nobody@test.local", "WrongPass#999");
    }
    const real = await login(user.email, "WrongPass#999");
    const fake = await login("nobody@test.local", "WrongPass#999");
    expect(real.status).toBe(429);
    expect(fake.status).toBe(429);
    expect(real.body.error.code).toBe(fake.body.error.code);
    expect(real.body.error.message).toBe(fake.body.error.message);
  });

  it("resets the counter after a successful sign-in", async () => {
    const user = await createUser();
    for (let i = 0; i < 4; i++) await login(user.email, "WrongPass#999");
    expect((await login(user.email, PASSWORD)).status).toBe(200);
    for (let i = 0; i < 4; i++) expect((await login(user.email, "WrongPass#999")).status).toBe(401);
  });

  it("locks per account, not globally – other users can still sign in", async () => {
    const victim = await createUser();
    const other = await createUser();
    for (let i = 0; i < 5; i++) await login(victim.email, "WrongPass#999");
    expect((await login(other.email, PASSWORD)).status).toBe(200);
  });
});

describe("logout", () => {
  it("clears the cookie and deletes the session even when the session has expired", async () => {
    const user = await createUser();
    const agent = await agentFor(user);
    await prisma.session.updateMany({ where: { userId: user.id }, data: { expiresAt: new Date(Date.now() - 60_000) } });
    const res = await agent.post("/api/auth/logout");
    expect(res.status).toBe(204);
    expect(String(res.headers["set-cookie"])).toMatch(/findit_session=;.*Expires=Thu, 01 Jan 1970/i);
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(0);
  });

  it("succeeds without any session cookie", async () => {
    expect((await request(app).post("/api/auth/logout")).status).toBe(204);
  });
});

describe("match review transitions", () => {
  async function pair() {
    const owner = await createUser("EMPLOYEE", { displayName: "Owner" });
    const finder = await createUser("EMPLOYEE", { displayName: "Finder" });
    const ownerAgent = await agentFor(owner);
    const finderAgent = await agentFor(finder);
    const lost = await createReport(ownerAgent, "lost", { name: "Blue Water Bottle", color: "Navy blue", brand: "Milton", categoryId: cat.bottles.id, locationId: cat.cafeteria.id, description: "Navy steel bottle with bamboo lid", identifyingMarks: "cat sticker", eventDate: isoDaysAgo(2) });
    await createReport(finderAgent, "found", { name: "Blue bottle", color: "Blue", categoryId: cat.bottles.id, locationId: cat.cafeteria.id, description: "Blue steel bottle with wooden lid and a cat sticker", eventDate: isoDaysAgo(2) });
    await runMatching();
    const match = await prisma.itemMatch.findFirstOrThrow();
    return { ownerAgent, lost, match, review: (action: string) => ownerAgent.post(`/api/matches/${match.id}/review`).send({ action }) };
  }

  it("refuses to restore a match that was never dismissed", async () => {
    const { review, ownerAgent, match } = await pair();
    await ownerAgent.get(`/api/matches/${match.id}`); // also covers VIEWED, the state the owner usually sees
    const res = await review("RESTORE");
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("INVALID_TRANSITION");
  });

  it("treats repeating the same action as a no-op (no second audit entry)", async () => {
    const { review, match } = await pair();
    expect((await review("DISMISS")).status).toBe(200);
    expect((await review("DISMISS")).status).toBe(200);
    expect(await prisma.auditLog.count({ where: { action: "MATCH_DISMISS", targetId: match.id } })).toBe(1);
  });

  it("allows dismiss → restore → confirm while both reports are active", async () => {
    const { review } = await pair();
    expect((await review("DISMISS")).body.data.status).toBe("DISMISSED");
    // Restored to an active suggestion; the response is the owner's view, and viewing marks it VIEWED.
    expect(["SUGGESTED", "VIEWED"]).toContain((await review("RESTORE")).body.data.status);
    expect((await review("CONFIRM")).body.data.status).toBe("CONFIRMED");
  });

  it("refuses to restore or confirm once a report is no longer active", async () => {
    const { review, ownerAgent, lost } = await pair();
    await review("DISMISS");
    await ownerAgent.post(`/api/reports/${lost.id}/withdraw`).send({}).expect(200);
    await runMatching(); // dismissed (reviewed) matches are kept for history
    for (const action of ["RESTORE", "CONFIRM"]) {
      const res = await review(action);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("MATCH_INACTIVE");
    }
  });
});

describe("office time zone date filters", () => {
  it("maps an office calendar day to the right UTC instants", () => {
    expect(officeDayStart("2026-12-10", "Asia/Kolkata").toISOString()).toBe("2026-12-09T18:30:00.000Z");
    expect(officeNextDayStart("2026-12-10", "Asia/Kolkata").toISOString()).toBe("2026-12-10T18:30:00.000Z");
    expect(officeDayStart("2026-12-10", "UTC").toISOString()).toBe("2026-12-10T00:00:00.000Z");
    expect(officeNextDayStart("2026-12-31", "UTC").toISOString()).toBe("2027-01-01T00:00:00.000Z");
    // Day of a DST change (US clocks go forward on 2026-03-08): midnight is still EST (UTC-5).
    expect(officeDayStart("2026-03-08", "America/New_York").toISOString()).toBe("2026-03-08T05:00:00.000Z");
    expect(officeNextDayStart("2026-03-08", "America/New_York").toISOString()).toBe("2026-03-09T04:00:00.000Z");
  });

  it("includes an early-morning handover in its own office day when filtering recoveries", async () => {
    // Recovery list filtering is exercised end-to-end in the claims tests; here we pin the boundary logic:
    // 01:00 IST on 10 Dec is 19:30 UTC on 9 Dec – it must count as 10 Dec, not 9 Dec.
    const handedOver = new Date("2026-12-09T19:30:00.000Z");
    expect(handedOver >= officeDayStart("2026-12-10", "Asia/Kolkata")).toBe(true);
    expect(handedOver < officeNextDayStart("2026-12-10", "Asia/Kolkata")).toBe(true);
    expect(handedOver < officeDayStart("2026-12-10", "UTC")).toBe(true); // the old UTC filter got this wrong
  });
});

describe("shared admin-role check", () => {
  it("only Admin and Super Admin count as administrators", () => {
    expect(isAdminRole("ADMIN")).toBe(true);
    expect(isAdminRole("SUPER_ADMIN")).toBe(true);
    expect(isAdminRole("EMPLOYEE")).toBe(false);
    expect(isAdminRole("AUDITOR")).toBe(false); // a future role must not become admin by default
  });
});
