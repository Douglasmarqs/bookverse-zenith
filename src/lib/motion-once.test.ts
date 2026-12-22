import { describe, expect, it } from "vitest";

import {
  countUpAt,
  createOnceMemory,
  easeOutQuart,
  staggerDelay,
  staggerTotalMs,
  type KeyValueStore,
} from "./motion-once";

function memoryStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  };
}

describe("countUpAt", () => {
  it("starts at the origin and ends exactly on the target", () => {
    expect(countUpAt(0, 42, 0, 900)).toBe(0);
    expect(countUpAt(0, 42, 900, 900)).toBe(42);
    expect(countUpAt(0, 42, 5000, 900)).toBe(42);
  });

  it("moves fast first and slows down near the end (ease-out)", () => {
    const quarter = countUpAt(0, 100, 225, 1000);
    const half = countUpAt(0, 100, 500, 1000);
    expect(quarter).toBeGreaterThan(25);
    expect(half).toBeGreaterThan(80);
    expect(half).toBeLessThan(100);
  });

  it("is monotonic and never overshoots", () => {
    let prev = -1;
    for (let t = 0; t <= 900; t += 16) {
      const v = countUpAt(0, 7, t, 900);
      expect(v).toBeGreaterThanOrEqual(prev);
      expect(v).toBeLessThanOrEqual(7);
      expect(Number.isInteger(v)).toBe(true);
      prev = v;
    }
  });

  it("counts down too, and keeps decimals for ratios", () => {
    expect(countUpAt(10, 2, 450, 900)).toBeGreaterThanOrEqual(2);
    expect(countUpAt(10, 2, 450, 900)).toBeLessThan(10);
    const r = countUpAt(0, 0.37, 300, 900, 3);
    expect(r).toBeGreaterThan(0);
    expect(r).toBeLessThan(0.37);
  });

  it("jumps straight to the value without a duration (reduced motion)", () => {
    expect(countUpAt(0, 12, 0, 0)).toBe(12);
    expect(countUpAt(Number.NaN, 5, 10, 900)).toBe(5);
    expect(countUpAt(0, Number.NaN, 10, 900)).toBe(0);
  });
});

describe("easeOutQuart", () => {
  it("clamps outside 0..1", () => {
    expect(easeOutQuart(-1)).toBe(0);
    expect(easeOutQuart(2)).toBe(1);
  });
});

describe("staggerDelay", () => {
  it("steps 40 ms per item for the first eight", () => {
    expect(staggerDelay(0)).toBe(0);
    expect(staggerDelay(1)).toBe(40);
    expect(staggerDelay(7)).toBe(280);
  });

  it("leaves the rest of the list still", () => {
    expect(staggerDelay(8)).toBeNull();
    expect(staggerDelay(40)).toBeNull();
    expect(staggerDelay(-1)).toBeNull();
    expect(staggerDelay(1.5)).toBeNull();
  });

  it("knows when the whole cascade is over", () => {
    expect(staggerTotalMs(420)).toBe(420 + 7 * 40);
  });
});

describe("createOnceMemory (only the first visit of the session)", () => {
  it("says first until marked, then never again", () => {
    const m = createOnceMemory(memoryStore());
    expect(m.isFirst("inicio")).toBe(true);
    expect(m.isFirst("inicio")).toBe(true); // re-renders don't consume it
    m.mark("inicio");
    expect(m.isFirst("inicio")).toBe(false);
    m.mark("inicio");
    expect(m.isFirst("inicio")).toBe(false);
  });

  it("keeps screens apart", () => {
    const m = createOnceMemory(memoryStore());
    m.mark("inicio");
    expect(m.isFirst("diario")).toBe(true);
  });

  it("survives a reload within the session through the store", () => {
    const store = memoryStore();
    createOnceMemory(store).mark("metas");
    expect(createOnceMemory(store).isFirst("metas")).toBe(false);
  });

  it("still works when storage is missing or throws", () => {
    const none = createOnceMemory(null);
    none.mark("voce");
    expect(none.isFirst("voce")).toBe(false);
    const broken = createOnceMemory({
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    });
    expect(broken.isFirst("voce")).toBe(true);
    broken.mark("voce");
    expect(broken.isFirst("voce")).toBe(false);
  });
});
