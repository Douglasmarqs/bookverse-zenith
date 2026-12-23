/**
 * How far through a scrolled page the reader is, 0..1. Pages that do not
 * scroll (or barely) report null: no progress line for them.
 */
export function scrollProgress(
  scrollTop: number,
  scrollHeight: number,
  clientHeight: number,
  minScroll = 400,
): number | null {
  const max = scrollHeight - clientHeight;
  if (max < minScroll) return null;
  return Math.min(1, Math.max(0, scrollTop / max));
}
