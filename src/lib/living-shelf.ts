/**
 * "Estante viva": the small scene at the top of Início. Pure rules only
 * (tested in living-shelf.test.ts); the drawing lives in
 * components/home/living-shelf.tsx and the look in styles.css.
 */

export type DayPhase = "madrugada" | "manha" | "tarde" | "noite";

/** Same boundaries as the greeting ("Boa madrugada", "Bom dia"…). */
export function dayPhase(hour: number): DayPhase {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  if (h < 5) return "madrugada";
  if (h < 12) return "manha";
  if (h < 18) return "tarde";
  return "noite";
}

/**
 * How far down the current book the bookmark ribbon reaches, as a share
 * of the spine: a short tail at the start, the full spine (and a little
 * over the plank) at the end. 34% read → the ribbon is a third of the way.
 */
export function ribbonReach(ratio: number | null | undefined): number {
  const r = typeof ratio === "number" && Number.isFinite(ratio) ? ratio : 0;
  const clamped = Math.min(1, Math.max(0, r));
  return Math.round((0.1 + 0.9 * clamped) * 1000) / 1000;
}

/** Stable small hash, so a book keeps the same spine size on every visit. */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Width and height (0–1 of the row) of a spine, from its title. */
export function spineSize(seed: string): { width: number; height: number } {
  const h = hash(seed);
  return { width: 17 + (h % 8), height: 0.7 + ((h >>> 8) % 23) / 100 };
}

export interface ShelfBook {
  id: string;
  title: string;
  author?: string;
  readerId?: string | null;
  done?: boolean;
}

export type ShelfSlot =
  | { kind: "book"; book: ShelfBook; width: number; height: number }
  | { kind: "current"; book: ShelfBook; width: number; height: number }
  | { kind: "pick"; book: ShelfBook; width: number; height: number }
  | { kind: "gap"; width: number; height: number }
  | { kind: "blank"; key: string; width: number; height: number };

/** Books placed before the highlighted one, so it shows even at 320 px. */
export const LEAD_BOOKS = 2;

/**
 * The row of spines, left to right.
 * - Reading something: a couple of the person's books, then the current
 *   one (pulled out), then the rest.
 * - Nothing in progress: the person's books, an empty gap waiting for the
 *   next one, and up to three real suggestions leaning beside it.
 * Unfilled places get plain spines with no title, so the shelf never
 * pretends the person owns books they don't.
 */
export function arrangeShelf({
  current,
  others,
  picks = [],
  total,
}: {
  current?: ShelfBook | null;
  others: ShelfBook[];
  picks?: ShelfBook[];
  total: number;
}): ShelfSlot[] {
  const book = (b: ShelfBook): ShelfSlot => ({ kind: "book", book: b, ...spineSize(b.title) });
  const blank = (i: number): ShelfSlot => ({
    kind: "blank",
    key: `blank-${i}`,
    ...spineSize(`blank-${i}`),
  });
  const own = others.filter((b) => b.id !== current?.id);
  const lead = own.slice(0, LEAD_BOOKS).map(book);
  const rest = own.slice(LEAD_BOOKS).map(book);
  const padLead = (row: ShelfSlot[]) => {
    const out = [...row];
    let i = 0;
    while (out.length < LEAD_BOOKS) out.unshift(blank(i++));
    return out;
  };

  let row: ShelfSlot[];
  if (current) {
    row = [...padLead(lead), { kind: "current", book: current, width: 30, height: 1 }, ...rest];
  } else {
    row = [
      ...padLead(lead),
      { kind: "gap", width: 28, height: 0.86 },
      ...picks
        .slice(0, 3)
        .map((b): ShelfSlot => ({ kind: "pick", book: b, width: 26, height: 0.96 })),
      ...rest,
    ];
  }
  let i = 10;
  while (row.length < total) row.push(blank(i++));
  // Trim to `total`, but never cut the highlighted book or a suggestion.
  let keep = 0;
  row.forEach((s, idx) => {
    if (s.kind !== "book" && s.kind !== "blank") keep = idx + 1;
  });
  return row.slice(0, Math.max(total, keep));
}

/**
 * The book that was being read on the last visit and is finished now:
 * it slides back into the row once, with its "Lido" seal.
 */
export function justFinished(
  lastCurrentId: string | null,
  books: ShelfBook[],
  currentId: string | null | undefined,
): string | null {
  if (!lastCurrentId || lastCurrentId === currentId) return null;
  const b = books.find((x) => x.id === lastCurrentId);
  return b?.done ? b.id : null;
}
