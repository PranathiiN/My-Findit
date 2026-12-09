/**
 * FindIt rule-based matching engine (PRD §6.5).
 *
 * Produces a 0–100 SIMILARITY score with human-readable reasons and differences.
 * The score is an indication of similarity between two reports – it is NOT a probability
 * of ownership and never approves a claim or changes ownership (FR-MATCH-04, FR-CLAIM-08).
 *
 * Every weight/threshold is configurable (Admin Settings) and is a tuning hypothesis (PRD §6.5 note).
 */
import type { MatchingWeights } from "../config.service.js";
import { hammingDistance } from "../storage.service.js";

export const SCORING_VERSION = "rules-v1";

export type MatchInput = {
  id: string;
  name: string;
  description: string;
  brand?: string | null;
  color?: string | null;
  identifyingMarks?: string | null;
  additionalInfo?: string | null;
  categoryId: string;
  categoryName: string;
  locationId: string;
  locationName: string;
  building?: string | null;
  floor?: string | null;
  eventDate: Date;
  imageHashes?: string[];
  embeddings?: number[][];
  /** CLIP text embedding of `clipPrompt(report)`; only set for a photo-less report whose counterpart has photos. */
  textEmbedding?: number[];
};

export type SignalKey = keyof MatchingWeights;
export type Signal = { signal: SignalKey; label: string; weight: number; score: number | null; detail: string };
export type MatchResult = { score: number; signals: Signal[]; reasons: string[]; differences: string[] };

export type EngineOptions = {
  weights: MatchingWeights;
  unknownSignalCredit: number;
  imageEnabled: boolean;
  /** CLIP text embeddings of DISTRACTOR_PROMPTS, keyed by object family. Required for text-to-image scoring. */
  textDistractors?: Record<string, number[]>;
};

/**
 * Generic prompts for common office items, keyed by the SYNONYM_GROUPS family. Text-to-image similarity is
 * judged RELATIVE to these: a found photo supports a lost description only if it matches that description
 * better than it matches every other kind of item (raw CLIP text/image cosines overlap too much to threshold).
 */
export const DISTRACTOR_PROMPTS: Record<string, string> = {
  headphones: "headphones", bottle: "a water bottle", laptop: "a laptop", phone: "a mobile phone", bag: "a bag",
  wallet: "a wallet", keys: "keys", glasses: "glasses", badge: "an ID card on a lanyard", charger: "a charger cable",
  umbrella: "an umbrella", jacket: "a jacket", watch: "a wristwatch", mouse: "a computer mouse", notebook: "a notebook",
  pen: "a pen", mug: "a coffee mug", ring: "a ring or necklace", tablet: "a tablet", shoes: "shoes", lunchbox: "a lunch box",
};
export const distractorPrompt = (family: string) => `a photo of ${DISTRACTOR_PROMPTS[family]}`;

/** The text CLIP compares with a photo, e.g. "a photo of a Navy blue Milton Blue Water Bottle". */
export function clipPrompt(r: Pick<MatchInput, "name" | "brand" | "color">): string {
  return `a photo of a ${[r.color, r.brand, r.name].filter((s) => s && s.trim()).join(" ")}`.replace(/\s+/g, " ").trim().slice(0, 300);
}

// ---------------------------------------------------------------- text helpers

const STOPWORDS = new Set(
  "a an the and or of in on at to for with my our your his her its is was were be been it this that these those from by near left lost found has have had some small large big very item one two inside outside about".split(" "),
);

