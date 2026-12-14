/**
 * Optional local AI image-similarity client (PRD §6.6).
 *
 * - Disabled unless AI_ENABLED=true.
 * - Talks only to a LOCAL service (ai-service/, FastAPI) – images never leave the machine.
 * - Every failure is logged and swallowed: core workflows never depend on AI (FR-AI-01, FR-AI-04, NFR-07).
 * - Embeddings are cached per image sha256 and are not regenerated for unchanged images.
 */
import fs from "node:fs/promises";
import { env } from "../config/env.js";
import { prisma } from "../config/prisma.js";
import { logger } from "../utils/logger.js";
import { resolveStoragePath } from "./storage.service.js";

let lastStatus: { at: number; reachable: boolean; model: string | null; error?: string } | null = null;

async function call<T>(path: string, init?: RequestInit, timeoutMs = env.AI_TIMEOUT_MS): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${env.AI_SERVICE_URL}${path}`, { ...init, signal: controller.signal });
    if (!res.ok) throw new Error(`AI service responded ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function getAiStatus(force = false) {
  if (!env.AI_ENABLED) return { enabled: false, reachable: false, model: null as string | null, mode: "disabled" };
  if (!force && lastStatus && Date.now() - lastStatus.at < 30_000) {
    return { enabled: true, reachable: lastStatus.reachable, model: lastStatus.model, mode: lastStatus.reachable ? "embeddings" : "perceptual-hash-only", error: lastStatus.error };
  }
  try {
    const health = await call<{ status: string; model: string | null; embeddings: boolean }>("/health");
    lastStatus = { at: Date.now(), reachable: health.embeddings, model: health.model };
  } catch (error) {
    lastStatus = { at: Date.now(), reachable: false, model: null, error: (error as Error).message };
  }
  return { enabled: true, reachable: lastStatus.reachable, model: lastStatus.model, mode: lastStatus.reachable ? "embeddings" : "perceptual-hash-only", error: lastStatus.error };
}

// Text embeddings are cheap (~20 ms) and derived from report text, so they are cached in memory only.
const TEXT_CACHE_MAX = 5000;
const textCache = new Map<string, number[]>();

