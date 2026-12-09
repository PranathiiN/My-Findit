import { describe, expect, it } from "vitest";
import { scoreMatch, tokenize, type MatchInput } from "../src/services/matching/engine.js";
import { DEFAULT_SETTINGS } from "../src/services/config.service.js";

const opts = { weights: DEFAULT_SETTINGS.matching.weights, unknownSignalCredit: 0.4, imageEnabled: false };
const base = (o: Partial<MatchInput> = {}): MatchInput => ({
  id: "x", name: "Wireless Headphones", description: "Black over-ear headphones in a grey case", brand: "Sony", color: "Black",
  identifyingMarks: "scratch on right ear cup", categoryId: "elec", categoryName: "Electronics", locationId: "room2", locationName: "Meeting Room 2",
  building: "Main", floor: "1", eventDate: new Date("2026-11-10"), ...o,
});

describe("matching engine", () => {
  it("scores an exact category / similar item very high with explanations", () => {
    const r = scoreMatch(base(), base({ id: "y", name: "Black headphones", description: "Headphones found in grey case", identifyingMarks: "scratch on ear cup" }), opts);
    expect(r.score).toBeGreaterThanOrEqual(80);
    expect(r.reasons).toContain("Same category (Electronics)");
    expect(r.reasons.some((x) => x.startsWith("Same brand"))).toBe(true);
    expect(r.differences).toHaveLength(0);
  });

  it("treats synonyms as the same object type (headset ≈ headphones)", () => {
    expect(tokenize("Headset")).toEqual(tokenize("headphones"));
    const r = scoreMatch(base(), base({ id: "y", name: "Headset", brand: null }), opts);
    expect(r.signals.find((s) => s.signal === "name")!.score).toBeGreaterThan(0.6);
  });

  it("penalises different colors and reports the difference", () => {
    const same = scoreMatch(base(), base({ id: "y" }), opts).score;
    const diff = scoreMatch(base(), base({ id: "y", color: "White" }), opts);
    expect(diff.score).toBeLessThan(same);
    expect(diff.differences.some((d) => d.startsWith("Different colors"))).toBe(true);
  });

  it("gives partial credit for color in the same family (navy vs blue)", () => {
    const r = scoreMatch(base({ color: "Navy" }), base({ id: "y", color: "Blue" }), opts);
    expect(r.signals.find((s) => s.signal === "color")!.score).toBe(0.7);
  });

  it("penalises different locations, with partial credit for the same building", () => {
    const same = scoreMatch(base(), base({ id: "y" }), opts).score;
    const nearby = scoreMatch(base(), base({ id: "y", locationId: "room1", locationName: "Meeting Room 1" }), opts);
    const far = scoreMatch(base(), base({ id: "y", locationId: "park", locationName: "Parking", building: "Annex", floor: "B1" }), opts);
    expect(same).toBeGreaterThan(nearby.score);
    expect(nearby.score).toBeGreaterThan(far.score);
    expect(far.differences.some((d) => d.startsWith("Different locations"))).toBe(true);
  });

  it("rewards date proximity and flags items found before they were lost", () => {
    const sameDay = scoreMatch(base(), base({ id: "y" }), opts);
    const weekLater = scoreMatch(base(), base({ id: "y", eventDate: new Date("2026-11-17") }), opts);
    const monthLater = scoreMatch(base(), base({ id: "y", eventDate: new Date("2026-12-12") }), opts);
    const before = scoreMatch(base(), base({ id: "y", eventDate: new Date("2026-11-01") }), opts);
    const d = (r: typeof sameDay) => r.signals.find((s) => s.signal === "date")!.score!;
    expect(d(sameDay)).toBe(1);
    expect(d(sameDay)).toBeGreaterThan(d(weekLater));
    expect(d(weekLater)).toBeGreaterThan(d(monthLater));
    expect(d(before)).toBe(0);
    expect(before.differences.some((x) => x.includes("before it was last seen"))).toBe(true);
  });

  it("keeps unrelated items below the default threshold (no match)", () => {
    const r = scoreMatch(base(), base({ id: "y", name: "Umbrella", description: "Large green golf umbrella", brand: null, color: "Green", identifyingMarks: null, categoryId: "acc", categoryName: "Accessories", locationId: "park", locationName: "Parking", building: "Annex", eventDate: new Date("2026-10-20") }), opts);
    expect(r.score).toBeLessThan(DEFAULT_SETTINGS.matching.threshold);
  });

  it("different objects in the same category don't pass on category alone", () => {
    const r = scoreMatch(base({ name: "Laptop bag", brand: null, color: null, identifyingMarks: null, description: "Black laptop bag" }), base({ id: "y", name: "Laptop charger", brand: null, color: null, identifyingMarks: null, description: "65W charger with cable" }), opts);
    expect(r.score).toBeLessThan(DEFAULT_SETTINGS.matching.threshold);
  });

  it("excludes the image signal entirely when AI is disabled (fallback)", () => {
    const withHashes = { imageHashes: ["ffffffffffffffff"] };
    const r = scoreMatch(base(withHashes), base({ id: "y", ...withHashes }), opts);
    expect(r.signals.find((s) => s.signal === "image")).toBeUndefined();
    const enabled = scoreMatch(base(withHashes), base({ id: "y", ...withHashes }), { ...opts, imageEnabled: true });
    expect(enabled.signals.find((s) => s.signal === "image")!.score).toBe(1);
  });

  it("CLIP description-to-photo: scores a photo-less lost report against the found photo, relative to other item types", () => {
    const photo = [1, 0, 0];
    // "headphones" is the lost item's own family, so it must not count as a rival even though it matches the photo best.
    const textDistractors = { headphones: [1, 0, 0], bottle: [0.6, 0.8, 0], keys: [0, 0, 1] };
    const ai = { ...opts, imageEnabled: true, textDistractors };
    const found = base({ id: "y", embeddings: [photo] });

    const match = scoreMatch(base({ textEmbedding: [0.9, 0.436, 0] }), found, ai);
    const img = match.signals.find((s) => s.signal === "image")!;
    expect(img.score).toBe(1);
    expect(img.detail).toMatch(/lost description vs found photo/);
    expect(match.reasons).toContain("The photo matches the item description (AI)");

    const mismatch = scoreMatch(base({ textEmbedding: [0, 0, 1] }), found, ai);
    expect(mismatch.signals.find((s) => s.signal === "image")!.score).toBe(0);
    expect(mismatch.score).toBeLessThan(match.score);

    // Without distractor embeddings (e.g. the AI service lacks /embed-text) the signal is simply absent.
    const noText = scoreMatch(base({ textEmbedding: [0.9, 0.436, 0] }), found, { ...opts, imageEnabled: true });
    expect(noText.signals.find((s) => s.signal === "image")).toBeUndefined();
  });

  it("photo-to-photo AI similarity only rewards clearly similar photos", () => {
    const ai = { ...opts, imageEnabled: true };
    const s = (cos: number) => scoreMatch(base({ embeddings: [[1, 0]] }), base({ id: "y", embeddings: [[cos, Math.sqrt(1 - cos * cos)]] }), ai).signals.find((x) => x.signal === "image")!.score!;
    expect(s(0.7)).toBe(0); // typical for two different objects of the same type
    expect(s(0.95)).toBe(1);
    expect(s(0.81)).toBeCloseTo(0.5, 1);
  });

  it("always returns a bounded integer score", () => {
    const r = scoreMatch(base({ name: "", description: "" }), base({ id: "y", name: "", description: "" }), opts);
    expect(Number.isInteger(r.score)).toBe(true);
    expect(r.score).toBeGreaterThanOrEqual(0);
    expect(r.score).toBeLessThanOrEqual(100);
  });
});
