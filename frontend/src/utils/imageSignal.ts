/**
 * Turns the matching engine's "Image similarity" signal into plain language for the UI.
 *
 * The signal's score (0–1) is already the calibrated percentage (e.g. CLIP cosine 0.72 → 0%, 0.90 → 100%);
 * the raw cosine in `detail` is a technical value that users shouldn't need to interpret. The level is a
 * similarity band – deliberately NOT a probability that the item belongs to someone.
 */
export type SimilarityLevel = "High" | "Medium" | "Low";
export type ImageMethod = "photo" | "lostTextToPhoto" | "foundTextToPhoto" | "hash";

export const HIGH_FROM = 0.75;
export const MEDIUM_FROM = 0.4;

export function similarityLevel(score: number): SimilarityLevel {
  return score >= HIGH_FROM ? "High" : score >= MEDIUM_FROM ? "Medium" : "Low";
}

export function imageMethod(detail: string): ImageMethod {
  if (/lost description vs found photo/i.test(detail)) return "lostTextToPhoto";
  if (/found description vs lost photo/i.test(detail)) return "foundTextToPhoto";
  if (/perceptual hash/i.test(detail)) return "hash";
  return "photo"; // "AI photo comparison" (and older "Embedding cosine" records)
}

const SENTENCES: Record<ImageMethod, Record<SimilarityLevel, string>> = {
  photo: {
    High: "The two photos look very similar – possibly the same item.",
    Medium: "The two photos look fairly similar – likely the same kind of item.",
    Low: "The two photos don't look much alike.",
  },
  lostTextToPhoto: {
    High: "The lost item's description matches the found photo well.",
    Medium: "The lost item's description partly matches the found photo.",
    Low: "The lost item's description doesn't match the found photo well.",
  },
  foundTextToPhoto: {
    High: "The found item's description matches the lost item's photo well.",
    Medium: "The found item's description partly matches the lost item's photo.",
    Low: "The found item's description doesn't match the lost item's photo well.",
  },
  hash: {
    High: "The photos are near-identical.",
    Medium: "The photos are somewhat alike.",
    Low: "The photos look different.",
  },
};

export function describeImageSignal(score: number, detail: string) {
  const level = similarityLevel(score);
  const method = imageMethod(detail);
  return {
    level,
    tone: level === "High" ? ("green" as const) : level === "Medium" ? ("amber" as const) : ("grey" as const),
    isAi: method !== "hash",
    sentence: SENTENCES[method][level],
    caveat: level === "Low" ? null : "Compare the details before claiming.",
  };
}
