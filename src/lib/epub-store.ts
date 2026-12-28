/**
 * Local storage for user-uploaded EPUB books.
 *
 * IndexedDB is an offline cache, never the source of truth. A durable copy
 * belongs in the authenticated person's private Firebase Storage folder so
 * it can be opened on another device.
 */
import type { Book } from "./sample-book";
import { retryTransient, withDeadline } from "./async-utils";
import { fetchStorageFile, StalledError } from "./storage-fetch";

const DB_NAME = "bookverse-epub";
const STORE = "books";
const DB_VERSION = 1;
/** Short-lived cache for the current browser session. IndexedDB remains the
 * durable device cache; this simply avoids opening its transaction again
 * when a reader navigates back to an EPUB it has just opened. */
const memoryBooks = new Map<string, Book>();

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB não está disponível neste navegador."));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Falha ao abrir o armazenamento local."));
  });
}

export function newEpubId(): string {
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `epub-${Date.now()}-${rand}`;
}

export function isEpubReaderId(bookId: string): boolean {
  return bookId.startsWith("epub-");
}

export async function saveEpubBook(book: Book): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(book);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Falha ao salvar o livro localmente."));
  });
  db.close();
  memoryBooks.set(book.id, book);
}

export async function getEpubBook(id: string): Promise<Book | null> {
  const inMemory = memoryBooks.get(id);
  if (inMemory) return inMemory;
  const db = await openDb();
  const result = await new Promise<Book | null>((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).get(id);
    req.onsuccess = () => resolve((req.result as Book | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error("Falha ao ler o livro local."));
  });
  db.close();
  if (result) memoryBooks.set(id, result);
  return result;
}

export async function deleteEpubBook(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Falha ao remover o livro local."));
  });
  db.close();
  memoryBooks.delete(id);
}

/* ------------------------------------------------------------------ *
 * Cloud copy (Firebase Storage)
 *
 * IndexedDB is deliberately only an offline cache. The parsed content and
 * the original EPUB are stored under the authenticated owner's Storage
 * prefix, allowing a reader to open their book on another device without
 * trusting Firestore documents to carry large file payloads. The legacy
 * Firestore reader remains as a one-way compatibility fallback for books
 * imported before this migration.
 * ------------------------------------------------------------------ */

const CLOUD_ROOT = "epubs";

function storagePath(uid: string, id: string, filename: "book.json" | "source.epub") {
  return `users/${uid}/${CLOUD_ROOT}/${id}/${filename}`;
}

function metadataPath(uid: string, id: string) {
  return ["users", uid, "epubFiles", id] as const;
}

