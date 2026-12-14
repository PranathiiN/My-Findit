/**
 * "Is it one of these?" – while someone fills in Report Lost, find items colleagues have already reported
 * FOUND that look like what they've typed so far.
 *
 * Scoring reuses the matching engine, but only over the fields the person has actually filled in: a category,
 * location or date they haven't chosen yet must not count against a found item. Identifying marks are never
 * compared, so the score can't hint at the (hidden) marks on found items, and nothing private is returned.
 */
import type { z } from "zod";
import { prisma } from "../config/prisma.js";
import { reportRef } from "../utils/http.js";
import { getSettings } from "./config.service.js";
import { MATCHABLE } from "./matching/match.service.js";
import { scoreMatch, type MatchInput, type SignalKey } from "./matching/engine.js";
import type { similarFoundQuery } from "../validators/report.validators.js";

type Viewer = { id: string; role: string };
const DAY = 86_400_000;
const MAX_CANDIDATES = 500;
const MAX_RESULTS = 5;
/** Show a found item only when what's been typed matches it at least this well (0–100)… */
export const MIN_SIMILARITY = 55;
/** …and the item names are related (a wallet must not be suggested for "laptop", whatever else matches). */
const MIN_NAME_SIGNAL = 0.4;
const STRONG = 75;

/** Engine reasons that belong to a signal the person may not have filled in yet. */
const REASON_SIGNAL: [RegExp, SignalKey][] = [
  [/^Same category/, "category"],
  [/^Descriptions share/, "description"],
  [/^(Same location|Nearby location|Same building)/, "location"],
  [/^(Same day|Found within a day|Found \d+ days after)/, "date"],
];

/**
 * Similarity (0–100) of a partly filled lost report to one found item, over the signals the person has filled
 * in and both reports have. Null when it shouldn't be shown (too weak, or the item names are unrelated).
 */
export function scoreDraft(draft: MatchInput, found: MatchInput, provided: Record<SignalKey, boolean>, opts: Parameters<typeof scoreMatch>[2]) {
  const result = scoreMatch(draft, found, opts);
  const used = result.signals.filter((s) => provided[s.signal] && s.score !== null);
  const max = used.reduce((t, s) => t + s.weight, 0);
  const similarity = max ? Math.round((used.reduce((t, s) => t + s.weight * (s.score ?? 0), 0) / max) * 100) : 0;
  const nameScore = result.signals.find((s) => s.signal === "name")?.score ?? 0;
  if (similarity < MIN_SIMILARITY || nameScore < MIN_NAME_SIGNAL) return null;
  const reasons = result.reasons.filter((r) => !REASON_SIGNAL.some(([re, sig]) => re.test(r) && !provided[sig])).slice(0, 3);
  return { similarity, reasons };
}

export async function findSimilarFound(viewer: Viewer, q: z.infer<typeof similarFoundQuery>) {
  const settings = await getSettings();
  const [category, location] = await Promise.all([
    q.categoryId ? prisma.category.findUnique({ where: { id: q.categoryId } }) : null,
    q.locationId ? prisma.location.findUnique({ where: { id: q.locationId } }) : null,
  ]);
  const lostDate = q.eventDate ? new Date(`${q.eventDate}T00:00:00Z`) : null;
  const windowMs = settings.matching.dateWindowDays * DAY;
  // Found up to a day before it was last seen (clock/timezone slack) and within the matching window after it;
  // without a date yet, anything found within the window up to today.
  const eventDate = lostDate ? { gte: new Date(lostDate.getTime() - DAY), lte: new Date(lostDate.getTime() + windowMs) } : { gte: new Date(Date.now() - windowMs) };

  const candidates = await prisma.itemReport.findMany({
    where: { type: "FOUND", status: { in: MATCHABLE.FOUND }, creatorId: { not: viewer.id }, eventDate },
    include: {
      category: true,
      location: true,
      images: { where: { kind: "ITEM_IMAGE" }, select: { id: true }, orderBy: { createdAt: "asc" }, take: 1 },
      claims: { where: { claimantId: viewer.id, status: { in: ["PENDING", "UNDER_REVIEW", "APPROVED"] } }, select: { id: true }, take: 1 },
    },
    orderBy: { createdAt: "desc" },
    take: MAX_CANDIDATES,
  });

  const draft: MatchInput = {
    id: "draft",
    name: q.name,
    description: q.description ?? "",
    brand: q.brand ?? null,
    color: q.color ?? null,
    identifyingMarks: null, // never compared – see the note at the top
    additionalInfo: null,
    categoryId: category?.id ?? "", categoryName: category?.name ?? "",
    locationId: location?.id ?? "", locationName: location?.name ?? "", building: location?.building ?? null, floor: location?.floor ?? null,
    eventDate: lostDate ?? new Date(),
  };
  const provided: Record<SignalKey, boolean> = {
    // Brand and color count whenever both sides have one (the engine reports null otherwise); a color typed in the
    // name ("blue bottle") counts too.
    name: true, category: !!category, description: (q.description ?? "").length >= 10, brand: true, color: true,
    location: !!location, date: !!lostDate, identifyingMarks: false, image: false,
  };
  const opts = { weights: settings.matching.weights, unknownSignalCredit: settings.matching.unknownSignalCredit, imageEnabled: false };

  const scored = candidates.flatMap((f) => {
    const found: MatchInput = {
      id: f.id, name: f.name, description: f.description, brand: f.brand, color: f.color, identifyingMarks: null, additionalInfo: f.additionalInfo,
      categoryId: f.categoryId, categoryName: f.category.name, locationId: f.locationId, locationName: f.location.name,
      building: f.location.building, floor: f.location.floor, eventDate: f.eventDate,
    };
    const rated = scoreDraft(draft, found, provided, opts);
    if (!rated) return [];
    const { similarity, reasons } = rated;
    return [{
      id: f.id,
      ref: reportRef("FOUND", f.refNo),
      name: f.name,
      // Same fields any employee sees when browsing found items – never identifying marks or the finder.
      description: f.description.length > 140 ? `${f.description.slice(0, 137).trimEnd()}…` : f.description,
      category: f.category.name,
      location: f.location.name,
      eventDate: f.eventDate.toISOString().slice(0, 10),
      status: f.status,
      imageId: f.images[0]?.id ?? null,
      similarity,
      strength: similarity >= STRONG ? ("strong" as const) : ("possible" as const),
      reasons,
      alreadyClaimed: f.claims.length > 0,
    }];
  });

  scored.sort((a, b) => b.similarity - a.similarity || b.eventDate.localeCompare(a.eventDate));
  return { items: scored.slice(0, MAX_RESULTS), total: scored.length };
}
