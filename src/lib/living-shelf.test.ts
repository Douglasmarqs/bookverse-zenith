import { describe, expect, it } from "vitest";

import { arrangeShelf, dayPhase, justFinished, ribbonReach, spineSize } from "./living-shelf";

const b = (id: string, extra: Partial<{ done: boolean }> = {}) => ({
  id,
  title: `Livro ${id}`,
  ...extra,
});

describe("dayPhase", () => {
  it("follows the greeting boundaries", () => {
    expect(dayPhase(0)).toBe("madrugada");
    expect(dayPhase(4)).toBe("madrugada");
    expect(dayPhase(5)).toBe("manha");
    expect(dayPhase(11)).toBe("manha");
    expect(dayPhase(12)).toBe("tarde");
    expect(dayPhase(17)).toBe("tarde");
    expect(dayPhase(18)).toBe("noite");
    expect(dayPhase(23)).toBe("noite");
  });
  it("wraps odd hours", () => {
    expect(dayPhase(24)).toBe("madrugada");
    expect(dayPhase(-1)).toBe("noite");
  });
});

describe("ribbonReach", () => {
  it("grows with the reading", () => {
    expect(ribbonReach(0)).toBe(0.1);
    expect(ribbonReach(1)).toBe(1);
    expect(ribbonReach(0.34)).toBeCloseTo(0.406, 3);
    expect(ribbonReach(0.5)).toBeGreaterThan(ribbonReach(0.34));
  });
  it("is safe with missing or odd values", () => {
    expect(ribbonReach(undefined)).toBe(0.1);
    expect(ribbonReach(Number.NaN)).toBe(0.1);
    expect(ribbonReach(7)).toBe(1);
    expect(ribbonReach(-2)).toBe(0.1);
  });
});

describe("spineSize", () => {
  it("is stable and within bounds", () => {
    const a = spineSize("Dom Casmurro");
    expect(spineSize("Dom Casmurro")).toEqual(a);
    for (const t of ["A", "Iracema", "Os Sertões", "Memórias Póstumas de Brás Cubas"]) {
      const s = spineSize(t);
      expect(s.width).toBeGreaterThanOrEqual(17);
      expect(s.width).toBeLessThanOrEqual(24);
      expect(s.height).toBeGreaterThanOrEqual(0.7);
      expect(s.height).toBeLessThanOrEqual(0.92);
    }
  });
});

describe("arrangeShelf", () => {
  it("puts the current book third, after two of the person's books", () => {
    const row = arrangeShelf({ current: b("c"), others: [b("1"), b("2"), b("3")], total: 8 });
    expect(row.map((s) => s.kind)).toEqual([
      "book",
      "book",
      "current",
      "book",
      "blank",
      "blank",
      "blank",
      "blank",
    ]);
  });
  it("never repeats the current book among the others", () => {
    const row = arrangeShelf({ current: b("c"), others: [b("c"), b("1")], total: 4 });
    expect(
      row.filter((s) => s.kind === "current" || (s.kind === "book" && s.book.id === "c")),
    ).toHaveLength(1);
  });
  it("uses plain spines instead of inventing books", () => {
    const row = arrangeShelf({ current: b("c"), others: [], total: 5 });
    expect(row.map((s) => s.kind)).toEqual(["blank", "blank", "current", "blank", "blank"]);
  });
  it("shows a gap and three suggestions when nothing is being read", () => {
    const row = arrangeShelf({
      others: [b("1")],
      picks: [b("p1"), b("p2"), b("p3"), b("p4")],
      total: 6,
    });
    expect(row.map((s) => s.kind)).toEqual(["blank", "book", "gap", "pick", "pick", "pick"]);
  });
  it("keeps every suggestion even when the row is short", () => {
    const row = arrangeShelf({ others: [], picks: [b("p1"), b("p2"), b("p3")], total: 3 });
    expect(row.filter((s) => s.kind === "pick")).toHaveLength(3);
  });
});

describe("justFinished", () => {
  const books = [b("a", { done: true }), b("b")];
  it("finds the book read last time and finished since", () => {
    expect(justFinished("a", books, null)).toBe("a");
  });
  it("ignores books still in progress or still current", () => {
    expect(justFinished("b", books, null)).toBeNull();
    expect(justFinished("a", books, "a")).toBeNull();
    expect(justFinished(null, books, null)).toBeNull();
    expect(justFinished("zzz", books, null)).toBeNull();
  });
});
