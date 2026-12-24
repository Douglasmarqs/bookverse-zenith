/**
 * Reading annotations — highlights (with optional notes) and bookmarks.
 * Stored one document per book at `users/{uid}/annotations/{bookId}` so a
 * single read/subscribe gets everything for the book currently open.
 */
import { doc, getDoc, onSnapshot, setDoc, type Unsubscribe } from "firebase/firestore";
import { getFirebase } from "./firebase";
import { withDeadline, withFallback } from "./async-utils";

export type HighlightColor = "gold" | "green" | "blue" | "pink" | "lilac";

export interface Highlight {
  id: string;
  chapterId: string;
  chapterIndex: number;
  paragraphIndex: number;
  /** Character offsets inside the paragraph. Older highlights do not have
   * these fields and remain valid full-paragraph highlights. */
  startOffset?: number;
  endOffset?: number;
  color: HighlightColor;
  note?: string;
  /** First ~140 chars of the paragraph — shown in the "Destaques" list so
   * it doesn't need to re-fetch the book text to render an overview. */
  excerpt: string;
  createdAt: number;
}

export interface Bookmark {
  id: string;
  chapterId: string;
  chapterIndex: number;
  scrollRatio: number;
  label: string;
  /** Page within the chapter when it was marked (paged mode). */
  page?: number;
  createdAt: number;
}

export interface PdfRegionHighlight {
  id: string;
  page: number;
  /** Normalized coordinates (0..1), so marks follow the page on every screen size. */
  x: number;
  y: number;
  width: number;
  height: number;
  color: HighlightColor;
  /** Optional note, like a text highlight's. */
  note?: string;
  createdAt: number;
}

export interface BookAnnotations {
  highlights: Highlight[];
  bookmarks: Bookmark[];
  pdfRegions: PdfRegionHighlight[];
}

const EMPTY: BookAnnotations = { highlights: [], bookmarks: [], pdfRegions: [] };
const READ_TIMEOUT_MS = 5000;
const WRITE_TIMEOUT_MS = 10000;

function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function ref(uid: string, bookId: string) {
  const fb = getFirebase();
  if (!fb) return null;
  return doc(fb.db, "users", uid, "annotations", bookId);
}

export function subscribeAnnotations(
  uid: string,
  bookId: string,
  cb: (data: BookAnnotations) => void,
): Unsubscribe {
  const r = ref(uid, bookId);
  if (!r) {
    cb(EMPTY);
    return () => {};
  }
  return onSnapshot(
    r,
    (snap) => {
      const data = snap.data() as Partial<BookAnnotations> | undefined;
      cb({
        highlights: data?.highlights ?? [],
        bookmarks: data?.bookmarks ?? [],
        pdfRegions: data?.pdfRegions ?? [],
      });
    },
    (err) => {
      console.warn("[annotations] subscribe failed", err);
      cb(EMPTY);
    },
  );
}

async function readCurrent(uid: string, bookId: string): Promise<BookAnnotations> {
  const r = ref(uid, bookId);
  if (!r) return EMPTY;
  const snap = await withFallback(getDoc(r), READ_TIMEOUT_MS, null).catch(() => null);
  const data = snap?.data() as Partial<BookAnnotations> | undefined;
  return {
    highlights: data?.highlights ?? [],
    bookmarks: data?.bookmarks ?? [],
    pdfRegions: data?.pdfRegions ?? [],
  };
}

export async function addPdfRegionHighlight(
  uid: string,
  bookId: string,
  entry: Omit<PdfRegionHighlight, "id" | "createdAt">,
): Promise<PdfRegionHighlight> {
  const r = ref(uid, bookId);
  if (!r) throw new Error("O login não está disponível neste ambiente agora.");
  const region: PdfRegionHighlight = { ...entry, id: newId(), createdAt: Date.now() };
  const current = await readCurrent(uid, bookId);
  await withDeadline(
    setDoc(r, { pdfRegions: [...current.pdfRegions, region] }, { merge: true }),
    WRITE_TIMEOUT_MS,
    "Não foi possível salvar esta marcação agora. Tente novamente.",
  );
  return region;
}

