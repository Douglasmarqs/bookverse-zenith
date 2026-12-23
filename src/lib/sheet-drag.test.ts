import { describe, expect, it } from "vitest";
import { closeDistance, decideSheetRelease, releaseVelocity, rubberBand } from "./sheet-drag";

describe("decideSheetRelease", () => {
  it("springs back after a short, slow pull", () => {
    expect(decideSheetRelease({ offset: 40, velocity: 0.1, height: 500 })).toBe("open");
  });
  it("closes after a long, slow pull", () => {
    expect(decideSheetRelease({ offset: 160, velocity: 0, height: 500 })).toBe("close");
  });
  it("closes on a quick flick, even a short one", () => {
    expect(decideSheetRelease({ offset: 30, velocity: 0.9, height: 600 })).toBe("close");
  });
  it("ignores a flick that barely moved (a tap)", () => {
    expect(decideSheetRelease({ offset: 3, velocity: 1.2, height: 600 })).toBe("open");
  });
  it("stays open when flicked back up", () => {
    expect(decideSheetRelease({ offset: 200, velocity: -0.6, height: 600 })).toBe("open");
  });
  it("uses a distance that scales with the sheet, within limits", () => {
    expect(closeDistance(200)).toBe(72);
    expect(closeDistance(400)).toBe(100);
    expect(closeDistance(1000)).toBe(140);
  });
});

describe("rubberBand", () => {
  it("follows the finger down and resists up", () => {
    expect(rubberBand(50)).toBe(50);
    expect(rubberBand(-100)).toBeCloseTo(-22);
  });
});

describe("releaseVelocity", () => {
  it("averages the recent samples", () => {
    const s = [
      { y: 0, t: 0 },
      { y: 10, t: 16 },
      { y: 30, t: 32 },
      { y: 50, t: 48 },
    ];
    expect(releaseVelocity(s, 50)).toBeCloseTo(50 / 48);
  });
  it("is zero when the finger stopped before lifting", () => {
    expect(
      releaseVelocity(
        [
          { y: 0, t: 0 },
          { y: 80, t: 40 },
        ],
        400,
      ),
    ).toBe(0);
  });
  it("is zero with a single sample", () => {
    expect(releaseVelocity([{ y: 0, t: 0 }], 0)).toBe(0);
  });
});
