import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { env } from "../src/config/env.js";
import { prisma } from "../src/config/prisma.js";
import { getAiStatus } from "../src/services/ai.service.js";
import { agentFor, createReport, createUser, pngBuffer, resetDb, runMatching, seedCatalog } from "./helpers.js";

/**
 * Optional AI image similarity (PRD §6.6). The real service is Python/FastAPI; here a tiny local
 * HTTP server stands in for it so both the "available" and "unavailable" paths are tested.
 */
let cat: Awaited<ReturnType<typeof seedCatalog>>;
const original = { enabled: env.AI_ENABLED, url: env.AI_SERVICE_URL };

beforeEach(async () => {
  await resetDb();
  cat = await seedCatalog();
});
afterEach(() => {
  env.AI_ENABLED = original.enabled;
  env.AI_SERVICE_URL = original.url;
});

async function twoSimilarReports() {
  const a = await agentFor(await createUser());
  const b = await agentFor(await createUser());
  const img = await pngBuffer("#202830", 96);
  const lost = await createReport(a, "lost", { name: "Headphones", categoryId: cat.electronics.id, locationId: cat.room1.id }, [img]);
  const found = await createReport(b, "found", { name: "Headphones", categoryId: cat.electronics.id, locationId: cat.room1.id }, [img]);
  return { lost, found };
}

describe("optional AI image matching", () => {
  it("AI disabled: no AI calls, matching uses rules only", async () => {
    env.AI_ENABLED = false;
    expect((await getAiStatus(true)).mode).toBe("disabled");
    await twoSimilarReports();
    await runMatching();
    const m = await prisma.itemMatch.findFirstOrThrow();
    expect((m.signals as { signal: string }[]).some((s) => s.signal === "image")).toBe(false);
    expect(await prisma.imageEmbedding.count()).toBe(0);
  });

  it("AI enabled but service unreachable: falls back to perceptual hashing, never fails", async () => {
    env.AI_ENABLED = true;
    env.AI_SERVICE_URL = "http://127.0.0.1:9"; // nothing listens here
    const status = await getAiStatus(true);
    expect(status).toMatchObject({ enabled: true, reachable: false, mode: "perceptual-hash-only" });
    await twoSimilarReports();
    expect(await runMatching()).toBeGreaterThan(0);
    const m = await prisma.itemMatch.findFirstOrThrow();
    const image = (m.signals as { signal: string; detail: string; score: number }[]).find((s) => s.signal === "image");
    expect(image?.detail).toMatch(/Perceptual hash/);
    expect(image?.score).toBe(1); // identical photos
    expect(await prisma.matchJob.count({ where: { status: "FAILED" } })).toBe(0);
  });

  it("AI enabled and available: stores embeddings once per image and uses cosine similarity", async () => {
    let embedCalls = 0;
    const server = http.createServer((req, res) => {
      res.setHeader("Content-Type", "application/json");
      if (req.url === "/health") return res.end(JSON.stringify({ status: "ok", embeddings: true, model: "fake-clip" }));
      if (req.url === "/embed") {
        embedCalls++;
        req.resume();
        return req.on("end", () => res.end(JSON.stringify({ model: "fake-clip", vector: [0.6, 0.8, 0] })));
      }
      res.statusCode = 404;
      res.end("{}");
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    try {
      env.AI_ENABLED = true;
      env.AI_SERVICE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      expect((await getAiStatus(true)).mode).toBe("embeddings");
      const { lost } = await twoSimilarReports();
      await runMatching();
      expect(await prisma.imageEmbedding.count()).toBe(2);
      const calls = embedCalls;
      const m = await prisma.itemMatch.findFirstOrThrow();
      const image = (m.signals as { signal: string; detail: string }[]).find((s) => s.signal === "image");
      expect(image?.detail).toMatch(/AI photo comparison/);
      expect(m.reasons.some((r) => r.includes("Photos look similar"))).toBe(true);
      // Unchanged images are not re-embedded on re-run.
      const { runMatchingForReport } = await import("../src/services/matching/match.service.js");
      await runMatchingForReport(lost.id);
      expect(embedCalls).toBe(calls);
      // Similarity alone never changes ownership/status.
      expect(await prisma.claim.count()).toBe(0);
      expect((await prisma.itemReport.findUniqueOrThrow({ where: { id: lost.id } })).status).toBe("OPEN");
    } finally {
      server.close();
    }
  });

  it("AI enabled: a photo-less lost report is compared with the found photo via CLIP text embeddings", async () => {
    const texts: string[] = [];
    const server = http.createServer((req, res) => {
      res.setHeader("Content-Type", "application/json");
      if (req.url === "/health") return res.end(JSON.stringify({ status: "ok", embeddings: true, model: "fake-clip-text" }));
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        if (req.url === "/embed") return res.end(JSON.stringify({ model: "fake-clip-text", vector: [1, 0, 0] }));
        if (req.url === "/embed-text") {
          const { text } = JSON.parse(body) as { text: string };
          texts.push(text);
          // The lost description points at the photo; every generic "other item" prompt points elsewhere.
          return res.end(JSON.stringify({ model: "fake-clip-text", vector: text.includes("Headphones") ? [0.95, 0.312, 0] : [0, 0.5, 0.866] }));
        }
        res.statusCode = 404;
        res.end("{}");
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    try {
      env.AI_ENABLED = true;
      env.AI_SERVICE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      await getAiStatus(true);
      const a = await agentFor(await createUser());
      const b = await agentFor(await createUser());
      await createReport(a, "lost", { name: "Headphones", color: "Black", categoryId: cat.electronics.id, locationId: cat.room1.id });
      await createReport(b, "found", { name: "Headphones", categoryId: cat.electronics.id, locationId: cat.room1.id }, [await pngBuffer("#202830", 96)]);
      await runMatching();
      const m = await prisma.itemMatch.findFirstOrThrow();
      const image = (m.signals as { signal: string; detail: string; score: number }[]).find((s) => s.signal === "image");
      expect(image?.detail).toMatch(/lost description vs found photo/);
      expect(image?.score).toBe(1);
      expect(texts).toContain("a photo of a Black Headphones");
    } finally {
      server.close();
    }
  });
});
