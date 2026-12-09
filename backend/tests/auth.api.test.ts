import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/config/prisma.js";
import { agentFor, app, createUser, PASSWORD, resetDb } from "./helpers.js";

beforeEach(resetDb);

describe("authentication", () => {
  it("registers an employee, sets an HTTP-only cookie and never accepts a role from input", async () => {
    const res = await request(app).post("/api/auth/register").send({ email: "New.User@Test.local", displayName: "New User", password: "StrongPass#123", role: "SUPER_ADMIN" });
    expect(res.status).toBe(201);
    expect(res.body.data.user.role).toBe("EMPLOYEE");
    expect(res.body.data.user.email).toBe("new.user@test.local");
    expect(res.body.data.user.passwordHash).toBeUndefined();
    expect(String(res.headers["set-cookie"])).toMatch(/HttpOnly/i);
    const stored = await prisma.user.findUniqueOrThrow({ where: { email: "new.user@test.local" } });
    expect(stored.role).toBe("EMPLOYEE");
    expect(stored.passwordHash).toMatch(/^\$argon2id\$/);
  });

  it("rejects duplicate registration", async () => {
    const body = { email: "dup@test.local", displayName: "Dup", password: "StrongPass#123" };
    await request(app).post("/api/auth/register").send(body).expect(201);
    const res = await request(app).post("/api/auth/register").send(body);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("EMAIL_ALREADY_REGISTERED");
  });

  it("rejects weak passwords with field-level validation errors", async () => {
    const res = await request(app).post("/api/auth/register").send({ email: "weak@test.local", displayName: "Weak", password: "password" });
    expect(res.status).toBe(400);
    expect(res.body.error.details.password.length).toBeGreaterThan(0);
  });

  it("logs in, returns the current user, and logs out", async () => {
    const user = await createUser();
    const agent = await agentFor(user);
    const me = await agent.get("/api/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.data.user.id).toBe(user.id);
    await agent.post("/api/auth/logout").expect(204);
    const after = await agent.get("/api/auth/me");
    expect(after.status).toBe(401);
  });

  it("gives the same generic error for a wrong password and an unknown email", async () => {
    const user = await createUser();
    const wrong = await request(app).post("/api/auth/login").send({ email: user.email, password: "WrongPass#999" });
    const unknown = await request(app).post("/api/auth/login").send({ email: "nobody@test.local", password: "WrongPass#999" });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.error).toEqual(unknown.body.error);
  });

  it("blocks disabled accounts at login and revokes access for existing sessions", async () => {
    const user = await createUser();
    const agent = await agentFor(user);
    await prisma.user.update({ where: { id: user.id }, data: { isActive: false } });
    expect((await agent.get("/api/auth/me")).status).toBe(403);
    const res = await request(app).post("/api/auth/login").send({ email: user.email, password: PASSWORD });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("ACCOUNT_DISABLED");
  });

  it("enforces role authorization on the backend", async () => {
    const employee = await agentFor(await createUser("EMPLOYEE"));
    const admin = await agentFor(await createUser("ADMIN"));
    expect((await request(app).get("/api/admin/dashboard")).status).toBe(401);
    expect((await employee.get("/api/admin/dashboard")).status).toBe(403);
    expect((await employee.get("/api/admin/users")).status).toBe(403);
    expect((await admin.get("/api/admin/dashboard")).status).toBe(200);
    // Settings changes and role changes are Super Admin only.
    expect((await admin.put("/api/admin/settings").send({})).status).toBe(403);
  });

  it("supports the password reset flow and invalidates sessions", async () => {
    const user = await createUser();
    const agent = await agentFor(user);
    const fp = await request(app).post("/api/auth/forgot-password").send({ email: user.email });
    expect(fp.status).toBe(202);
    const token = fp.body.data.developmentResetToken;
    expect(token).toBeTruthy();
    const unknown = await request(app).post("/api/auth/forgot-password").send({ email: "ghost@test.local" });
    expect(unknown.body.data.message).toBe(fp.body.data.message);
    await request(app).post("/api/auth/reset-password").send({ token, password: "BrandNewPass#2026" }).expect(200);
    expect((await agent.get("/api/auth/me")).status).toBe(401);
    expect((await request(app).post("/api/auth/reset-password").send({ token, password: "AnotherPass#2026" })).status).toBe(400);
    expect((await request(app).post("/api/auth/login").send({ email: user.email, password: "BrandNewPass#2026" })).status).toBe(200);
  });

  it("changes password from account settings and requires the current password", async () => {
    const user = await createUser();
    const agent = await agentFor(user);
    const bad = await agent.post("/api/profile/change-password").send({ currentPassword: "nope", newPassword: "BrandNewPass#2026" });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details.currentPassword).toBeDefined();
    await agent.post("/api/profile/change-password").send({ currentPassword: PASSWORD, newPassword: "BrandNewPass#2026" }).expect(200);
    expect((await agent.get("/api/auth/me")).status).toBe(200); // current session kept
  });
});

describe("web security hardening", () => {
  it("rejects state-changing requests from a foreign origin (CSRF defence-in-depth)", async () => {
    const res = await request(app).post("/api/auth/login").set("Origin", "https://evil.example").send({ email: "a@b.c", password: "x" });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("INVALID_ORIGIN");
  });

  it("sets security headers and hides framework details", async () => {
    const res = await request(app).get("/api/health");
    expect(res.headers["x-powered-by"]).toBeUndefined();
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-frame-options"]).toBeDefined();
  });

  it("returns generic errors without stack traces for malformed input", async () => {
    const res = await request(app).post("/api/auth/login").set("Content-Type", "application/json").send("{bad json");
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).not.toMatch(/at \w+ \(|node_modules|\.ts:/);
  });

  it("rejects non-UUID identifiers and unknown routes cleanly", async () => {
    const agent = await agentFor(await createUser());
    expect((await agent.get("/api/reports/../../etc/passwd")).status).toBe(404);
    expect((await agent.get("/api/reports/not-a-uuid")).status).toBe(400);
    expect((await agent.get("/api/files/00000000-0000-4000-8000-000000000000")).status).toBe(404);
  });

  it("serves the OpenAPI document", async () => {
    const res = await request(app).get("/api/openapi.json");
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe("3.0.3");
    expect(Object.keys(res.body.paths).length).toBeGreaterThan(50);
  });
});
