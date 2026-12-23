import { describe, expect, it } from "vitest";
import { keyboardInset, revealDelta } from "./keyboard-inset";

describe("keyboardInset", () => {
  it("is the part of the page hidden under the keyboard", () => {
    // iPhone 13: 844 tall page, keyboard + accessory bar ≈ 336 px.
    expect(keyboardInset(844, 508, 0)).toBe(336);
  });
  it("accounts for the visual viewport being scrolled", () => {
    expect(keyboardInset(844, 508, 120)).toBe(216);
  });
  it("ignores small changes (browser bars), and desktop", () => {
    expect(keyboardInset(844, 800, 0)).toBe(0);
    expect(keyboardInset(900, 900, 0)).toBe(0);
  });
});

describe("revealDelta", () => {
  const view = { top: 0, bottom: 508 };
  it("does nothing when the field is visible", () => {
    expect(revealDelta({ top: 100, bottom: 200 }, view)).toBe(0);
  });
  it("moves a field hidden by the keyboard up, with a margin", () => {
    expect(revealDelta({ top: 600, bottom: 700 }, view)).toBe(700 - 492);
  });
  it("leaves room for our own bottom bar", () => {
    // Same field, a 72 px toolbar above the keyboard.
    expect(revealDelta({ top: 380, bottom: 460 }, { top: 0, bottom: 508 - 72 })).toBe(40);
  });
  it("brings a field above the top back down", () => {
    expect(revealDelta({ top: -50, bottom: 30 }, view)).toBe(-66);
  });
  it("keeps the top of a field taller than the visible band", () => {
    expect(revealDelta({ top: 300, bottom: 1000 }, view)).toBe(284);
  });
});