export async function removePdfRegionHighlight(
  uid: string,
  bookId: string,
  regionId: string,
): Promise<void> {
  const r = ref(uid, bookId);
  if (!r) throw new Error("O login não está disponível neste ambiente agora.");
  const current = await readCurrent(uid, bookId);
  const pdfRegions = current.pdfRegions.filter((region) => region.id !== regionId);
  await withDeadline(
    setDoc(r, { pdfRegions }, { merge: true }),
    WRITE_TIMEOUT_MS,
    "Não foi possível remover esta marcação agora. Tente novamente.",
  );
}

/** Changes a page-area mark's colour and/or note. */
export async function updatePdfRegion(
  uid: string,
  bookId: string,
  regionId: string,
  patch: Partial<Pick<PdfRegionHighlight, "color" | "note">>,
): Promise<void> {
  const r = ref(uid, bookId);
  if (!r) throw new Error("O login não está disponível neste ambiente agora.");
  const current = await readCurrent(uid, bookId);
  const pdfRegions = current.pdfRegions.map((region) =>
    region.id === regionId ? { ...region, ...patch } : region,
  );
  await withDeadline(
    setDoc(r, { pdfRegions }, { merge: true }),
    WRITE_TIMEOUT_MS,
    "Não foi possível atualizar esta marcação agora. Tente novamente.",
  );
}

/** Puts back a page-area mark that was just removed ("Desfazer"). */
export async function restorePdfRegion(
  uid: string,
  bookId: string,
  region: PdfRegionHighlight,
): Promise<void> {
  const r = ref(uid, bookId);
  if (!r) throw new Error("O login não está disponível neste ambiente agora.");
  const current = await readCurrent(uid, bookId);
  if (current.pdfRegions.some((x) => x.id === region.id)) return;
  await withDeadline(
    setDoc(r, { pdfRegions: [...current.pdfRegions, region] }, { merge: true }),
    WRITE_TIMEOUT_MS,
    "Não foi possível desfazer agora. Tente novamente.",
  );
}

export async function addHighlight(
  uid: string,
  bookId: string,
  entry: Omit<Highlight, "id" | "createdAt">,
): Promise<Highlight> {
  const r = ref(uid, bookId);
  if (!r) throw new Error("O login não está disponível neste ambiente agora.");
  const highlight: Highlight = { ...entry, id: newId(), createdAt: Date.now() };
  const current = await readCurrent(uid, bookId);
  await withDeadline(
    setDoc(r, { highlights: [...current.highlights, highlight] }, { merge: true }),
    WRITE_TIMEOUT_MS,
    "Não foi possível salvar o destaque agora. Tente novamente.",
  );
  return highlight;
}

export async function updateHighlightNote(
  uid: string,
  bookId: string,
  highlightId: string,
  note: string,
): Promise<void> {
  const r = ref(uid, bookId);
  if (!r) throw new Error("O login não está disponível neste ambiente agora.");
  const current = await readCurrent(uid, bookId);
  const highlights = current.highlights.map((h) => (h.id === highlightId ? { ...h, note } : h));
  await withDeadline(
    setDoc(r, { highlights }, { merge: true }),
    WRITE_TIMEOUT_MS,
    "Não foi possível salvar a anotação agora. Tente novamente.",
  );
}

export async function updateHighlightColor(
  uid: string,
  bookId: string,
  highlightId: string,
  color: HighlightColor,
): Promise<void> {
  const r = ref(uid, bookId);
  if (!r) throw new Error("O login não está disponível neste ambiente agora.");
  const current = await readCurrent(uid, bookId);
  const highlights = current.highlights.map((h) => (h.id === highlightId ? { ...h, color } : h));
  await withDeadline(
    setDoc(r, { highlights }, { merge: true }),
    WRITE_TIMEOUT_MS,
    "Não foi possível atualizar a cor do destaque agora. Tente novamente.",
  );
}

export async function removeHighlight(
  uid: string,
  bookId: string,
  highlightId: string,
): Promise<void> {
  const r = ref(uid, bookId);
  if (!r) throw new Error("O login não está disponível neste ambiente agora.");
  const current = await readCurrent(uid, bookId);
  const highlights = current.highlights.filter((h) => h.id !== highlightId);
  await withDeadline(
    setDoc(r, { highlights }, { merge: true }),
    WRITE_TIMEOUT_MS,
    "Não foi possível remover o destaque agora. Tente novamente.",
  );
}

