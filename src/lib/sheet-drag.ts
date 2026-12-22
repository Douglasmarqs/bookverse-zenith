/**
 * Bottom sheets: should a drag close the sheet or let it spring back?
 *
 * Pure rules, shared by every sheet (hook: hooks/use-sheet-drag.ts):
 * - a quick flick down closes, even a short one;
 * - a slow pull closes once it passes a share of the sheet's height
 *   (between 72 and 140 px, so tall and short sheets feel the same);
 * - a flick back up always keeps it open.
 */

/** Spring-back curve (touch/spring curve of the design system). */
export const SHEET_SPRING_EASE = [0.34, 1.56, 0.64, 1] as const;
export const SHEET_SPRING_CSS = "cubic-bezier(.34,1.56,.64,1)";

/** px/ms: a flick faster than this closes the sheet. */
export const FLICK_VELOCITY = 0.5;

export function closeDistance(height: number): number {
  return Math.min(140, Math.max(72, height * 0.25));
}

export function decideSheetRelease({
  offset,
  velocity,
  height,
}: {
  /** How far the sheet was pulled down, px (negative = up). */
  offset: number;
  /** Release speed, px/ms; positive = moving down. */
  velocity: number;
  /** Sheet height, px. */
  height: number;
}): "close" | "open" {
  if (velocity <= -0.3) return "open";
  if (velocity >= FLICK_VELOCITY && offset > 8) return "close";
  return offset > closeDistance(height) ? "close" : "open";
}

/** Pulling up past the resting point resists like a rubber band. */
export function rubberBand(dy: number): number {
  return dy >= 0 ? dy : -Math.sqrt(-dy) * 2.2;
}

export interface DragSample {
  y: number;
  t: number;
}

/**
 * Release velocity (px/ms) from the last ~80 ms of samples, so one jittery
 * final event does not decide the gesture. A finger that stopped before
 * lifting reads as 0.
 */
export function releaseVelocity(samples: DragSample[], now: number, windowMs = 80): number {
  if (samples.length < 2) return 0;
  const last = samples[samples.length - 1];
  if (now - last.t > 100) return 0;
  let first = last;
  for (let i = samples.length - 1; i >= 0; i -= 1) {
    if (last.t - samples[i].t > windowMs) break;
    first = samples[i];
  }
  if (first === last) first = samples[samples.length - 2];
  const dt = last.t - first.t;
  return dt > 0 ? (last.y - first.y) / dt : 0;
}
