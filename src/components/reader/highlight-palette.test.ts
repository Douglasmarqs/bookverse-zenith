import { describe, expect, it } from "vitest";
import {
  HIGHLIGHT_COLORS,
  contrastRatio,
  highlightBackground,
  highlightTextContrast,
  parseColor,
  type HighlightTheme,
} from "./highlight-palette";

// Same values as THEME_STYLES in routes/reader.$bookId.tsx.
const PAGES: Record<HighlightTheme, { bg: string; fg: string }> = {
  light: { bg: "#FFFFFF", fg: "#1B1B1B" },
  paper: { bg: "#F7F3EA", fg: "#2A2620" },
  sepia: { bg: "#F5ECD9", fg: "#3B2F22" },
  gray: { bg: "#3A3A3D", fg: "#E8E6E1" },
  dark: { bg: "#111113", fg: "#D9D6CF" },
  amoled: { bg: "#000000", fg: "#E6E3DC" },
};

describe("highlight palette", () => {
  it("computes WCAG contrast", () => {
    expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 0);
    expect(parseColor("rgba(1, 2, 3, 0.5)")).toEqual({ rgb: [1, 2, 3], a: 0.5 });
    expect(parseColor("#fff").rgb).toEqual([255, 255, 255]);
  });

  for (const theme of Object.keys(PAGES) as HighlightTheme[]) {
    for (const color of HIGHLIGHT_COLORS) {
      it(`text over ${color} is readable (AA) on ${theme}`, () => {
        expect(highlightTextContrast(theme, color, PAGES[theme])).toBeGreaterThanOrEqual(4.5);
      });
    }
  }

  it("still shows a visible tint on dark pages", () => {
    // The mark must differ from the page itself, or it disappears.
    for (const color of HIGHLIGHT_COLORS) {
      const a = parseColor(highlightBackground("dark", color)).a;
      expect(a).toBeGreaterThanOrEqual(0.2);
    }
  });
});