/** CLIP text embedding (same vector space as images). Returns null when AI is off/unavailable. Never throws. */
export async function embedText(text: string): Promise<number[] | null> {
  if (!env.AI_ENABLED) return null;
  const status = await getAiStatus();
  if (!status.reachable) return null;
  const key = `${status.model}|${text}`;
  const hit = textCache.get(key);
  if (hit) return hit;
  try {
    const result = await call<{ vector: number[] }>("/embed-text", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    if (!Array.isArray(result.vector) || result.vector.length === 0) throw new Error("Empty text embedding");
    if (textCache.size >= TEXT_CACHE_MAX) textCache.delete(textCache.keys().next().value!);
    textCache.set(key, result.vector);
    return result.vector;
  } catch (error) {
    logger.warn("AI text embedding failed; continuing without description-to-photo matching", { error: (error as Error).message });
    return null;
  }
}

/** Embeddings for a set of prompts keyed by name; null if any prompt can't be embedded. */
export async function embedTexts<K extends string>(prompts: Record<K, string>): Promise<Record<K, number[]> | null> {
  const out = {} as Record<K, number[]>;
  for (const [k, text] of Object.entries(prompts) as [K, string][]) {
    const v = await embedText(text);
    if (!v) return null;
    out[k] = v;
  }
  return out;
}

// ---------------------------------------------------------------- report-form pre-fill

/** Only pre-select a category when CLIP puts at least this much probability on it (11/14 correct in calibration). */
export const MIN_CATEGORY_CONFIDENCE = 0.5;
/**
 * Item name / colour: CLIP zero-shot over ~50 item types / 16 colours. A suggestion is made only when the top answer
 * is reasonably sure AND clearly ahead of the runner-up, so near ties (navy vs black) leave the field empty.
 * Starting values – retune on real office photos like MIN_CATEGORY_CONFIDENCE.
 */
export const MIN_ITEM_CONFIDENCE = 0.4;
export const MIN_COLOR_CONFIDENCE = 0.35;
export const MIN_MARGIN = 0.1;
/** Description + OCR take ~8–10 s on a laptop CPU; allow for a cold model. */
const ANALYZE_TIMEOUT_MS = 45_000;

export type PhotoSuggestions = {
  available: boolean;
  category: { id: string; name: string; confidence: number } | null;
  description: string | null;
  name: { value: string; confidence: number } | null;
  color: { value: string; confidence: number } | null;
  /** From text printed on the item (most reliable) or named in the photo description. */
  brand: { value: string; source: "text" | "caption" } | null;
  /** Other printed text, e.g. 'Visible text: "AK-2024"'. */
  identifyingMarks: string | null;
};

type Label = { label: string; score: number; runnerUp?: number } | null | undefined;
type AnalyzeResult = {
  categories?: { id: string; score: number }[];
  description?: string | null;
  item?: Label;
  color?: Label;
  brand?: { name: string; source: "text" | "caption" } | null;
  visibleText?: string | null;
};

/** Trim, collapse whitespace, drop control characters and cap the length to what the form accepts. */
// eslint-disable-next-line no-control-regex -- stripping control characters is the point
const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");

function confident(l: Label, min: number, max: number) {
  if (!l || typeof l.score !== "number" || l.score < min || l.score - (l.runnerUp ?? 0) < MIN_MARGIN) return null;
  const value = clean(l.label, max);
  return value ? { value, confidence: Math.round(l.score * 100) / 100 } : null;
}

/** Turn the AI service's raw answer into form suggestions (thresholds, sanitising). Pure – unit tested. */
export function toSuggestions(result: AnalyzeResult, categories: { id: string; name: string }[]): PhotoSuggestions {
  const top = result.categories?.[0];
  const match = top && top.score >= MIN_CATEGORY_CONFIDENCE ? categories.find((c) => c.id === top.id) : undefined;
  const description = clean(result.description, 2000);
  const brand = result.brand ? clean(result.brand.name, 80) : "";
  const marks = clean(result.visibleText, 500);
  return {
    available: true,
    category: match ? { id: match.id, name: match.name, confidence: Math.round(top!.score * 100) / 100 } : null,
    description: description.length >= 10 ? description : null,
    name: confident(result.item, MIN_ITEM_CONFIDENCE, 120),
    color: confident(result.color, MIN_COLOR_CONFIDENCE, 60),
    brand: brand ? { value: brand, source: result.brand!.source === "text" ? "text" : "caption" } : null,
    identifyingMarks: marks.length >= 5 ? marks : null,
  };
}

/** "Phones, laptops and headphones" -> ["Phones", "laptops", "headphones"] */
export function categoryTerms(c: { name: string; description: string | null }): string[] {
  const examples = (c.description ?? "").split(/,|\band\b|;|\//i).map((s) => s.trim()).filter((s) => s.length > 1 && s.length <= 60);
  return [c.name, ...examples].slice(0, 30);
}

/**
 * Suggest form values for a report from one photo (in memory; never stored): category, description, item name,
 * colour, brand and visible text.
 * Never throws for AI problems – returns `available: false` so the form simply stays as it is.
 */
export async function suggestFromPhoto(image: Buffer): Promise<PhotoSuggestions> {
  const none: PhotoSuggestions = { available: false, category: null, description: null, name: null, color: null, brand: null, identifyingMarks: null };
  if (!env.AI_ENABLED) return none;
  const status = await getAiStatus();
  if (!status.reachable) return none;

  // "Other" is a fallback the user picks deliberately – it is never suggested.
  const categories = (await prisma.category.findMany({ where: { isActive: true } })).filter((c) => !/^other$/i.test(c.name.trim()));
  try {
    const result = await call<AnalyzeResult>(
      "/analyze",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // fields: also item name, colour, brand and visible text (an older AI service ignores it and omits them).
        body: JSON.stringify({ image_base64: image.toString("base64"), categories: categories.map((c) => ({ id: c.id, terms: categoryTerms(c) })), describe: true, fields: true }),
      },
      ANALYZE_TIMEOUT_MS,
    );
    return toSuggestions(result, categories);
  } catch (error) {
    logger.warn("AI photo analysis failed; the form is left for the user to fill in", { error: (error as Error).message });
    return none;
  }
}

/** Generate embeddings for a report's images that don't have an up-to-date one. Never throws. */
export async function ensureEmbeddings(reportId: string) {
  if (!env.AI_ENABLED) return;
  const status = await getAiStatus();
  if (!status.reachable) return;
  const files = await prisma.fileAsset.findMany({ where: { reportId, kind: "ITEM_IMAGE" }, include: { embedding: true } });
  for (const file of files) {
    if (file.embedding && file.embedding.sourceSha === file.sha256) continue;
    try {
      const bytes = await fs.readFile(resolveStoragePath("ITEM_IMAGE", file.storageName));
      const result = await call<{ model: string; vector: number[] }>("/embed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image_base64: bytes.toString("base64") }),
      });
      if (!Array.isArray(result.vector) || result.vector.length === 0) throw new Error("Empty embedding");
      await prisma.imageEmbedding.upsert({
        where: { fileId: file.id },
        update: { vector: result.vector, model: result.model, sourceSha: file.sha256 },
        create: { fileId: file.id, vector: result.vector, model: result.model, sourceSha: file.sha256 },
      });
    } catch (error) {
      logger.warn("AI embedding failed; continuing with rule-based matching", { fileId: file.id, error });
      lastStatus = null;
    }
  }
}
