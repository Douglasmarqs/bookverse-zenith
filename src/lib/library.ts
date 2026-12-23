/**
 * Personal library — books a user has saved/started. Stored at
 * `users/{uid}/library/{bookSlug}`.
 *
 * Every write here is wrapped with `withDeadline` so a stalled network
 * round-trip surfaces a clear error within a few seconds instead of
 * leaving a button stuck on "Salvando…" forever. The optional read used to
 * check for an existing entry is wrapped with `withFallback` instead —
 * it's an optimization (preserve status/addedAt on repeat adds), not a
 * requirement, so if it stalls we just proceed with a plain write rather
 * than block the whole action on it.
 */
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  type Unsubscribe,
} from "firebase/firestore";
import { getFirebase } from "./firebase";
import { recordGamificationMilestone, recordReadingActivity } from "./user-profile";
import { withDeadline, withFallback } from "./async-utils";
import type { BookMeta } from "./google-books";

export type LibraryStatus = "quero-ler" | "lendo" | "concluido" | "relendo" | "abandonado";

export const LIBRARY_STATUSES: LibraryStatus[] = [
  "lendo",
  "quero-ler",
  "concluido",
  "relendo",
  "abandonado",
];

export interface LibraryEntry extends BookMeta {
  id: string;
  status: LibraryStatus;
  addedAt?: unknown;
  /** Marked as a favorite — an orthogonal flag, so a favorite book still
   * lives on whichever shelf (status) it belongs to. */
  favorite?: boolean;
  /** 0–5 stars, in whole stars. `undefined`/0 means "not rated yet". */
  rating?: number;
  /** A completion reward is issued once for this shelf entry. The status
   * can still be changed later without turning the dropdown into an XP
   * loop. */
  completionAwarded?: boolean;
  /** Present when this title can be opened in the in-app reader (sample
   * book or a public-domain Gutenberg title). Absent for catalog-only
   * entries (Google Books / Open Library), which link out to a details
   * page instead. */
  readerId?: string | null;
  /** Language of the book ("pt", "en"…), for personal files. */
  language?: string | null;
  /** When it was (last) marked as finished, epoch ms — feeds yearly goals. */
  completedAt?: number;
}

const READ_TIMEOUT_MS = 5000;
const WRITE_TIMEOUT_MS = 10000;
// Firestore caps documents at 1MB total. Covers are normally short URLs,
// but a locally-imported EPUB embeds its cover as a base64 data URL —
// epub-parser.ts already downscales those, but this is a defense-in-depth
// cap so an oversized cover degrades to "no cover" instead of failing the
// whole library write.
const MAX_COVER_LENGTH = 700_000;

function safeCover(cover: string | null | undefined): string | null {
  if (!cover) return null;
  return cover.length > MAX_COVER_LENGTH ? null : cover;
}

export function slugFor(title: string, author?: string): string {
  return `${title}-${author ?? ""}`
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 140);
}

/**
 * Adds a book to the library, or refreshes it if already tracked. Adding an
 * already-tracked title never downgrades its status (e.g. re-discovering a
 * finished book from "Descobrir" won't reset it back to "quero-ler") and
 * never resets `addedAt` — it's idempotent and safe to call repeatedly.
 *
 * Always settles within ~10s: resolves on success, throws a friendly Error
 * on failure/timeout so the caller can show it to the user.
 *
 * `known`: what the caller's live library subscription already says about
 * this book (the entry, or `null` when it isn't there). Passing it skips
 * the network read, so the write (and Firestore's local snapshot) happens
 * at once instead of after a round trip.
 */
