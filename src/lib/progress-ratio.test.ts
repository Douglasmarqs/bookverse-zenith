import { describe, expect, it } from "vitest";

import { progressRatio } from "./progress-ratio";

describe("progressRatio", () => {
  it("prefers the saved overall ratio", () => {
    expect(progressRatio({ overallRatio: 0.42, chapterIndex: 9, chapterCount: 10 })).toBe(0.42);
  });

  it("falls back to chapter + scroll position", () => {
    expect(progressRatio({ chapterIndex: 2, scrollRatio: 0.5, chapterCount: 10 })).toBe(0.25);
  });

  it("stays between 0 and 1 and survives missing data", () => {
    expect(progressRatio(undefined)).toBe(0);
    expect(progressRatio({ overallRatio: 1.4 })).toBe(1);
    expect(progressRatio({ overallRatio: Number.NaN })).toBe(0);
    expect(progressRatio({ chapterIndex: 3 })).toBe(1);
  });
});
