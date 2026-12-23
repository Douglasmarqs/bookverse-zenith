/**
 * Highlight ("marca-texto") colours per reader theme.
 *
 * The page text keeps the theme's own colour, so the tint behind it must
 * leave enough contrast (WCAG AA, 4.5:1) on every theme. Light pages take
 * a strong, cheerful tint; dark pages a deeper one, because a bright
 * yellow under light text is what made highlights unreadable at night.
 */
import type { HighlightColor } from "@/lib/annotations";

export type HighlightTheme = "light" | "paper" | "sepia" | "gray" | "dark" | "amoled";

export const HIGHLIGHT_COLORS: HighlightColor[] = ["gold", "green", "blue", "pink", "lilac"];

/** Names read by screen readers and shown in tooltips. */
export const HIGHLIGHT_NAME: Record<HighlightColor, string> = {
  gold: "amarelo",
  green: "verde",
  blue: "azul",
  pink: "rosa",
  lilac: "lilás",
};

/** Swatches (menu dots, the underline of a mark, the list stripe). */
export const HIGHLIGHT_ACCENT: Record<HighlightColor, string> = {
  gold: "#FFE066",
  green: "#A7F3C5",
  blue: "#A9CBFF",
  pink: "#FFB4C8",
  lilac: "#D6C6FF",
};

const TINT: Record<HighlightColor, [number, number, number]> = {
  gold: [255, 214, 70],
  green: [110, 215, 150],
  blue: [120, 168, 255],
  pink: [255, 140, 172],
  lilac: [180, 155, 255],
};

/** Opacity of the tint on light pages and on dark pages. */
const LIGHT_ALPHA: Record<HighlightColor, number> = {
  gold: 0.6,
  green: 0.42,
  blue: 0.4,
  pink: 0.4,
  lilac: 0.42,
};
const DARK_ALPHA: Record<HighlightColor, number> = {
  gold: 0.26,
  green: 0.26,
  blue: 0.3,
  pink: 0.28,
  lilac: 0.3,
};

const DARK_THEMES = new Set<HighlightTheme>(["gray", "dark", "amoled"]);

export function isDarkReaderTheme(theme: HighlightTheme): boolean {
  return DARK_THEMES.has(theme);
}

/** Background of a highlighted passage on the given theme. */
export function highlightBackground(theme: HighlightTheme, color: HighlightColor): string {
  const [r, g, b] = TINT[color];
  const a = (isDarkReaderTheme(theme) ? DARK_ALPHA : LIGHT_ALPHA)[color];
  return `rgba(${r},${g},${b},${a})`;
}

/** Underline under a mark: the bright swatch, a bit softer on dark pages. */
export function highlightUnderline(theme: HighlightTheme, color: HighlightColor): string {
  if (!isDarkReaderTheme(theme)) return HIGHLIGHT_ACCENT[color];
  const [r, g, b] = TINT[color];
  return `rgba(${r},${g},${b},0.75)`;
}

// ---- contrast helpers (also used by the tests) ----

type RGB = [number, number, number];

export function parseColor(c: string): { rgb: RGB; a: number } {
  const s = c.trim();
  if (s.startsWith("#")) {
    const h = s.slice(1);
    const full = h.length === 3 ? [...h].map((x) => x + x).join("") : h;
    return {
      rgb: [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as RGB,
      a: 1,
    };
  }
  const m = s.match(/rgba?\(([^)]+)\)/);
  if (!m) throw new Error(`cor inválida: ${c}`);
  const parts = m[1].split(",").map((x) => Number(x.trim()));
  return { rgb: [parts[0], parts[1], parts[2]], a: parts[3] ?? 1 };
}

/** The colour seen when `top` (possibly translucent) sits over `base`. */
export function blend(top: string, base: string): RGB {
  const t = parseColor(top);
  const b = parseColor(base).rgb;
  return t.rgb.map((v, i) => v * t.a + b[i] * (1 - t.a)) as RGB;
}

function luminance([r, g, b]: RGB): number {
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastRatio(a: RGB, b: RGB): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Contrast of the page text over a highlight on that page. */
export function highlightTextContrast(
  theme: HighlightTheme,
  color: HighlightColor,
  page: { bg: string; fg: string },
): number {
  const under = blend(highlightBackground(theme, color), page.bg);
  return contrastRatio(parseColor(page.fg).rgb, under);
}
