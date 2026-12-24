/**
 * Bridges a PDF's two views of the same text:
 *
 *  - the original page, where pdf.js lays the text out in small pieces
 *    (`pageText` = those pieces joined), and
 *  - Modo leitura, where the same words were joined into paragraphs when
 *    the PDF was imported (`paragraphs` of the chapter "pagina-N").
 *
 * Both come from the same text items in the same order, but spaces,
 * line breaks and hyphens differ. So positions are compared on a
 * "skeleton" of the text with those removed and letters lowercased. A
 * highlight made on either view is saved once, in the paragraph format
 * the EPUB reader already uses, and shows up on both.
 */

export interface Skeleton {
  /** The text without whitespace and hyphens, lowercased. */
  text: string;
  /** Position in the original string of each skeleton character. */
  at: number[];
}

const SKIP = /[\s\u00ad\u2010\u2011\u2012\u2013\u2014-]/u;

export function skeleton(raw: string): Skeleton {
  let text = "";
  const at: number[] = [];
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]!;
    if (SKIP.test(ch)) continue;
    const low = ch.toLowerCase();
    // Keep a 1:1 map even when lowercasing changes the length (rare).
    text += low.length === 1 ? low : ch;
    at.push(i);
  }
  return { text, at };
}

/** Every start of `needle` in `hay`, the one nearest `near` first. */
function nearestIndex(hay: string, needle: string, near: number): number {
  if (!needle) return -1;
  let best = -1;
  let bestD = Infinity;
  for (let i = hay.indexOf(needle); i !== -1; i = hay.indexOf(needle, i + 1)) {
    const d = Math.abs(i - near);
    if (d < bestD) {
      best = i;
      bestD = d;
    }
    if (i > near && d > bestD) break;
  }
  return best;
}

interface BookSkeleton {
  text: string;
  /** Skeleton start of each paragraph. */
  starts: number[];
  parts: Skeleton[];
}

function bookSkeleton(paragraphs: string[]): BookSkeleton {
  const parts = paragraphs.map(skeleton);
  const starts: number[] = [];
  let text = "";
  for (const p of parts) {
    starts.push(text.length);
    text += p.text;
  }
  return { text, starts, parts };
}

export interface ParagraphRange {
  paragraphIndex: number;
  startOffset: number;
  endOffset: number;
}

/**
 * A selection on the original page (characters `start`..`end` of
 * `pageText`) as ranges inside the reading-mode paragraphs, one per
 * paragraph it touches. Empty when the words can't be found (for example
 * a page re-imported with different text).
 */
export function pageSelectionToParagraphs(
  paragraphs: string[],
  pageText: string,
  start: number,
  end: number,
): ParagraphRange[] {
  const page = skeleton(pageText);
  let s = page.at.findIndex((i) => i >= start);
  let e = -1;
  for (let k = page.at.length - 1; k >= 0; k--) {
    if (page.at[k]! < end) {
      e = k + 1;
      break;
    }
  }
  if (s < 0 || e <= s) return [];
  const needle = page.text.slice(s, e);
  const book = bookSkeleton(paragraphs);
  const found = nearestIndex(book.text, needle, s);
  if (found < 0) return [];
  s = found;
  e = found + needle.length;

  const out: ParagraphRange[] = [];
  for (let p = 0; p < paragraphs.length; p++) {
    const ps = book.starts[p]!;
    const part = book.parts[p]!;
    const pe = ps + part.text.length;
    if (pe <= s || ps >= e || !part.text.length) continue;
    const a = Math.max(s, ps) - ps;
    const b = Math.min(e, pe) - ps;
    out.push({
      paragraphIndex: p,
      startOffset: part.at[a]!,
      endOffset: part.at[b - 1]! + 1,
    });
  }
  return out;
}

/**
 * Where a reading-mode range (a saved highlight, a search hit) sits in the
 * original page's text, as `[start, end)` of `pageText`. Null when it isn't
 * on this page.
 */
