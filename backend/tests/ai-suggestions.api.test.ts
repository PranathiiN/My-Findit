import http from "node:http";
import type { AddressInfo } from "node:net";
import { readdirSync } from "node:fs";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { env } from "../src/config/env.js";
import { prisma } from "../src/config/prisma.js";
import { categoryTerms, getAiStatus } from "../src/services/ai.service.js";
import { uploadRoot } from "../src/services/storage.service.js";
import { agentFor, app, createUser, pngBuffer, resetDb, seedCatalog } from "./helpers.js";

/**
 * AI pre-fill of the report form (Category + Description from a photo). A tiny local HTTP server stands
 * in for the Python service so the contract, thresholds and fallbacks are tested without model weights.
 */
let cat: Awaited<ReturnType<typeof seedCatalog>>;
const original = { enabled: env.AI_ENABLED, url: env.AI_SERVICE_URL };
type AnalyzeBody = { image_base64: string; categories: { id: string; terms: string[] }[]; describe: boolean };

beforeEach(async () => {
  await resetDb();
  cat = await seedCatalog();
});
afterEach(() => {
  env.AI_ENABLED = original.enabled;
  env.AI_SERVICE_URL = original.url;
});

/** Fake AI service; `respond` decides the /analyze answer from the request body. */
async function fakeAi(respond: (body: AnalyzeBody) => unknown) {
  const seen: AnalyzeBody[] = [];
  const server = http.createServer((req, res) => {
    res.setHeader("Content-Type", "application/json");
    if (req.url === "/health") return res.end(JSON.stringify({ status: "ok", embeddings: true, model: "fake-clip", caption: true }));
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      if (req.url !== "/analyze") {
        res.statusCode = 404;
        return res.end("{}");
      }
      const body = JSON.parse(raw) as AnalyzeBody;
      seen.push(body);
      res.end(JSON.stringify(respond(body)));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  env.AI_ENABLED = true;
  env.AI_SERVICE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  await getAiStatus(true);
  return { seen, close: () => server.close() };
}

const storedItemFiles = () => readdirSync(path.join(uploadRoot, "items")).filter((f) => f !== ".gitkeep").length;

describe("AI photo suggestions for the report form", () => {
  it("suggests the top category and a description; the photo is not stored", async () => {
    await prisma.category.update({ where: { id: cat.electronics.id }, data: { description: "Phones, laptops and headphones" } });
    const other = await prisma.category.create({ data: { name: "Other", description: "Anything else" } });
    const ai = await fakeAi((b) => ({
      categories: [{ id: cat.electronics.id, score: 0.93 }, { id: cat.bags.id, score: 0.05 }],
      description: "A pair of black over-ear headphones on a desk.",
      echo: b.categories.length,
    }));
    try {
      const agent = await agentFor(await createUser());
      const filesBefore = storedItemFiles();
      const res = await agent.post("/api/ai/photo-suggestions").attach("image", await pngBuffer("#222", 96), "headphones.png");
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({
        available: true,
        category: { id: cat.electronics.id, name: "Electronics", confidence: 0.93 },
        description: "A pair of black over-ear headphones on a desk.",
      });
      // Example items from the category description are sent as extra prompts; "Other" is never suggested.
      const sent = ai.seen[0].categories;
      expect(sent.find((c) => c.id === cat.electronics.id)?.terms).toEqual(["Electronics", "Phones", "laptops", "headphones"]);
      expect(sent.some((c) => c.id === other.id)).toBe(false);
      // In-memory only: no file written, no FileAsset row.
      expect(storedItemFiles()).toBe(filesBefore);
      expect(await prisma.fileAsset.count()).toBe(0);
    } finally {
      ai.close();
    }
  });

  it("leaves the category empty when the model isn't confident, and drops too-short descriptions", async () => {
    const ai = await fakeAi(() => ({ categories: [{ id: cat.bags.id, score: 0.37 }], description: "Bag." }));
    try {
      const agent = await agentFor(await createUser());
      const res = await agent.post("/api/ai/photo-suggestions").attach("image", await pngBuffer(), "x.png");
      expect(res.body.data).toEqual({ available: true, category: null, description: null });
    } finally {
      ai.close();
    }
  });

  it("reports unavailable (never errors) when AI is disabled or the service is down", async () => {
    const agent = await agentFor(await createUser());
    env.AI_ENABLED = false;
    expect((await agent.get("/api/ai/status")).body.data).toEqual({ photoSuggestions: false });
    let res = await agent.post("/api/ai/photo-suggestions").attach("image", await pngBuffer(), "x.png");
    expect(res.status).toBe(200);
    expect(res.body.data.available).toBe(false);

    env.AI_ENABLED = true;
    env.AI_SERVICE_URL = "http://127.0.0.1:9";
    await getAiStatus(true);
    res = await agent.post("/api/ai/photo-suggestions").attach("image", await pngBuffer(), "x.png");
    expect(res.status).toBe(200);
    expect(res.body.data.available).toBe(false);
  });

  it("validates the upload and requires sign-in", async () => {
    const ai = await fakeAi(() => ({ categories: [], description: null }));
    try {
      expect((await request(app).post("/api/ai/photo-suggestions").attach("image", await pngBuffer(), "x.png")).status).toBe(401);
      const agent = await agentFor(await createUser());
      const fake = await agent.post("/api/ai/photo-suggestions").attach("image", Buffer.from("not really an image"), "photo.jpg");
      expect(fake.status).toBe(400);
      expect(fake.body.error.code).toBe("INVALID_FILE_CONTENT");
      expect((await agent.post("/api/ai/photo-suggestions").send({})).status).toBe(400);
      expect(ai.seen).toHaveLength(0);
    } finally {
      ai.close();
    }
  });

  it("builds category prompts from the name and example items", () => {
    expect(categoryTerms({ name: "Keys", description: "Keys, key fobs and keyrings" })).toEqual(["Keys", "Keys", "key fobs", "keyrings"]);
    expect(categoryTerms({ name: "Clothing", description: null })).toEqual(["Clothing"]);
  });
});
