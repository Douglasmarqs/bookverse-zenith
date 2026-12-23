import { describe, expect, it } from "vitest";
import { scrollProgress } from "./scroll-progress";

describe("scrollProgress", () => {
  it("goes from 0 at the top to 1 at the end", () => {
    expect(scrollProgress(0, 3000, 800)).toBe(0);
    expect(scrollProgress(1100, 3000, 800)).toBe(0.5);
    expect(scrollProgress(2200, 3000, 800)).toBe(1);
  });
  it("clamps rubber-band overscroll", () => {
    expect(scrollProgress(-40, 3000, 800)).toBe(0);
    expect(scrollProgress(2300, 3000, 800)).toBe(1);
  });
  it("hides on short pages", () => {
    expect(scrollProgress(0, 1000, 800)).toBeNull();
  });
});
