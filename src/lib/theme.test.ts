import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

import {
  THEME_BOOT_SCRIPT,
  THEME_COLOR,
  allThemes,
  circleRadius,
  normaliseTheme,
  originFromEvent,
  resolveTheme,
} from "./theme";

describe("circleRadius", () => {
  it("reaches the farthest corner from the tap", () => {
    // Top-left corner: the circle must reach the bottom-right one.
    expect(circleRadius(0, 0, 300, 400)).toBe(500);
    // Bottom-right corner: back to the top-left.
    expect(circleRadius(300, 400, 300, 400)).toBe(500);
    // Centre: half the diagonal.
    expect(circleRadius(150, 200, 300, 400)).toBe(250);
  });

  it("covers the screen from a button near one edge", () => {
    // A theme button on the right of a 390×844 phone screen.
    const r = circleRadius(340, 600, 390, 844);
    expect(r).toBe(Math.ceil(Math.hypot(340, 600)));
    for (const [cx, cy] of [
      [0, 0],
      [390, 0],
      [0, 844],
      [390, 844],
    ])
      expect(Math.hypot(cx! - 340, cy! - 600)).toBeLessThanOrEqual(r);
  });

  it("clamps points outside the viewport", () => {
    expect(circleRadius(-50, -50, 300, 400)).toBe(circleRadius(0, 0, 300, 400));
    expect(circleRadius(999, 999, 300, 400)).toBe(circleRadius(300, 400, 300, 400));
  });

  it("rounds up, so the last pixel row is never left uncovered", () => {
    expect(circleRadius(0, 0, 1, 1)).toBe(2);
  });
});

describe("originFromEvent", () => {
  const target = {
    getBoundingClientRect: () => ({ left: 100, top: 200, width: 80, height: 40 }),
  };

  it("uses the pointer position for a click or tap", () => {
    expect(originFromEvent({ clientX: 12, clientY: 34, detail: 1, currentTarget: target })).toEqual(
      { x: 12, y: 34 },
    );
  });

  it("uses the button's centre for keyboard activation", () => {
    expect(originFromEvent({ clientX: 0, clientY: 0, detail: 0, currentTarget: target })).toEqual({
      x: 140,
      y: 220,
    });
  });
});

describe("normaliseTheme", () => {
  it("keeps the current values, sépia included", () => {
    for (const t of allThemes()) expect(normaliseTheme(t)).toBe(t);
    expect(allThemes()).toEqual(["auto", "claro", "sepia", "escuro"]);
  });

  it("migrates the old ambiences", () => {
    expect(normaliseTheme("dark")).toBe("escuro");
    expect(normaliseTheme("meia-noite")).toBe("escuro");
    expect(normaliseTheme("light")).toBe("claro");
    expect(normaliseTheme("papel")).toBe("sepia");
    expect(normaliseTheme("paper")).toBe("sepia");
    expect(normaliseTheme("sépia")).toBe("sepia");
  });

  it("falls back to automático for empty or unknown values", () => {
    expect(normaliseTheme(null)).toBe("auto");
    expect(normaliseTheme("")).toBe("auto");
    expect(normaliseTheme("roxo")).toBe("auto");
  });
});

describe("resolveTheme", () => {
  it("follows the device only in automático", () => {
    expect(resolveTheme("auto", true)).toBe("escuro");
    expect(resolveTheme("auto", false)).toBe("claro");
    expect(resolveTheme("sepia", true)).toBe("sepia");
    expect(resolveTheme("claro", true)).toBe("claro");
  });

  it("has a browser bar colour for every theme", () => {
    expect(Object.keys(THEME_COLOR).sort()).toEqual(["claro", "escuro", "sepia"]);
  });
});

describe("THEME_BOOT_SCRIPT", () => {
  function boot(stored: string | null, dark = false) {
    const attrs: Record<string, string> = {};
    const meta = { content: "", setAttribute: (_: string, v: string) => (meta.content = v) };
    let ready: (() => void) | undefined;
    const document = {
      documentElement: {
        setAttribute: (k: string, v: string) => (attrs[k] = v),
        getAttribute: (k: string) => attrs[k] ?? null,
      },
      querySelector: () => meta,
      addEventListener: (_: string, cb: () => void) => (ready = cb),
    };
    const window = { matchMedia: () => ({ matches: dark }) };
    const localStorage = { getItem: () => stored };
    runInNewContext(THEME_BOOT_SCRIPT, { document, window, localStorage });
    ready?.();
    return { theme: attrs["data-theme"], pref: attrs["data-theme-pref"], color: meta.content };
  }

  it("applies sépia before the first paint, with its bar colour", () => {
    expect(boot("sepia")).toEqual({ theme: "sepia", pref: "sepia", color: THEME_COLOR.sepia });
  });

  it("resolves automático from the device", () => {
    expect(boot(null, true)).toMatchObject({ theme: "escuro", pref: "auto" });
    expect(boot("auto", false)).toMatchObject({ theme: "claro", color: THEME_COLOR.claro });
  });

  it("migrates and sanitises like normaliseTheme", () => {
    expect(boot("papel")).toMatchObject({ theme: "sepia", pref: "sepia" });
    expect(boot("noturna")).toMatchObject({ theme: "escuro" });
    expect(boot("xyz", false)).toMatchObject({ theme: "claro", pref: "auto" });
  });
});
