/**
 * "Ortografia atualizada": old Portuguese editions (Machado de Assis in
 * 1899, Eça de Queirós in 1888…) shown with today's Brazilian spelling —
 * "elle" → "ele", "póde" → "pode", "succedeu" → "sucedeu".
 *
 * Only the spelling changes, word for word, from a table built offline
 * (scripts/build-ortografia.py) where every replacement is a word of the
 * pt-BR dictionary; names, foreign words and anything not in the table
 * stay exactly as printed. The original text is never touched: highlights
 * keep their offsets in it, and the reader can switch back any time.
 */

const WORD = /(?:[dDnN]['’])?[A-Za-zÀ-ÖØ-öø-ÿ]+/g;

export type SpellingTable = Map<string, string>;

let table: SpellingTable | null = null;
let loading: Promise<SpellingTable> | null = null;

/** The old → new table (≈1 MB, fetched once, only when the option is on). */
export function loadSpellingTable(): Promise<SpellingTable> {
  if (table) return Promise.resolve(table);
  loading ??= fetch("/ortografia/pt.json", { cache: "force-cache" })
    .then((r) => {
      if (!r.ok) throw new Error(`ortografia ${r.status}`);
      return r.json() as Promise<Record<string, string>>;
    })
    .then((json) => (table = new Map(Object.entries(json))))
    .catch((err) => {
      loading = null;
      throw err;
    });
  return loading;
}

/** Keeps the printed capitalisation: "Elle" → "Ele", "ELLE" → "ELE". */
function matchCase(src: string, out: string): string {
  if (src.length > 1 && src === src.toUpperCase() && src !== src.toLowerCase())
    return out.toUpperCase();
  const first = src.charAt(0);
  if (first !== first.toLowerCase()) return out.charAt(0).toUpperCase() + out.slice(1);
  return out;
}

/**
 * A paragraph in today's spelling, plus where its words moved:
 * `spans` holds [origStart, origEnd, newStart, newEnd] for each word that
 * changed, in order — enough to carry a highlight from one text to the
 * other.
 */
export interface ModernText {
  text: string;
  spans: number[];
}

export function modernize(src: string, t: SpellingTable): ModernText {
  const spans: number[] = [];
  let out = "";
  let last = 0;
  for (const m of src.matchAll(WORD)) {
    const word = m[0];
    let rep = t.get(word.toLowerCase().replace("’", "'"));
    // "d'elle" not in the table as a whole: keep the apostrophe, update the word.
    if (rep === undefined && word.length > 2 && (word[1] === "'" || word[1] === "’")) {
      const inner = t.get(word.slice(2).toLowerCase());
      if (inner !== undefined) rep = word.slice(0, 2) + matchCase(word.slice(2), inner);
    } else if (rep !== undefined) {
      rep = matchCase(word, rep);
    }
    if (rep === undefined || rep === word) continue;
    const start = m.index;
    out += src.slice(last, start);
    spans.push(start, start + word.length, out.length, out.length + rep.length);
    out += rep;
    last = start + word.length;
  }
  if (!spans.length) return { text: src, spans };
  return { text: out + src.slice(last), spans };
}

/**
 * Carries an offset across the change. Inside a changed word it snaps to
 * the word's start (for a range start) or end (for a range end), so a
 * highlight never cuts a word in half.
 */
function carry(spans: number[], offset: number, edge: "start" | "end", from: 0 | 2): number {
  const to = from === 0 ? 2 : 0;
  let delta = 0;
  for (let i = 0; i < spans.length; i += 4) {
    const a = spans[i + from]!;
    const b = spans[i + from + 1]!;
    if (offset < a || (offset === a && edge === "start")) break;
    if (offset < b || (offset === b && edge === "start")) {
      return edge === "start" ? spans[i + to]! : spans[i + to + 1]!;
    }
    delta = spans[i + to + 1]! - b;
  }
  return Math.max(0, offset + delta);
}

/** Original-text offset → offset in the updated text. */
export const toModernOffset = (m: ModernText, offset: number, edge: "start" | "end") =>
  carry(m.spans, offset, edge, 0);

/** Offset in the updated text → original-text offset (what gets saved). */
export const toOriginalOffset = (m: ModernText, offset: number, edge: "start" | "end") =>
  carry(m.spans, offset, edge, 2);

/**
 * Does this Portuguese text use an old spelling? Counts the tell-tale
 * forms of pre-1943 editions — "elle", "aquella", "ph", "th", "y" and
 * double consonants inside ordinary (lower-case) words — which today's
 * Portuguese practically never has.
 */
const OLD_WORDS = new Set([
  "elle",
  "ella",
  "elles",
  "ellas",
  "aquelle",
  "aquella",
  "aquelles",
  "aquellas",
  "aquillo",
  "nelle",
  "nella",
  "delle",
  "della",
  "póde",
  "hontem",
  "sahir",
  "cahir",
  "tambem",
  "ninguem",
  "alguem",
  "comtudo",
  "emfim",
  "anno",
  "annos",
  "acção",
  "facto",
  "director",
  "óptimo",
  "actual",
]);
const OLD_SHAPE = /(?:ph|th|[bcdfglmnpt]{2}|cç|y)/;

export function looksOldSpelling(paragraphs: string[]): boolean {
  let words = 0;
  let old = 0;
  for (const p of paragraphs) {
    for (const m of p.matchAll(WORD)) {
      const w = m[0];
      if (w.charAt(0) !== w.charAt(0).toLowerCase()) continue; // names
      words++;
      const lw = w.replace(/^[dn]['’]/, "");
      if (OLD_WORDS.has(lw) || (OLD_SHAPE.test(lw) && !/^(?:ll|tt)/.test(lw))) old++;
    }
    if (words > 6000) break;
  }
  return words > 200 && old / words > 0.006;
}
