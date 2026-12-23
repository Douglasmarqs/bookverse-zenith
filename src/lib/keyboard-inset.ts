/**
 * On-screen keyboard math (hooks/use-keyboard-inset.ts).
 *
 * iOS Safari does not shrink the page when the keyboard opens: only the
 * visual viewport shrinks, so anything fixed to the bottom ends up behind
 * the keyboard. These pure helpers say how much is covered and how far a
 * focused field must move to sit above it (and above any bar of ours).
 */

/** Below this, a change is the browser's own bar showing/hiding, not a keyboard. */
export const KEYBOARD_MIN = 80;

/**
 * Pixels of the layout viewport hidden at the bottom (keyboard height).
 * `layoutHeight` is window.innerHeight; the rest comes from visualViewport.
 */
export function keyboardInset(layoutHeight: number, vvHeight: number, vvOffsetTop: number): number {
  const covered = Math.round(layoutHeight - vvHeight - vvOffsetTop);
  return covered >= KEYBOARD_MIN ? covered : 0;
}

/**
 * How far to scroll (positive = content moves up) so the field
 * [top, bottom] sits inside the visible band [viewTop, viewBottom] with a
 * margin. A field taller than the band keeps its top (the caret starts there).
 */
export function revealDelta(
  field: { top: number; bottom: number },
  view: { top: number; bottom: number },
  margin = 16,
): number {
  const top = view.top + margin;
  const bottom = view.bottom - margin;
  if (bottom <= top) return 0;
  if (field.bottom - field.top > bottom - top) return field.top - top;
  if (field.bottom > bottom) return field.bottom - bottom;
  if (field.top < top) return field.top - top;
  return 0;
}