export async function addToLibrary(
  uid: string,
  book: BookMeta & { language?: string | null },
  status: LibraryStatus = "quero-ler",
  known?: Partial<LibraryEntry> | null,
): Promise<void> {
  const fb = getFirebase();
  if (!fb) throw new Error("O login não está disponível neste ambiente agora.");
  const id = slugFor(book.title, book.author);
  const ref = doc(fb.db, "users", uid, "library", id);

  // Best-effort read: if it stalls or fails, we just fall through to
  // "create new" below instead of hanging the whole action on it.
  const data: Partial<LibraryEntry> | null =
    known !== undefined
      ? known
      : await withFallback(getDoc(ref), READ_TIMEOUT_MS, null)
          .then((snap) => (snap?.exists() ? (snap.data() as Partial<LibraryEntry>) : null))
          .catch(() => null);

  if (data) {
    await withDeadline(
      setDoc(
        ref,
        {
          title: book.title,
          author: book.author,
          cover: safeCover(book.cover) ?? safeCover(data.cover as string | null | undefined),
          readerId: book.readerId ?? data.readerId ?? null,
          ...(book.language ? { language: book.language } : {}),
        },
        { merge: true },
      ),
      WRITE_TIMEOUT_MS,
      "Não foi possível atualizar este livro na biblioteca agora. Tente novamente.",
    );
    return;
  }

  await withDeadline(
    setDoc(
      ref,
      {
        title: book.title,
        author: book.author,
        cover: safeCover(book.cover),
        readerId: book.readerId ?? null,
        ...(book.language ? { language: book.language } : {}),
        status,
        addedAt: serverTimestamp(),
      },
      { merge: true },
    ),
    WRITE_TIMEOUT_MS,
    "Não foi possível adicionar este livro à biblioteca agora. Tente novamente.",
  );
  void recordGamificationMilestone("book-added", id);
  void recordReadingActivity(uid, { bookAdded: true });
}

/**
 * Called when a user opens a book in the reader. Upserts a library entry
 * with status "lendo" and the given `readerId` so it can be resumed later
 * from "Minha biblioteca" — this is what connects "reading" and "library"
 * into one flow. Never downgrades a book already marked "concluido". Fails
 * silently (logs only) — this runs automatically in the background and
 * shouldn't interrupt reading if it can't reach Firestore.
 */
export async function markAsReading(
  uid: string,
  book: { title: string; author: string; cover: string | null },
  readerId: string,
  extra: { language?: string | null } = {},
): Promise<void> {
  const fb = getFirebase();
  if (!fb) return;
  try {
    const id = slugFor(book.title, book.author);
    const ref = doc(fb.db, "users", uid, "library", id);
    const existing = await withFallback(getDoc(ref), READ_TIMEOUT_MS, null).catch(() => null);

    if (existing && existing.exists()) {
      const data = existing.data() as Partial<LibraryEntry>;
      const patch: Record<string, unknown> = {
        title: book.title,
        author: book.author,
        cover: safeCover(book.cover) ?? safeCover(data.cover as string | null | undefined),
        readerId,
      };
      if (extra.language) patch.language = extra.language;
      if (data.status !== "concluido") patch.status = "lendo";
      await withDeadline(setDoc(ref, patch, { merge: true }), WRITE_TIMEOUT_MS, "timeout");
      void recordReadingActivity(uid, {});
      return;
    }

    await withDeadline(
      setDoc(
        ref,
        {
          title: book.title,
          author: book.author,
          cover: safeCover(book.cover),
          readerId,
          status: "lendo",
          addedAt: serverTimestamp(),
          ...(extra.language ? { language: extra.language } : {}),
        },
        { merge: true },
      ),
      WRITE_TIMEOUT_MS,
      "timeout",
    );
    void recordGamificationMilestone("book-added", id);
    void recordReadingActivity(uid, { bookAdded: true });
  } catch (err) {
    console.warn("[library] markAsReading failed (non-blocking)", err);
  }
}

export async function removeFromLibrary(uid: string, id: string): Promise<void> {
  const fb = getFirebase();
  if (!fb) throw new Error("O login não está disponível neste ambiente agora.");
  await withDeadline(
    deleteDoc(doc(fb.db, "users", uid, "library", id)),
    WRITE_TIMEOUT_MS,
    "Não foi possível remover este livro agora. Tente novamente.",
  );
}

/**
 * Puts back an entry exactly as it was (status, lists, rating, dates).
 * Only a fallback for "Desfazer" when the deferred delete already ran.
 */
export async function restoreLibraryEntry(uid: string, entry: LibraryEntry): Promise<void> {
  const fb = getFirebase();
  if (!fb) throw new Error("O login não está disponível neste ambiente agora.");
  const { id, ...data } = entry;
  await withDeadline(
    setDoc(doc(fb.db, "users", uid, "library", id), data),
    WRITE_TIMEOUT_MS,
    "Não foi possível devolver este livro agora. Tente novamente.",
  );
}

