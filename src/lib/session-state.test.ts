import { describe, expect, it } from "vitest";

import { oneOf, readSessionValue } from "./session-state";

describe("readSessionValue", () => {
  const isTab = oneOf(["lendo", "quero-ler"] as const);
  it("returns a saved valid value", () => {
    expect(readSessionValue('"quero-ler"', isTab)).toEqual({ value: "quero-ler" });
  });
  it("ignores missing, broken or stale values", () => {
    expect(readSessionValue(null, isTab)).toBeNull();
    expect(readSessionValue("{oops", isTab)).toBeNull();
    expect(readSessionValue('"aba-que-nao-existe-mais"', isTab)).toBeNull();
  });
  it("keeps null when the type allows it", () => {
    const isList = oneOf(["favoritos"] as const, true);
    expect(readSessionValue("null", isList)).toEqual({ value: null });
    expect(readSessionValue("null", isTab)).toBeNull();
  });
});
