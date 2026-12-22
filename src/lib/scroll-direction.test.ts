import { describe, expect, it } from "vitest";

import {
  initialScrollDirection,
  nextScrollDirection,
  titleProgress,
  type ScrollDirectionState,
} from "./scroll-direction";

const run = (ys: number[], start = initialScrollDirection(), opts = {}): ScrollDirectionState =>
  ys.reduce((s, y) => nextScrollDirection(s, y, opts), start);

describe("nextScrollDirection", () => {
  it("does nothing below the 12 px threshold", () => {
    expect(run([100, 104, 108, 111], initialScrollDirection(100)).hidden).toBe(false);
  });

  it("hides after 12 px down in small steps", () => {
    const s = run([100, 104, 108, 112], initialScrollDirection(100));
    expect(s.hidden).toBe(true);
  });

  it("comes back after 12 px up", () => {
    const down = run([100, 140], initialScrollDirection(100));
    expect(down.hidden).toBe(true);
    expect(run([134, 128], down).hidden).toBe(false);
    expect(run([135, 129], down).hidden).toBe(true);
  });

  it("does not flicker when the finger wobbles", () => {
    // Down 30, then tiny back-and-forth: stays hidden throughout.
    let s = run([100, 130], initialScrollDirection(100));
    for (const y of [126, 131, 125, 130, 124]) {
      s = nextScrollDirection(s, y);
      expect(s.hidden).toBe(true);
    }
  });

  it("restarts the count when the direction changes", () => {
    let s = run([100, 110], initialScrollDirection(100)); // +10
    s = nextScrollDirection(s, 105); // −5: count restarts
    s = nextScrollDirection(s, 115); // +10 from 105 → not yet 12
    expect(s.hidden).toBe(false);
    s = nextScrollDirection(s, 118);
    expect(s.hidden).toBe(true);
  });

  it("always shows at the top, including the rubber band above it", () => {
    const hidden = run([100, 200], initialScrollDirection(100));
    expect(nextScrollDirection(hidden, 0).hidden).toBe(false);
    expect(nextScrollDirection(hidden, -40).hidden).toBe(false);
  });

  it("ignores the rubber band below the end of the page", () => {
    const shown = run([900, 950, 930], initialScrollDirection(900), { maxY: 1000 });
    expect(shown.hidden).toBe(false);
    // Bouncing past the end and back isn't scrolling up.
    const s = run([960, 1000, 1060, 1000], shown, { maxY: 1000 });
    expect(s.hidden).toBe(true);
  });

  it("treats a big jump (restored position) as a reset, not a gesture", () => {
    const s = nextScrollDirection(initialScrollDirection(0), 2400);
    expect(s.hidden).toBe(false);
    expect(s.travel).toBe(0);
  });
});

describe("titleProgress", () => {
  const home = { titleTop: 80, titleHeight: 100, barHeight: 48 };
  it("is 0 at rest and 1 once the title is under the bar", () => {
    expect(titleProgress({ ...home, scrollY: 0 })).toBe(0);
    expect(titleProgress({ ...home, scrollY: 132 })).toBe(1);
    expect(titleProgress({ ...home, scrollY: 400 })).toBe(1);
  });

  it("moves smoothly in between", () => {
    expect(titleProgress({ ...home, scrollY: 82 })).toBeCloseTo(0.5);
  });

  it("spreads a title that starts right under the bar over 40 px", () => {
    const lib = { titleTop: 22, titleHeight: 44, barHeight: 48 };
    expect(titleProgress({ ...lib, scrollY: 0 })).toBe(0);
    expect(titleProgress({ ...lib, scrollY: 20 })).toBeCloseTo(0.5);
    expect(titleProgress({ ...lib, scrollY: 40 })).toBe(1);
  });
});