export function paragraphRangeToPage(
  paragraphs: string[],
  pageText: string,
  range: ParagraphRange,
): [number, number] | null {
  const para = paragraphs[range.paragraphIndex];
  if (para === undefined) return null;
  const startOffset = Math.max(0, range.startOffset);
  const endOffset = Math.min(para.length, range.endOffset);
  if (endOffset <= startOffset) return null;
  const part = skeleton(para.slice(startOffset, endOffset));
  if (!part.text) return null;
  const book = bookSkeleton(paragraphs);
  const expected =
    book.starts[range.paragraphIndex]! + skeleton(para.slice(0, startOffset)).text.length;
  const page = skeleton(pageText);
  const found = nearestIndex(page.text, part.text, expected);
  if (found < 0) return null;
  return [page.at[found]!, page.at[found + part.text.length - 1]! + 1];
}

export interface SearchHit {
  /** Index in the chapters list (a PDF page with text). */
  chapterIndex: number;
  paragraphIndex: number;
  startOffset: number;
  endOffset: number;
  /** A short piece of text around the hit, for the results list. */
  before: string;
  match: string;
  after: string;
}

function fold(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/** Finds `query` in the book's text, accents and case ignored. */
export function searchChapters(
  chapters: { paragraphs: string[] }[],
  query: string,
  limit = 200,
): SearchHit[] {
  const q = fold(query.trim());
  if (q.length < 2) return [];
  const hits: SearchHit[] = [];
  for (let c = 0; c < chapters.length; c++) {
    const paragraphs = chapters[c]!.paragraphs;
    for (let p = 0; p < paragraphs.length; p++) {
      const raw = paragraphs[p]!;
      // NFD folding keeps one character per letter for Latin text, so
      // offsets in the folded copy match the original.
      const folded = fold(raw);
      const sameLength = folded.length === raw.length;
      for (let i = folded.indexOf(q); i !== -1; i = folded.indexOf(q, i + q.length)) {
        const start = sameLength ? i : raw.toLowerCase().indexOf(query.trim().toLowerCase());
        if (start < 0) break;
        const end = start + q.length;
        hits.push({
          chapterIndex: c,
          paragraphIndex: p,
          startOffset: start,
          endOffset: end,
          before: raw.slice(Math.max(0, start - 40), start),
          match: raw.slice(start, end),
          after: raw.slice(end, end + 60),
        });
        if (hits.length >= limit) return hits;
        if (!sameLength) break;
      }
    }
  }
  return hits;
}

/** "pagina-12" → 12 (the chapter ids PDFs get on import). */
export function pdfPageOfChapter(chapterId: string): number | null {
  const m = /^pagina-(\d+)$/.exec(chapterId);
  return m ? Number(m[1]) : null;
}

/**
 * The reading-mode chapter for a PDF page: that page's own, or the last
 * page with text before it (pages that are only a picture have none).
 */
export function chapterIndexForPage(chapterIds: string[], page: number): number {
  let best = 0;
  for (let i = 0; i < chapterIds.length; i++) {
    const p = pdfPageOfChapter(chapterIds[i]!);
    if (p === null) continue;
    if (p <= page) best = i;
    else break;
  }
  return best;
}

/**
 * The page to open the original PDF at, from the saved position. Both views
 * save the same record: reading mode writes `chapterIndex`; the original
 * pages also write `pdfPage` (kept only while it still agrees with the
 * chapter, since reading mode doesn't update it).
 */
export function pageFromProgress(
  chapterIds: string[] | null,
  progress: { chapterIndex?: number; pageIndex?: number; pdfPage?: number } | null,
): number | null {
  if (!progress) return null;
  if (!chapterIds?.length) {
    return progress.pageIndex !== undefined ? progress.pageIndex + 1 : null;
  }
  const ch = Math.max(0, Math.min(chapterIds.length - 1, progress.chapterIndex ?? 0));
  if (progress.pdfPage && chapterIndexForPage(chapterIds, progress.pdfPage) === ch) {
    return progress.pdfPage;
  }
  return pdfPageOfChapter(chapterIds[ch]!) ?? (progress.pageIndex ?? 0) + 1;
}
