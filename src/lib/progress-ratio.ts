/** How far into a book a saved reading position is, from 0 to 1. */
export function progressRatio(
  progress?: {
    overallRatio?: number;
    chapterIndex?: number;
    scrollRatio?: number;
    chapterCount?: number;
  } | null,
): number {
  if (!progress) return 0;
  const ratio =
    progress.overallRatio ??
    ((progress.chapterIndex ?? 0) + (progress.scrollRatio ?? 0)) /
      Math.max(1, progress.chapterCount ?? 1);
  return Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
}