/** Canonical object families so that "headset" ≈ "headphones", "flask" ≈ "bottle", etc. */
const SYNONYM_GROUPS: Record<string, string[]> = {
  headphones: ["headphone", "headphones", "headset", "headsets", "earphone", "earphones", "earbud", "earbuds", "airpods", "airpod"],
  bottle: ["bottle", "bottles", "flask", "tumbler", "thermos", "sipper"],
  laptop: ["laptop", "laptops", "macbook", "chromebook", "ultrabook"],
  phone: ["phone", "phones", "mobile", "smartphone", "iphone", "cellphone", "android"],
  bag: ["bag", "bags", "backpack", "rucksack", "satchel", "tote", "handbag", "sling", "pouch", "briefcase"],
  wallet: ["wallet", "purse", "billfold", "cardholder"],
  keys: ["key", "keys", "keychain", "keyring", "fob"],
  glasses: ["glasses", "spectacles", "eyeglasses", "sunglasses", "specs", "shades"],
  badge: ["badge", "lanyard", "idcard", "accesscard"],
  charger: ["charger", "adapter", "adaptor", "cable", "powerbank"],
  umbrella: ["umbrella", "brolly"],
  jacket: ["jacket", "coat", "hoodie", "sweater", "blazer", "sweatshirt", "cardigan"],
  watch: ["watch", "smartwatch", "wristwatch"],
  mouse: ["mouse", "trackpad"],
  notebook: ["notebook", "diary", "journal", "planner", "notepad"],
  pen: ["pen", "pens", "pencil", "stylus"],
  mug: ["mug", "cup"],
  ring: ["ring", "bracelet", "necklace", "earring", "earrings", "jewellery", "jewelry"],
  tablet: ["tablet", "ipad", "kindle"],
  shoes: ["shoe", "shoes", "sneaker", "sneakers", "sandal", "sandals", "slipper", "slippers", "footwear"],
  lunchbox: ["lunchbox", "tiffin"],
};
const CANONICAL = new Map<string, string>();
for (const [canon, words] of Object.entries(SYNONYM_GROUPS)) for (const w of words) CANONICAL.set(w, canon);

const COLOR_FAMILIES: Record<string, string[]> = {
  black: ["black", "jet", "charcoal", "ebony"],
  white: ["white", "ivory", "cream", "offwhite"],
  grey: ["grey", "gray", "silver", "graphite", "ash", "gunmetal"],
  blue: ["blue", "navy", "teal", "turquoise", "cyan", "azure", "cobalt", "aqua", "indigo"],
  red: ["red", "maroon", "burgundy", "crimson", "scarlet", "wine"],
  green: ["green", "olive", "lime", "mint", "emerald", "khaki"],
  yellow: ["yellow", "gold", "golden", "mustard"],
  orange: ["orange", "peach", "coral", "rust"],
  pink: ["pink", "rose", "magenta", "fuchsia"],
  purple: ["purple", "violet", "lavender", "lilac", "plum"],
  brown: ["brown", "tan", "beige", "chocolate", "coffee", "camel", "bronze"],
};
const COLOR_FAMILY = new Map<string, string>();
for (const [family, words] of Object.entries(COLOR_FAMILIES)) for (const w of words) COLOR_FAMILY.set(w, family);

export function tokenize(text: string | null | undefined): string[] {
  if (!text) return [];
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t))
    .map((t) => CANONICAL.get(t) ?? stem(t));
}

function stem(t: string) {
  if (CANONICAL.has(t)) return CANONICAL.get(t)!;
  if (t.length > 4 && t.endsWith("ies")) return `${t.slice(0, -3)}y`;
  if (t.length > 4 && t.endsWith("es") && /(ch|sh|x|ss)es$/.test(t)) return t.slice(0, -2);
  if (t.length > 3 && t.endsWith("s") && !t.endsWith("ss")) return t.slice(0, -1);
  return t;
}

function dice(a: Set<string>, b: Set<string>) {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  return (2 * inter) / (a.size + b.size);
}

function overlapCoefficient(a: Set<string>, b: Set<string>) {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  return inter / Math.min(a.size, b.size);
}

function trigrams(s: string) {
  const clean = ` ${s.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim()} `;
  const set = new Set<string>();
  for (let i = 0; i < clean.length - 2; i++) set.add(clean.slice(i, i + 3));
  return set;
}

/** The object type is usually the last canonical noun of an item name ("Blue Hydro Flask bottle" -> bottle). */
function objectType(name: string): string | null {
  const tokens = tokenize(name);
  for (let i = tokens.length - 1; i >= 0; i--) if (SYNONYM_GROUPS[tokens[i]]) return tokens[i];
  return tokens.at(-1) ?? null;
}

