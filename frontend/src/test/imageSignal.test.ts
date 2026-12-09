import { describe, expect, it } from "vitest";
import { describeImageSignal, similarityLevel } from "../utils/imageSignal";

describe("image similarity presentation", () => {
  it("maps the calibrated score to High / Medium / Low bands", () => {
    expect(similarityLevel(0.9)).toBe("High");
    expect(similarityLevel(0.75)).toBe("High");
    expect(similarityLevel(0.58)).toBe("Medium");
    expect(similarityLevel(0.4)).toBe("Medium");
    expect(similarityLevel(0.39)).toBe("Low");
  });

  it("describes AI photo comparison in plain language without the raw cosine", () => {
    const d = describeImageSignal(0.58, "AI photo comparison: cosine 0.824");
    expect(d).toMatchObject({ level: "Medium", tone: "amber", isAi: true });
    expect(d.sentence).toMatch(/fairly similar/);
    expect(d.sentence).not.toMatch(/0\.824|cosine/);
    expect(d.caveat).toMatch(/Compare the details/);
  });

  it("handles description-to-photo, legacy and perceptual-hash details", () => {
    expect(describeImageSignal(0.9, "AI lost description vs found photo: margin +0.050 over other item types").sentence).toMatch(/lost item's description matches the found photo well/);
    expect(describeImageSignal(0.5, "AI found description vs lost photo: margin +0.010").sentence).toMatch(/found item's description partly matches/);
    expect(describeImageSignal(1, "Embedding cosine 0.950").isAi).toBe(true);
    const hash = describeImageSignal(0.1, "Perceptual hash distance 30/64");
    expect(hash).toMatchObject({ level: "Low", isAi: false, caveat: null });
  });
});