/** "Desfazer" after removing: puts the same highlight (id, note) back. */
export async function restoreHighlight(
  uid: string,
  bookId: string,
  highlight: Highlight,
): Promise<void> {
  const r = ref(uid, bookId);
  if (!r) throw new Error("O login não está disponível neste ambiente agora.");
  const current = await readCurrent(uid, bookId);
  if (current.highlights.some((h) => h.id === highlight.id)) return;
  await withDeadline(
    setDoc(r, { highlights: [...current.highlights, highlight] }, { merge: true }),
    WRITE_TIMEOUT_MS,
    "Não foi possível desfazer agora. Tente novamente.",
  );
}

export async function addBookmark(
  uid: string,
  bookId: string,
  entry: Omit<Bookmark, "id" | "createdAt">,
): Promise<Bookmark> {
  const r = ref(uid, bookId);
  if (!r) throw new Error("O login não está disponível neste ambiente agora.");
  const bookmark: Bookmark = { ...entry, id: newId(), createdAt: Date.now() };
  const current = await readCurrent(uid, bookId);
  await withDeadline(
    setDoc(r, { bookmarks: [...current.bookmarks, bookmark] }, { merge: true }),
    WRITE_TIMEOUT_MS,
    "Não foi possível salvar o marcador agora. Tente novamente.",
  );
  return bookmark;
}

/** Is this bookmark on the given spot? `tolerance` is in chapter ratio
 * (half a page in paged mode). */
export function bookmarkAt(
  b: Pick<Bookmark, "chapterIndex" | "scrollRatio">,
  chapterIndex: number,
  scrollRatio: number,
  tolerance: number,
) {
  return b.chapterIndex === chapterIndex && Math.abs(b.scrollRatio - scrollRatio) < tolerance;
}

/** One entry per spot: older double taps saved the same page many times. */
export function uniqueBookmarks(list: Bookmark[]): Bookmark[] {
  const seen = new Set<string>();
  return [...list]
    .sort((a, b) => a.createdAt - b.createdAt)
    .filter((b) => {
      const k = `${b.chapterIndex}:${b.page ?? Math.round(b.scrollRatio * 200)}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort((a, b) => a.chapterIndex - b.chapterIndex || a.scrollRatio - b.scrollRatio);
}

/**
 * Tapping the bookmark icon: marks the page — or, when it is already marked,
 * unmarks it (every copy of it, so old duplicates go too).
 */
export async function toggleBookmark(
  uid: string,
  bookId: string,
  entry: Omit<Bookmark, "id" | "createdAt">,
  tolerance: number,
): Promise<"added" | "removed"> {
  const r = ref(uid, bookId);
  if (!r) throw new Error("O login não está disponível neste ambiente agora.");
  const current = await readCurrent(uid, bookId);
  const here = (b: Bookmark) => bookmarkAt(b, entry.chapterIndex, entry.scrollRatio, tolerance);
  const exists = current.bookmarks.some(here);
  const bookmarks = exists
    ? current.bookmarks.filter((b) => !here(b))
    : [...uniqueBookmarks(current.bookmarks), { ...entry, id: newId(), createdAt: Date.now() }];
  await withDeadline(
    setDoc(r, { bookmarks }, { merge: true }),
    WRITE_TIMEOUT_MS,
    exists
      ? "Não foi possível remover o marcador agora. Tente novamente."
      : "Não foi possível salvar o marcador agora. Tente novamente.",
  );
  return exists ? "removed" : "added";
}

export async function removeBookmark(
  uid: string,
  bookId: string,
  bookmarkId: string,
): Promise<void> {
  const r = ref(uid, bookId);
  if (!r) throw new Error("O login não está disponível neste ambiente agora.");
  const current = await readCurrent(uid, bookId);
  const target = current.bookmarks.find((b) => b.id === bookmarkId);
  const key = (b: Bookmark) => `${b.chapterIndex}:${b.page ?? Math.round(b.scrollRatio * 200)}`;
  // Copies of the same spot (from old double taps) go with it.
  const bookmarks = current.bookmarks.filter(
    (b) => b.id !== bookmarkId && !(target && key(b) === key(target)),
  );
  await withDeadline(
    setDoc(r, { bookmarks }, { merge: true }),
    WRITE_TIMEOUT_MS,
    "Não foi possível remover o marcador agora. Tente novamente.",
  );
}