/** Known object families mentioned in a report (name first; description only if the name names none). */
function objectFamilies(r: Pick<MatchInput, "name" | "description">): Set<string> {
  const pick = (t: string) => new Set(tokenize(t).filter((x) => SYNONYM_GROUPS[x] || DISTRACTOR_PROMPTS[x]));
  const fromName = pick(r.name);
  return fromName.size ? fromName : pick(r.description);
}

function colorsOf(...texts: (string | null | undefined)[]) {
  const raw = new Set<string>();
  for (const t of texts) for (const w of (t ?? "").toLowerCase().split(/[^a-z]+/)) if (COLOR_FAMILY.has(w)) raw.add(w);
  return raw;
}

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const dayMs = 86_400_000;
const pct = (n: number) => `${Math.round(n * 100)}%`;

function cosine(a: number[], b: number[]) {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

// ---------------------------------------------------------------- signals

function nameSignal(lost: MatchInput, found: MatchInput) {
  const typeL = objectType(lost.name);
  const typeF = objectType(found.name);
  const sameType = typeL !== null && typeL === typeF;
  const tokenSim = dice(new Set(tokenize(lost.name)), new Set(tokenize(found.name)));
  const charSim = dice(trigrams(lost.name), trigrams(found.name));
  const textSim = Math.max(tokenSim, charSim);
  // Both names name a *known* object type and they differ (bag vs charger): shared words like
  // "laptop" must not carry the match, so the textual similarity is heavily discounted.
  const knownDifferentTypes = !sameType && !!typeL && !!typeF && !!SYNONYM_GROUPS[typeL] && !!SYNONYM_GROUPS[typeF];
  const score = knownDifferentTypes ? 0.2 * textSim : Math.min(1, 0.6 * (sameType ? 1 : 0) + 0.4 * textSim + (sameType ? 0 : 0.2 * charSim));
  return { score, sameType, typeL, typeF, knownDifferentTypes };
}

export function scoreMatch(lost: MatchInput, found: MatchInput, opts: EngineOptions): MatchResult {
  const w = opts.weights;
  const signals: Signal[] = [];
  const reasons: string[] = [];
  const differences: string[] = [];
  const add = (signal: SignalKey, label: string, score: number | null, detail: string) => signals.push({ signal, label, weight: w[signal], score, detail });

  // Category
  if (lost.categoryId === found.categoryId) {
    add("category", "Category", 1, `Both are ${lost.categoryName}`);
    reasons.push(`Same category (${lost.categoryName})`);
  } else {
    add("category", "Category", 0, `${lost.categoryName} vs ${found.categoryName}`);
    differences.push(`Different category: ${lost.categoryName} vs ${found.categoryName}`);
  }

  // Item name
  const n = nameSignal(lost, found);
  add("name", "Item name", n.score, `"${lost.name}" vs "${found.name}"`);
  if (n.score >= 0.75) reasons.push("Very similar item names");
  else if (n.sameType) reasons.push(`Same type of item (${n.typeL})`);
  else if (n.knownDifferentTypes) differences.push(`Different types of item: ${n.typeL} vs ${n.typeF}`);
  else if (n.score >= 0.4) reasons.push("Partially similar item names");
  else differences.push(`Different item names: "${lost.name}" vs "${found.name}"`);

  // Description (plus found "additional information")
  const descSim = dice(new Set(tokenize(lost.description)), new Set(tokenize(`${found.description} ${found.additionalInfo ?? ""}`)));
  const descScore = Math.min(1, descSim * 1.6);
  add("description", "Description", descScore, `${pct(descSim)} word overlap`);
  if (descScore >= 0.5) reasons.push("Descriptions share key details");

  // Brand
  const bl = norm(lost.brand);
  const bf = norm(found.brand);
  if (bl && bf) {
    const same = bl === bf || (bl.length > 2 && bf.includes(bl)) || (bf.length > 2 && bl.includes(bf));
    add("brand", "Brand", same ? 1 : 0, `${lost.brand} vs ${found.brand}`);
    if (same) reasons.push(`Same brand (${found.brand})`);
    else differences.push(`Different brands: ${lost.brand} vs ${found.brand}`);
  } else {
    add("brand", "Brand", null, "Brand not provided on both reports");
  }

  // Color (explicit color field first, otherwise colors mentioned in name)
  const cl = colorsOf(lost.color) .size ? colorsOf(lost.color) : colorsOf(lost.name);
  const cf = colorsOf(found.color).size ? colorsOf(found.color) : colorsOf(found.name);
  if (cl.size && cf.size) {
    const exact = [...cl].some((c) => cf.has(c));
    const famL = new Set([...cl].map((c) => COLOR_FAMILY.get(c)));
    const famF = new Set([...cf].map((c) => COLOR_FAMILY.get(c)));
    const family = [...famL].some((f) => famF.has(f));
    const s = exact ? 1 : family ? 0.7 : 0;
    add("color", "Color", s, `${[...cl].join("/")} vs ${[...cf].join("/")}`);
    if (exact) reasons.push(`Same color (${[...cl].filter((c) => cf.has(c)).join(", ")})`);
    else if (family) reasons.push("Similar color");
    else differences.push(`Different colors: ${lost.color || [...cl].join("/")} vs ${found.color || [...cf].join("/")}`);
  } else {
    add("color", "Color", null, "Color not provided on both reports");
  }

  // Identifying marks – compared against the other report's marks + description
  const ml = new Set(tokenize(lost.identifyingMarks));
  const mf = new Set(tokenize(found.identifyingMarks));
  if (ml.size && (mf.size || found.description)) {
    const target = new Set([...mf, ...tokenize(found.description), ...tokenize(found.additionalInfo)]);
    const s = overlapCoefficient(ml, target);
    add("identifyingMarks", "Identifying marks", s, `${pct(s)} of described marks found`);
    if (s >= 0.5) reasons.push("Identifying marks correspond");
    else if (mf.size && s < 0.2) differences.push("Identifying marks do not correspond");
  } else {
    add("identifyingMarks", "Identifying marks", null, "Identifying marks not provided on both reports");
  }

  // Location
  if (lost.locationId === found.locationId) {
    add("location", "Location", 1, lost.locationName);
    reasons.push(`Same location (${lost.locationName})`);
  } else if (lost.building && lost.building === found.building) {
    const s = lost.floor && lost.floor === found.floor ? 0.75 : 0.5;
    add("location", "Location", s, `${lost.locationName} vs ${found.locationName}`);
    reasons.push(s > 0.5 ? "Nearby location (same floor)" : `Same building (${lost.building})`);
  } else {
    add("location", "Location", 0, `${lost.locationName} vs ${found.locationName}`);
    differences.push(`Different locations: ${lost.locationName} vs ${found.locationName}`);
  }

  // Date proximity – found date relative to last-seen date
  const delta = Math.round((startOfDay(found.eventDate) - startOfDay(lost.eventDate)) / dayMs);
  let dateScore: number;
  if (delta < -1) {
    dateScore = 0;
    differences.push(`Found ${-delta} days before it was last seen`);
  } else {
    const d = Math.abs(delta);
    dateScore = d <= 1 ? 1 : d <= 3 ? 0.85 : d <= 7 ? 0.65 : d <= 14 ? 0.4 : d <= 30 ? 0.2 : 0.05;
    if (d <= 1) reasons.push(delta === 0 ? "Same day" : "Found within a day of being lost");
    else if (d <= 7) reasons.push(`Found ${d} days after last seen`);
    else if (d > 14) differences.push(`Dates are ${d} days apart`);
  }
  add("date", "Date proximity", dateScore, delta === 0 ? "Same day" : `${delta} day(s) apart`);

  // Optional image similarity (PRD §6.6) – excluded entirely when disabled or unavailable.
  if (opts.imageEnabled) {
    const img = imageSimilarity(lost, found, opts);
    if (img) {
      add("image", "Image similarity", img.score, img.detail);
      if (img.score >= 0.7) reasons.push(img.method === "AI description-to-photo" ? "The photo matches the item description (AI)" : `Photos look similar (${img.method})`);
    }
  }

  // Aggregate. Unknown (missing) signals receive partial credit so that sparse reports are neither
  // rewarded nor excluded; signals that are not available at all (image) are removed from the total.
  let total = 0;
  let max = 0;
  for (const s of signals) {
    max += s.weight;
    total += s.weight * (s.score ?? opts.unknownSignalCredit);
  }
  const score = max > 0 ? Math.round((total / max) * 100) : 0;
  return { score: Math.max(0, Math.min(100, score)), signals, reasons, differences };
}

// Calibrated on CLIP ViT-B-32/openai with real photos (2026-11-17):
//  - photo↔photo: different objects of the same TYPE scored 0.40–0.76 and unrelated items up to 0.71, so only
//    clearly higher cosines (the same physical object photographed twice) earn credit.
//  - text↔photo margin over the best distractor: matching pairs mostly > 0, non-matching median −0.065.
const IMAGE_COS_FLOOR = 0.72, IMAGE_COS_FULL = 0.9;
const TEXT_MARGIN_FLOOR = -0.01, TEXT_MARGIN_FULL = 0.04;
const ramp = (v: number, lo: number, hi: number) => Math.max(0, Math.min(1, (v - lo) / (hi - lo)));

function textToImage(textSide: MatchInput, photoSide: MatchInput, distractors: Record<string, number[]>) {
  const own = objectFamilies(textSide);
  const others = Object.entries(distractors).filter(([family]) => !own.has(family)).map(([, v]) => v);
  if (!textSide.textEmbedding || !photoSide.embeddings?.length || others.length === 0) return null;
  let bestMargin = -Infinity;
  for (const photo of photoSide.embeddings) {
    const sim = cosine(textSide.textEmbedding, photo);
    const rival = Math.max(...others.map((d) => cosine(d, photo)));
    bestMargin = Math.max(bestMargin, sim - rival);
  }
  return bestMargin;
}

function imageSimilarity(lost: MatchInput, found: MatchInput, opts: EngineOptions): { score: number; detail: string; method: string } | null {
  if (lost.embeddings?.length && found.embeddings?.length) {
    let best = -1;
    for (const a of lost.embeddings) for (const b of found.embeddings) best = Math.max(best, cosine(a, b));
    const score = ramp(best, IMAGE_COS_FLOOR, IMAGE_COS_FULL);
    return { score, detail: `AI photo comparison: cosine ${best.toFixed(3)}`, method: "AI photo comparison" };
  }
  // Only one side has a photo: compare the other side's description with that photo (CLIP text-to-image).
  if (opts.textDistractors) {
    const [textSide, photoSide, label] = lost.embeddings?.length ? [found, lost, "found description vs lost photo"] : [lost, found, "lost description vs found photo"];
    const margin = textToImage(textSide, photoSide, opts.textDistractors);
    if (margin !== null) {
      const score = ramp(margin, TEXT_MARGIN_FLOOR, TEXT_MARGIN_FULL);
      return { score, detail: `AI ${label}: margin ${margin >= 0 ? "+" : ""}${margin.toFixed(3)} over other item types`, method: "AI description-to-photo" };
    }
  }
  if (lost.imageHashes?.length && found.imageHashes?.length) {
    let bestDist = 64;
    for (const a of lost.imageHashes) for (const b of found.imageHashes) bestDist = Math.min(bestDist, hammingDistance(a, b));
    const score = bestDist <= 6 ? 1 : bestDist <= 12 ? 0.75 : bestDist <= 20 ? 0.4 : 0;
    return { score, detail: `Perceptual hash distance ${bestDist}/64`, method: "perceptual hash" };
  }
  return null;
}

function startOfDay(d: Date) {
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}
