/**
 * Scroll direction with hysteresis, for bars that slide away while reading
 * down the page and come back as soon as the person scrolls up.
 *
 * Pure and frame-free so it can be unit tested; the DOM wiring lives in
 * `src/components/motion/use-scroll-chrome.ts`.
 */

export interface ScrollDirectionState {
  /** Last scroll offset seen (already clamped to the page). */
  y: number;
  /** Distance travelled in the current direction (+ down, − up). */
  travel: number;
  /** Whether the bars should be tucked away. */
  hidden: boolean;
}

export interface ScrollDirectionOptions {
  /** Pixels in one direction before anything changes (no flicker). */
  threshold?: number;
  /** A single step larger than this is a jump (restored position, "back to
   * top"), not a gesture: the bars come back instead of reacting to it. */
  jump?: number;
  /** Largest real scroll offset (page height − viewport); offsets past it,
   * like iOS's rubber band at the bottom, are ignored. */
  maxY?: number;
}

export const SCROLL_THRESHOLD = 12;

export const initialScrollDirection = (y = 0): ScrollDirectionState => ({
  y: Math.max(0, y),
  travel: 0,
  hidden: false,
});

export function nextScrollDirection(
  state: ScrollDirectionState,
  rawY: number,
  { threshold = SCROLL_THRESHOLD, jump = 600, maxY = Infinity }: ScrollDirectionOptions = {},
): ScrollDirectionState {
  // The rubber band above the top and below the end isn't a direction.
  const y = Math.min(Math.max(0, rawY), Math.max(0, maxY));
  const dy = y - state.y;
  if (y <= 0) return { y: 0, travel: 0, hidden: false };
  if (dy === 0) return state;
  if (Math.abs(dy) > jump) return { y, travel: 0, hidden: false };
  // Changing direction starts counting again from zero.
  const travel = Math.sign(dy) === Math.sign(state.travel) ? state.travel + dy : dy;
  let hidden = state.hidden;
  if (travel >= threshold) hidden = true;
  else if (travel <= -threshold) hidden = false;
  return { y, travel, hidden };
}

/**
 * How far a large page title has gone under the compact top bar: 0 at
 * rest, 1 once it is fully under (the compact title then takes over).
 * Offsets are page coordinates, measured without the title's own shrink.
 * The change is spread over at least `minRange` px of scrolling, so a title
 * that starts right under the bar doesn't snap.
 */
export function titleProgress({
  scrollY,
  titleTop,
  titleHeight,
  barHeight,
  minRange = 40,
}: {
  scrollY: number;
  titleTop: number;
  titleHeight: number;
  barHeight: number;
  minRange?: number;
}): number {
  const end = Math.max(titleTop + titleHeight - barHeight, minRange);
  const start = Math.max(0, end - Math.max(titleHeight, minRange));
  if (scrollY <= start) return 0;
  if (scrollY >= end) return 1;
  return (scrollY - start) / (end - start);
}