export async function updateLibraryCover(uid: string, id: string, cover: string): Promise<void> {
  const fb = getFirebase();
  if (!fb) return;
  const safe = safeCover(cover);
  if (!safe) return;
  await withDeadline(
    setDoc(doc(fb.db, "users", uid, "library", id), { cover: safe }, { merge: true }),
    WRITE_TIMEOUT_MS,
    "Não foi possível atualizar a capa agora.",
  );
}

/** `known`: the entry as the caller's live subscription has it; skips the
 * network read so the change is written (and shown) at once. */
export async function setLibraryStatus(
  uid: string,
  id: string,
  status: LibraryStatus,
  known?: Partial<LibraryEntry> | null,
): Promise<void> {
  const fb = getFirebase();
  if (!fb) throw new Error("O login não está disponível neste ambiente agora.");
  const ref = doc(fb.db, "users", uid, "library", id);

  const existingData: Partial<LibraryEntry> | null =
    known !== undefined
      ? known
      : await withFallback(getDoc(ref), READ_TIMEOUT_MS, null)
          .then((snap) => (snap?.exists() ? (snap.data() as Partial<LibraryEntry>) : null))
          .catch(() => null);
  const shouldAwardCompletion = status === "concluido" && !existingData?.completionAwarded;

  await withDeadline(
    setDoc(
      ref,
      {
        status,
        ...(shouldAwardCompletion ? { completionAwarded: true } : {}),
        // First finish date is kept; a re-read finished later updates it.
        ...(status === "concluido" && existingData?.status !== "concluido"
          ? { completedAt: Date.now() }
          : {}),
      },
      { merge: true },
    ),
    WRITE_TIMEOUT_MS,
    "Não foi possível atualizar o status deste livro agora. Tente novamente.",
  );

  // An entry gets this bonus once, even if the person later moves it to
  // another shelf and back. This removes the old status-toggle XP loop.
  if (shouldAwardCompletion) {
    void recordGamificationMilestone("book-completed", id);
  }
}

/** Last known shelf per reader, so switching tabs never flashes empty. */
const libraryCache = new Map<string, LibraryEntry[]>();

export function subscribeLibrary(uid: string, cb: (entries: LibraryEntry[]) => void): Unsubscribe {
  const fb = getFirebase();
  if (!fb) {
    cb([]);
    return () => {};
  }
  const cached = libraryCache.get(uid);
  if (cached) cb(cached);
  const ref = collection(fb.db, "users", uid, "library");
  return onSnapshot(
    ref,
    (snap) => {
      const entries = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<LibraryEntry, "id">),
      }));
      libraryCache.set(uid, entries);
      cb(entries);
    },
    (err) => {
      console.warn("[library] subscribe failed", err);
      cb([]);
    },
  );
}

/* ------------------------------------------------------------------ *
 * Favoritos e avaliação
 *
 * Ambos são campos independentes do status (uma "estante"): um livro pode
 * estar em "Lendo" e ser favorito ao mesmo tempo, exatamente como no
 * Skoob. Falham com Error amigável para o botão poder exibir um toast.
 * ------------------------------------------------------------------ */

export async function setFavorite(uid: string, id: string, favorite: boolean): Promise<void> {
  const fb = getFirebase();
  if (!fb) throw new Error("O login não está disponível neste ambiente agora.");
  await withDeadline(
    setDoc(doc(fb.db, "users", uid, "library", id), { favorite }, { merge: true }),
    WRITE_TIMEOUT_MS,
    "Não foi possível atualizar os favoritos agora. Tente novamente.",
  );
}

export async function setRating(uid: string, id: string, rating: number): Promise<void> {
  const fb = getFirebase();
  if (!fb) throw new Error("O login não está disponível neste ambiente agora.");
  const clamped = Math.max(0, Math.min(5, Math.round(rating)));
  await withDeadline(
    setDoc(doc(fb.db, "users", uid, "library", id), { rating: clamped }, { merge: true }),
    WRITE_TIMEOUT_MS,
    "Não foi possível salvar sua avaliação agora. Tente novamente.",
  );
}
