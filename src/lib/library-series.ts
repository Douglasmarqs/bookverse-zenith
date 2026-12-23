/**
 * Volumes of one work ("Os Lusíadas - Volume 1", "Os Maias, vol. II",
 * "Memórias, Tomo 3") shown as a single line on the shelf, with the
 * progress of the whole set.
 *
 * Grouping is deliberately conservative: a title only counts as a volume
 * when it ends with an explicit marker (volume, vol., v., tomo, livro,
 * parte) followed by a number (arabic or roman), and a group only forms
 * when at least two books share the same base title AND the same author
 * AND carry different volume numbers. Anything less certain stays a
 * plain book.
 */

export interface VolumeInfo {
  /** Title without the volume marker, as written ("Os Lusíadas"). */
  base: string;
  /** Volume number (roman numerals converted). */
  number: number;
}

const ROMAN: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };

/** "iv" → 4. Returns NaN for anything that isn't a well-formed numeral. */
export function romanToInt(s: string): number {
  const t = s.toLowerCase();
  if (!/^[ivxlcdm]+$/.test(t)) return NaN;
  let total = 0;
  for (let i = 0; i < t.length; i++) {
    const cur = ROMAN[t[i]!]!;
    const next = ROMAN[t[i + 1] ?? ""] ?? 0;
    total += cur < next ? -cur : cur;
  }
  // Round-trip check rejects "iiii", "vx", "il"…
  return intToRoman(total) === t ? total : NaN;
}

function intToRoman(n: number): string {
  const table: [number, string][] = [
    [1000, "m"],
    [900, "cm"],
    [500, "d"],
    [400, "cd"],
    [100, "c"],
    [90, "xc"],
    [50, "l"],
    [40, "xl"],
    [10, "x"],
    [9, "ix"],
    [5, "v"],
    [4, "iv"],
    [1, "i"],
  ];
  let out = "";
  for (const [v, r] of table) {
    while (n >= v) {
      out += r;
      n -= v;
    }
  }
  return out;
}

// <base><separators><marker> <number>[/N | de N | of N][: subtitle]
const VOLUME_RE =
  /^(.*?)[\s,.;:([\-–—]+(?:volume|vol\.?|v\.|tomo|livro|parte|part|book)\s*(\d{1,3}|[ivxlcdm]{1,7})\b(?:\s*(?:\/|de|of)\s*(?:\d{1,3}|[ivxlcdm]{1,7}))?\s*[)\]]?(?:\s*[:\-–—]\s*.*)?$/i;

/** Splits "Os Lusíadas - Volume 2" into { base: "Os Lusíadas", number: 2 }. */
export function parseVolume(title: string): VolumeInfo | null {
  const m = VOLUME_RE.exec(title.trim());
  if (!m) return null;
  const base = m[1]!.replace(/[\s,.;:([\-–—]+$/, "").trim();
  if (!base || !/[\p{L}\d]/u.test(base)) return null;
  const raw = m[2]!;
  const number = /^\d+$/.test(raw) ? Number(raw) : romanToInt(raw);
  if (!Number.isFinite(number) || number < 1 || number > 300) return null;
  return { base, number };
}

function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export interface SeriesBookLike {
  id: string;
  title: string;
  author: string;
  progress: number;
  status: string;
}

export interface SeriesGroup<T extends SeriesBookLike> {
  kind: "series";
  /** Stable id for the group (base + author). */
  key: string;
  title: string;
  author: string;
  /** Sorted by volume number. */
  volumes: { book: T; number: number }[];
  /** 0–1, mean progress of the volumes (a finished one counts as 1). */
  progress: number;
  /** How many volumes are finished. */
  done: number;
}

export type ShelfEntry<T extends SeriesBookLike> = { kind: "book"; book: T } | SeriesGroup<T>;

const isDone = (b: SeriesBookLike) => b.status === "concluido";

/**
 * Groups the volumes of a same work, keeping the order of `books` (a group
 * sits where its first volume was).
 */
export function groupSeries<T extends SeriesBookLike>(books: readonly T[]): ShelfEntry<T>[] {
  const parsed = books.map((b) => ({ book: b, vol: parseVolume(b.title) }));
  const buckets = new Map<string, { book: T; number: number; base: string }[]>();
  for (const { book, vol } of parsed) {
    if (!vol) continue;
    const author = norm(book.author);
    if (!author) continue;
    const key = `${norm(vol.base)}|${author}`;
    const list = buckets.get(key) ?? [];
    list.push({ book, number: vol.number, base: vol.base });
    buckets.set(key, list);
  }
  const groups = new Map<string, SeriesGroup<T>>();
  for (const [key, list] of buckets) {
    if (list.length < 2 || new Set(list.map((v) => v.number)).size < 2) continue;
    const volumes = [...list]
      .sort((a, b) => a.number - b.number || a.book.title.localeCompare(b.book.title))
      .map(({ book, number }) => ({ book, number }));
    const done = volumes.filter((v) => isDone(v.book)).length;
    const progress =
      volumes.reduce((s, v) => s + (isDone(v.book) ? 1 : clamp01(v.book.progress)), 0) /
      volumes.length;
    groups.set(key, {
      kind: "series",
      key,
      title: list[0]!.base,
      author: list[0]!.book.author,
      volumes,
      progress,
      done,
    });
  }
  const memberOf = new Map<string, string>();
  for (const [key, g] of groups) for (const v of g.volumes) memberOf.set(v.book.id, key);

  const out: ShelfEntry<T>[] = [];
  const placed = new Set<string>();
  for (const book of books) {
    const key = memberOf.get(book.id);
    if (!key) {
      out.push({ kind: "book", book });
      continue;
    }
    if (placed.has(key)) continue;
    placed.add(key);
    out.push(groups.get(key)!);
  }
  return out;
}

function clamp01(n: number): number {
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0;
}