function safeEpubName(name: string) {
  return name.replace(/[\\/:*?"<>|]/g, "-").slice(0, 160) || "livro.epub";
}

/**
 * Persists both a device-ready parsed representation and the original EPUB.
 * Callers should await this function: claiming an EPUB is synced before
 * Storage accepts it would create a broken cross-device library entry.
 */
export async function uploadEpubBookToCloud(uid: string, book: Book, source: File): Promise<void> {
  const { getFirebase } = await import("./firebase");
  const fb = getFirebase();
  if (!fb) throw new Error("Firebase não está configurado neste ambiente.");

  const { ref, uploadBytes } = await import("firebase/storage");
  const { doc, setDoc } = await import("firebase/firestore");
  const json = JSON.stringify(book);
  const parsed = new Blob([json], { type: "application/json" });

  // Upload the original first. A parsed representation without its source
  // makes recovery impossible if the parser evolves; metadata is only
  // published after both private Storage objects have landed successfully.
  await retryTransient(() =>
    uploadBytes(ref(fb.storage, storagePath(uid, book.id, "source.epub")), source, {
      // Browsers commonly report EPUBs as application/octet-stream (or an
      // empty type). Parsing already proved the format; keep one canonical MIME.
      contentType: "application/epub+zip",
      customMetadata: {
        originalName: safeEpubName(source.name),
        bookId: book.id,
        kind: "source-epub",
      },
    }),
  );
  await retryTransient(() =>
    uploadBytes(ref(fb.storage, storagePath(uid, book.id, "book.json")), parsed, {
      contentType: "application/json",
      customMetadata: { bookId: book.id, kind: "parsed-book" },
    }),
  );

  await retryTransient(() =>
    setDoc(
      doc(fb.db, ...metadataPath(uid, book.id)),
      {
        storageVersion: 1,
        syncVersion: 2,
        title: book.title,
        author: book.author,
        chapterCount: book.chapters.length,
        sourceName: safeEpubName(source.name),
        sourceSize: source.size,
        updatedAt: Date.now(),
      },
      // Merge: keeps the shelf mark (see cloud-heal.ts).
      { merge: true },
    ),
  );
}

/**
 * Re-sends the ready-to-read copy of a book this device has, when the
 * cloud doesn't (an import whose upload was interrupted, or the original
 * file is gone). Without it, the book shows on every shelf but can only
 * be opened on the one device that imported it.
 */
export async function uploadParsedEpubBook(uid: string, book: Book): Promise<void> {
  const { getFirebase } = await import("./firebase");
  const fb = getFirebase();
  if (!fb) return;
  const { ref, uploadBytes } = await import("firebase/storage");
  const { doc, setDoc } = await import("firebase/firestore");
  await retryTransient(() =>
    uploadBytes(
      ref(fb.storage, storagePath(uid, book.id, "book.json")),
      new Blob([JSON.stringify(book)], { type: "application/json" }),
      { contentType: "application/json", customMetadata: { bookId: book.id, kind: "parsed-book" } },
    ),
  );
  await retryTransient(() =>
    setDoc(
      doc(fb.db, ...metadataPath(uid, book.id)),
      {
        storageVersion: 1,
        syncVersion: 2,
        title: book.title,
        author: book.author,
        chapterCount: book.chapters.length,
        updatedAt: Date.now(),
      },
      { merge: true },
    ),
  );
}

/** Whether the private cloud copy of this EPUB exists. null = unknown. */
export async function epubCloudCopyExists(uid: string, id: string): Promise<boolean | null> {
  const { getFirebase } = await import("./firebase");
  const fb = getFirebase();
  if (!fb) return null;
  const { getMetadata, ref } = await import("firebase/storage");
  try {
    await withDeadline(
      getMetadata(ref(fb.storage, storagePath(uid, id, "book.json"))),
      15_000,
      "timeout",
    );
    return true;
  } catch (err) {
    return (err as { code?: string }).code === "storage/object-not-found" ? false : null;
  }
}

async function downloadLegacyEpubBook(uid: string, id: string): Promise<Book | null> {
  const { getFirebase } = await import("./firebase");
  const fb = getFirebase();
  if (!fb) return null;
  const { doc, getDoc } = await import("firebase/firestore");
  const metaSnap = await getDoc(doc(fb.db, ...metadataPath(uid, id)));
  if (!metaSnap.exists()) return null;
  const total = Number((metaSnap.data() as { chunks?: number }).chunks ?? 0);
  if (!total) return null;
  const parts = await Promise.all(
    Array.from({ length: total }, (_, i) =>
      getDoc(doc(fb.db, "users", uid, "epubFiles", id, "chunks", String(i))),
    ),
  );
  const json = parts.reduce((text, part) => {
    if (!part.exists()) throw new Error("Uma parte do EPUB legado não está disponível.");
    return text + ((part.data() as { data?: string }).data ?? "");
  }, "");
  return JSON.parse(json) as Book;
}

export interface CloudProgress {
  /** Which copy is coming down: the ready-to-read book or its original file. */
  file: "book" | "source";
  loaded: number;
  /** Total bytes when the server says it (0 = unknown). */
  total: number;
}

export async function downloadEpubBookFromCloud(
  uid: string,
  id: string,
  onProgress?: (p: CloudProgress) => void,
): Promise<Book | null> {
  const cached = memoryBooks.get(id);
  if (cached) return cached;
  const { getFirebase } = await import("./firebase");
  const fb = getFirebase();
  if (!fb) return null;
  let lastError: unknown = null;
  // 1. The ready-to-read copy (same chapters, highlights stay in place).
  try {
    const bytes = await fetchStorageFile(storagePath(uid, id, "book.json"), (loaded, total) =>
      onProgress?.({ file: "book", loaded, total }),
    );
    const book = JSON.parse(new TextDecoder().decode(bytes)) as Book;
    memoryBooks.set(id, book);
    return book;
  } catch (err) {
    lastError = err;
    console.warn("[epub] parsed copy unavailable", err);
  }
  // 2. A few older/mobile imports reached Storage with the original EPUB but
  // lost the derived JSON during an interrupted upload: rebuild from it.
  try {
    const source = await fetchStorageFile(storagePath(uid, id, "source.epub"), (loaded, total) =>
      onProgress?.({ file: "source", loaded, total }),
    );
    const { parseEpubFile } = await import("./epub-parser");
    const rebuilt = await parseEpubFile(
      new File([source], "livro-recuperado.epub", { type: "application/epub+zip" }),
    );
    const book = { ...rebuilt, id };
    memoryBooks.set(id, book);
    return book;
  } catch (err) {
    lastError = err;
    console.warn("[epub] source recovery failed", err);
  }
  // 3. Very old imports kept the book in Firestore chunks.
  try {
    const legacy = await withDeadline(downloadLegacyEpubBook(uid, id), 20_000, "stalled");
    if (legacy) return legacy;
  } catch (err) {
    console.warn("[epub] legacy cloud download failed", err);
  }
  if (lastError instanceof StalledError || (lastError as Error)?.message === "stalled") {
    throw new Error("network-stalled");
  }
  return null;
}

/** Removes the durable cloud copy. Local cache removal remains explicit. */
export async function deleteEpubBookFromCloud(uid: string, id: string): Promise<void> {
  const { getFirebase } = await import("./firebase");
  const fb = getFirebase();
  if (!fb) throw new Error("Firebase não está configurado neste ambiente.");
  const { deleteObject, ref } = await import("firebase/storage");
  const { collection, deleteDoc, doc, getDocs } = await import("firebase/firestore");

  const results = await Promise.allSettled([
    deleteObject(ref(fb.storage, storagePath(uid, id, "book.json"))),
    deleteObject(ref(fb.storage, storagePath(uid, id, "source.epub"))),
  ]);
  const meaningfulFailure = results.find(
    (result) =>
      result.status === "rejected" &&
      (result.reason as { code?: string })?.code !== "storage/object-not-found",
  );
  if (meaningfulFailure?.status === "rejected") throw meaningfulFailure.reason;

  const chunks = await getDocs(collection(fb.db, "users", uid, "epubFiles", id, "chunks"));
  await Promise.all(chunks.docs.map((chunk) => deleteDoc(chunk.ref)));
  await deleteDoc(doc(fb.db, ...metadataPath(uid, id)));
}
