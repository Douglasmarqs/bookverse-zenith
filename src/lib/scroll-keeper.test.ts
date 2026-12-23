import { describe, expect, it } from "vitest";

import { restoreStep } from "./scroll-keeper";

describe("restoreStep", () => {
  it("is done when already at the remembered offset", () => {
    expect(restoreStep(800, 801, 2000)).toEqual({ scrollTo: null, done: true });
  });

  it("jumps once the page is tall enough", () => {
    expect(restoreStep(800, 0, 2000)).toEqual({ scrollTo: 800, done: true });
  });

  it("waits while the list is still loading (no crawl)", () => {
    expect(restoreStep(800, 120, 300)).toEqual({ scrollTo: null, done: false });
  });

  it("settles for the closest offset when time is up", () => {
    expect(restoreStep(800, 120, 300, true)).toEqual({ scrollTo: 300, done: true });
    expect(restoreStep(800, 300, 300, true)).toEqual({ scrollTo: null, done: true });
  });
});
