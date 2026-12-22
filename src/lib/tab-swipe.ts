/**
 * Sideways swipe between the four main tabs on phones. Deliberately strict:
 * a swipe must be long and clearly horizontal, and must not start at the
 * screen edges (where iOS's own "back" gesture lives).
 */

export interface SwipeSample {
  /** Where the finger went down. */
  x0: number;
  y0: number;
  /** Where it lifted. */
  x1: number;
  y1: number;
  /** How long the touch lasted, in ms. */
  ms: number;
  /** Viewport width. */
  width: number;
}

export interface SwipeRules {
  /** Touches that start this close to either edge are left to the system. */
  edge: number;
  /** Minimum horizontal travel. */
  minDx: number;
  /** |dx| must exceed ratio × |dy|. */
  ratio: number;
  /** Slow drags are reading/selection, not a swipe. */
  maxMs: number;
}

export const SWIPE_RULES: SwipeRules = { edge: 24, minDx: 70, ratio: 2, maxMs: 700 };

/** "next" = finger moved left (the tab to the right), "prev" = moved right. */
export type SwipeDirection = "next" | "prev";

export function startsAtEdge(x: number, width: number, edge = SWIPE_RULES.edge): boolean {
  return x < edge || x > width - edge;
}

export function classifySwipe(
  s: SwipeSample,
  rules: SwipeRules = SWIPE_RULES,
): SwipeDirection | null {
  if (startsAtEdge(s.x0, s.width, rules.edge)) return null;
  if (s.ms > rules.maxMs) return null;
  const dx = s.x1 - s.x0;
  const dy = s.y1 - s.y0;
  if (Math.abs(dx) < rules.minDx) return null;
  if (Math.abs(dx) <= rules.ratio * Math.abs(dy)) return null;
  return dx < 0 ? "next" : "prev";
}

/** The neighbouring tab, or null at either end (no wrap-around). */
export function neighbourTab<T>(
  tabs: readonly T[],
  current: number,
  dir: SwipeDirection,
): T | null {
  if (current < 0) return null;
  const i = dir === "next" ? current + 1 : current - 1;
  return i >= 0 && i < tabs.length ? tabs[i] : null;
}
