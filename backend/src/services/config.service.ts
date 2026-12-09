import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { env } from "../config/env.js";

export const matchingWeightsSchema = z.object({
  category: z.number().min(0).max(100),
  name: z.number().min(0).max(100),
  description: z.number().min(0).max(100),
  brand: z.number().min(0).max(100),
  color: z.number().min(0).max(100),
  identifyingMarks: z.number().min(0).max(100),
  location: z.number().min(0).max(100),
  date: z.number().min(0).max(100),
  image: z.number().min(0).max(100),
});

export const settingsSchema = z.object({
  matching: z.object({
    threshold: z.number().int().min(1).max(100),
    dateWindowDays: z.number().int().min(1).max(365),
    unknownSignalCredit: z.number().min(0).max(1),
    weights: matchingWeightsSchema,
  }),
  privacy: z.object({
    /** OQ-07: hide exact identifying marks on FOUND reports from non-owners so claims can be validated. */
    hideFoundIdentifyingMarks: z.boolean(),
    /** OQ-04: can an employee claim an item they reported as found? */
    allowSelfClaim: z.boolean(),
    /** Show the reporter's display name on item details to other employees. */
    showReporterName: z.boolean(),
  }),
});

export type AppSettings = z.infer<typeof settingsSchema>;
export type MatchingWeights = z.infer<typeof matchingWeightsSchema>;

export const DEFAULT_SETTINGS: AppSettings = {
  matching: {
    threshold: env.MATCH_THRESHOLD,
    dateWindowDays: 60,
    unknownSignalCredit: 0.4,
    weights: { category: 20, name: 25, description: 10, brand: 10, color: 10, identifyingMarks: 10, location: 5, date: 10, image: 15 },
  },
  privacy: { hideFoundIdentifyingMarks: true, allowSelfClaim: false, showReporterName: true },
};

const KEY = "settings";
let cache: { value: AppSettings; at: number } | null = null;

export async function getSettings(): Promise<AppSettings> {
  if (cache && Date.now() - cache.at < 5000) return cache.value;
  const row = await prisma.appConfig.findUnique({ where: { key: KEY } });
  const merged = row ? settingsSchema.safeParse(deepMerge(DEFAULT_SETTINGS, row.value as object)) : null;
  const value = merged?.success ? merged.data : DEFAULT_SETTINGS;
  cache = { value, at: Date.now() };
  return value;
}

export async function saveSettings(input: AppSettings, actorId: string) {
  const value = settingsSchema.parse(input);
  await prisma.appConfig.upsert({ where: { key: KEY }, update: { value, updatedById: actorId }, create: { key: KEY, value, updatedById: actorId } });
  cache = null;
  return value;
}

export function clearSettingsCache() {
  cache = null;
}

function deepMerge<T>(base: T, patch: object): T {
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(patch)) {
    const b = (base as Record<string, unknown>)[k];
    out[k] = v && typeof v === "object" && !Array.isArray(v) && b && typeof b === "object" ? deepMerge(b, v as object) : v;
  }
  return out as T;
}
