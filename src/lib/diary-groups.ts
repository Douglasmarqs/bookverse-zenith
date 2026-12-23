/**
 * Diário: entries about the same book written on the same day (or on
 * consecutive days, one after the other in the timeline) fold into one
 * row with their total, instead of a wall of near-identical cards.
 */

export interface DiaryLike {
  id: string;
  bookTitle: string;
  bookAuthor?: string;
}

export interface DiaryRun<T extends DiaryLike> {
  /** Stable while new entries join the run: the id of its oldest entry. */
  key: string;
  bookTitle: string;
  bookAuthor: string;
  /** Newest first, as in the timeline. */
  items: T[];
  newest: number | null;
  oldest: number | null;
}

const DAY_MS = 86_400_000;

/** Whole local calendar days between two instants (order doesn't matter). */
export function calendarDaysApart(a: number, b: number): number {
  const da = new Date(a);
  const db = new Date(b);
  const ua = Date.UTC(da.getFullYear(), da.getMonth(), da.getDate());
  const ub = Date.UTC(db.getFullYear(), db.getMonth(), db.getDate());
  return Math.round(Math.abs(ua - ub) / DAY_MS);
}

const norm = (s: string | undefined) =>
  (s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

/**
 * Groups a timeline (newest first) into runs. A run is a sequence of
 * entries next to each other, of the same book, whose days are at most
 * `maxGapDays` apart from the previous one. An entry still being saved
 * (no time yet) counts as now.
 */
export function groupDiaryRuns<T extends DiaryLike>(
  entries: readonly T[],
  timeOf: (e: T) => number | null,
  { maxGapDays = 1, now = Date.now() }: { maxGapDays?: number; now?: number } = {},
): DiaryRun<T>[] {
  const runs: DiaryRun<T>[] = [];
  let prevTime: number | null = null;
  for (const e of entries) {
    const t = timeOf(e) ?? now;
    const last = runs[runs.length - 1];
    const sameBook =
      !!last &&
      norm(last.bookTitle) === norm(e.bookTitle) &&
      norm(last.bookAuthor) === norm(e.bookAuthor);
    if (last && sameBook && prevTime !== null && calendarDaysApart(prevTime, t) <= maxGapDays) {
      last.items.push(e);
      last.key = e.id;
      last.oldest = t;
    } else {
      runs.push({
        key: e.id,
        bookTitle: e.bookTitle,
        bookAuthor: e.bookAuthor ?? "",
        items: [e],
        newest: t,
        oldest: t,
      });
    }
    prevTime = t;
  }
  return runs;
}

/** "hoje", "ontem", "22 de dez." or "20 a 22 de dez." for a run. */
export function runWhen(newest: number, oldest: number, now = Date.now()): string {
  const day = (t: number) => {
    const d = calendarDaysApart(t, now);
    if (d === 0) return "hoje";
    if (d === 1) return "ontem";
    return new Date(t).toLocaleDateString("pt-BR", { day: "numeric", month: "short" });
  };
  if (calendarDaysApart(newest, oldest) === 0) return day(newest);
  const a = day(oldest);
  const b = day(newest);
  return `${a} a ${b}`;
}
