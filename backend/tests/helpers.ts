import argon2 from "argon2";
import sharp from "sharp";
import request from "supertest";
import type { Role } from "@prisma/client";
import { createApp } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { clearSettingsCache } from "../src/services/config.service.js";
import { resetLoginThrottle } from "../src/services/login-throttle.service.js";
import { processPendingJobs } from "../src/services/matching/match.service.js";

export const app = createApp();
export const PASSWORD = "TestPassword#2026";
let hash: string | null = null;

/** Wipe every table (test database only). */
export async function resetDb() {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  const sql = `TRUNCATE TABLE ${tables.map((t) => `"${t.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`;
  for (let attempt = 1; ; attempt++) {
    try {
      await prisma.$executeRawUnsafe(sql);
      break;
    } catch (error) {
      if (attempt >= 5) throw error; // retry if a request from a previous test is still finishing
      await new Promise((r) => setTimeout(r, 200 * attempt));
    }
  }
  clearSettingsCache();
  resetLoginThrottle();
}

export async function createUser(role: Role = "EMPLOYEE", overrides: { email?: string; displayName?: string; isActive?: boolean } = {}) {
  hash ??= await argon2.hash(PASSWORD, { type: argon2.argon2id });
  const n = Math.random().toString(36).slice(2, 8);
  return prisma.user.create({ data: { email: overrides.email ?? `${role.toLowerCase()}-${n}@test.local`, displayName: overrides.displayName ?? `${role} ${n}`, passwordHash: hash, role, isActive: overrides.isActive ?? true } });
}

/** Signed-in supertest agent (keeps the session cookie). */
export async function agentFor(user: { email: string }) {
  const agent = request.agent(app);
  const res = await agent.post("/api/auth/login").send({ email: user.email, password: PASSWORD });
  if (res.status !== 200) throw new Error(`login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return agent;
}

export async function seedCatalog() {
  const [electronics, bottles, bags] = await Promise.all([
    prisma.category.create({ data: { name: "Electronics" } }),
    prisma.category.create({ data: { name: "Bottles" } }),
    prisma.category.create({ data: { name: "Bags" } }),
  ]);
  const [cafeteria, room1, room2, parking] = await Promise.all([
    prisma.location.create({ data: { name: "Cafeteria", building: "Main", floor: "G" } }),
    prisma.location.create({ data: { name: "Meeting Room 1", building: "Main", floor: "1" } }),
    prisma.location.create({ data: { name: "Meeting Room 2", building: "Main", floor: "1" } }),
    prisma.location.create({ data: { name: "Parking", building: "Annex", floor: "B1" } }),
  ]);
  return { electronics, bottles, bags, cafeteria, room1, room2, parking };
}

export const isoDaysAgo = (n: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};

export async function pngBuffer(color = "#1769d2", size = 64) {
  return sharp({ create: { width: size, height: size, channels: 3, background: color } }).png().toBuffer();
}

type ReportInput = { name: string; categoryId: string; locationId: string; description?: string; eventDate?: string; brand?: string; color?: string; identifyingMarks?: string; additionalInfo?: string };

export async function createReport(agent: ReturnType<typeof request.agent>, type: "lost" | "found", input: ReportInput, images: Buffer[] = []) {
  const data = { description: `${input.name} description with details`, eventDate: isoDaysAgo(1), ...input };
  let req = agent.post(`/api/reports/${type}`).field("data", JSON.stringify(data));
  images.forEach((b, i) => { req = req.attach("images", b, { filename: `photo${i}.png`, contentType: "image/png" }); });
  const res = await req;
  if (res.status !== 201) throw new Error(`create report failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data as { id: string; ref: string; status: string };
}

/** Drive the async matching queue synchronously in tests. */
export const runMatching = () => processPendingJobs(200);

export function createClaim(agent: ReturnType<typeof request.agent>, foundReportId: string, extra: Record<string, unknown> = {}, files: { buf: Buffer; name: string; type: string }[] = []) {
  let req = agent.post("/api/claims").field("data", JSON.stringify({ foundReportId, explanation: "This is mine – it has my initials engraved under the lid.", declaration: true, ...extra }));
  files.forEach((f) => { req = req.attach("evidence", f.buf, { filename: f.name, contentType: f.type }); });
  return req;
}
