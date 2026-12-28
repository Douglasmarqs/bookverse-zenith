/**
 * Personal books on every device.
 *
 * A personal EPUB/PDF lives in two places: the private cloud copy (Storage)
 * and the account's shelf entry (Firestore). Both are needed for the book
 * to show up — and open — on the reader's other devices and browsers (on
 * iPhone, the home-screen app and Safari don't even share storage).
 *
 * Either can be missing: the upload after an import was interrupted (common
 * on phones), the book was imported before signing in, or the shelf write
 * failed. This module repairs that quietly, from the device that has the
 * book, whenever the account is signed in.
 *
 * Removing a book from the shelf on another device must stick, so a book
 * whose cloud copy was already shelved once (`shelved: true`) is never put
 * back by a device that still has it.
 */
import { epubCloudCopyExists, getEpubBook, uploadParsedEpubBook } from "./epub-store";
import { getPdfBook, pdfCloudCopyExists, uploadPdfBookToCloud } from "./pdf-store";

const checked = new Set<string>();
const SESSION_KEY = "bookverse:cloud-checked";

const keyOf = (uid: string, id: string) => `${uid}:${id}`;

function seen(key: string): boolean {
  if (checked.has(key)) return true;
  try {
    const list = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "[]") as string[];
    if (list.includes(key)) return true;
  } catch {
    // storage unavailable
  }
  return false;
}

function remember(key: string) {
  checked.add(key);
  try {
    const list = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "[]") as string[];
    sessionStorage.setItem(SESSION_KEY, JSON.stringify([...list, key].slice(-300)));
  } catch {
    // storage unavailable
  }
}

export interface ShelfMeta {
  title: string;
  author: string;
  cover?: string | null;
  language?: string | null;
}

function metaCollection(readerId: string) {
  return readerId.startsWith("pdf-") ? "pdfFiles" : "epubFiles";
}

/** Has the account's shelf got an entry that opens this book? null = unknown. */
async function shelfHasReader(uid: string, readerId: string): Promise<boolean | null> {
  const { getFirebase } = await import("./firebase");
  const fb = getFirebase();
  if (!fb) return null;
  const { collection, getDocs, limit, query, where } = await import("firebase/firestore");
  const { withDeadline } = await import("./async-utils");
  try {
    const snap = await withDeadline(
      getDocs(
        query(
          collection(fb.db, "users", uid, "library"),
          where("readerId", "==", readerId),
          limit(1),
        ),
      ),
      12_000,
      "timeout",
    );
    return !snap.empty;
  } catch {
    return null;
  }
}

/** What the cloud index says about this book's shelf entry. */
async function readSyncState(
  uid: string,
  readerId: string,
): Promise<{ shelved: boolean; syncVersion: number } | null> {
  const { getFirebase } = await import("./firebase");
  const fb = getFirebase();
  if (!fb) return null;
  const { doc, getDoc } = await import("firebase/firestore");
  const { withDeadline } = await import("./async-utils");
  try {
    const snap = await withDeadline(
      getDoc(doc(fb.db, "users", uid, metaCollection(readerId), readerId)),
      12_000,
      "timeout",
    );
    const data = snap.exists() ? snap.data() : {};
    return { shelved: data.shelved === true, syncVersion: Number(data.syncVersion ?? 0) };
  } catch {
    return null;
  }
}

/** Notes that this book has had its shelf entry, so a removal sticks. */
async function markShelved(uid: string, readerId: string): Promise<void> {
  const { getFirebase } = await import("./firebase");
  const fb = getFirebase();
  if (!fb) return;
  const { doc, setDoc } = await import("firebase/firestore");
  await setDoc(
    doc(fb.db, "users", uid, metaCollection(readerId), readerId),
    { shelved: true },
    { merge: true },
  );
}

/**
 * Puts a personal book on the account's shelf (once) and records it, so it
 * appears in the library on every device. Status follows the reading: a
 * book already started here is "lendo".
 */
export async function shelvePersonalBook(
  uid: string,
  readerId: string,
  meta: ShelfMeta,
  status?: "lendo" | "quero-ler",
): Promise<void> {
  const [{ addToLibrary }, { loadProgressLocal }] = await Promise.all([
    import("./library"),
    import("./reader-store"),
  ]);
  await addToLibrary(
    uid,
    {
      title: meta.title,
      author: meta.author,
      cover: meta.cover ?? null,
      readerId,
      language: meta.language ?? null,
    },
    status ?? (loadProgressLocal(readerId) ? "lendo" : "quero-ler"),
  );
  await markShelved(uid, readerId);
}

/** Makes sure the cloud has this book — and the shelf shows it —
 * uploading it from this device if not. Safe to call often: checks once
 * per book per account per session. */
export async function ensureBookInCloud(uid: string, readerId: string): Promise<void> {
  const key = keyOf(uid, readerId);
  if (!uid || seen(key)) return;
  const isEpub = readerId.startsWith("epub-");
  const isPdf = readerId.startsWith("pdf-");
  if (!isEpub && !isPdf) return;
  checked.add(key);
  try {
    const exists = isEpub
      ? await epubCloudCopyExists(uid, readerId)
      : await pdfCloudCopyExists(uid, readerId);
    if (exists === null) {
      checked.delete(key); // unknown (offline…): try again later
      return;
    }
    if (!exists) {
      let meta: ShelfMeta;
      if (isEpub) {
        const book = await getEpubBook(readerId);
        if (!book) return remember(key); // nothing here to send
        await uploadParsedEpubBook(uid, book);
        meta = shelfMetaOf(book);
      } else {
        const pdf = await getPdfBook(readerId);
        if (!pdf) return remember(key);
        await uploadPdfBookToCloud(uid, pdf);
        meta = shelfMetaOf(pdf);
      }
      // Never reached the cloud before, so it was never on the shelf
      // either (or the shelf entry can't open it anywhere else).
      const onShelf = await shelfHasReader(uid, readerId);
      if (onShelf) await markShelved(uid, readerId);
      else await shelvePersonalBook(uid, readerId, meta);
      return remember(key);
    }
    // In the cloud: make sure it was shelved once.
    const state = await readSyncState(uid, readerId);
    if (state === null) {
      checked.delete(key);
      return;
    }
    if (!state.shelved) {
      const onShelf = await shelfHasReader(uid, readerId);
      if (onShelf === null) {
        checked.delete(key);
        return;
      }
      if (onShelf) await markShelved(uid, readerId);
      // Uploaded by this version (whose shelf write then failed): shelve
      // it now. Older uploads without a shelf entry were most likely
      // removed on purpose — leave them be.
      else if (state.syncVersion >= 2) {
        const book = isEpub ? await getEpubBook(readerId) : await getPdfBook(readerId);
        if (book) await shelvePersonalBook(uid, readerId, shelfMetaOf(book));
      }
    }
    remember(key);
  } catch (err) {
    checked.delete(key);
    console.warn("[cloud-heal]", readerId, err);
  }
}

function shelfMetaOf(book: {
  title: string;
  author: string;
  cover?: string | null;
  language?: string | null;
}): ShelfMeta {
  return {
    title: book.title,
    author: book.author,
    cover: book.cover ?? null,
    language: book.language ?? null,
  };
}

/** One at a time, in the background, for a list of books. */
export async function ensureBooksInCloud(uid: string, readerIds: string[]): Promise<void> {
  for (const id of readerIds) await ensureBookInCloud(uid, id);
}

/** Forgets the "already checked" marks, so the next pass looks again
 * (after a failed upload is retried by hand, or the network is back). */
export function recheckBook(uid: string, readerId: string) {
  const key = keyOf(uid, readerId);
  checked.delete(key);
  try {
    const list = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "[]") as string[];
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(list.filter((k) => k !== key)));
  } catch {
    // storage unavailable
  }
}

/** Marks a book as being sent right now (by the import queue), so the
 * background pass doesn't send it a second time in parallel. */
export function claimBook(uid: string, readerId: string) {
  checked.add(keyOf(uid, readerId));
}

/** Marks a book as fully synced (cloud copy + shelf). */
export function settleBook(uid: string, readerId: string) {
  remember(keyOf(uid, readerId));
}

/**
 * Runs in the background for the whole app: whenever a signed-in account
 * is present (and again when the connection comes back), every personal
 * book kept on this device is checked and, if needed, sent to the account
 * and put on its shelf. Returns a stop function.
 */
export function startCloudSync(): () => void {
  let uid: string | null = null;
  let running = false;
  let again = false;
  let stopped = false;

  const pass = async () => {
    if (!uid || stopped) return;
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      const { listDeviceBooks } = await import("./device-books");
      const ids = listDeviceBooks()
        .map((b) => b.id)
        .filter((id) => id.startsWith("epub-") || id.startsWith("pdf-"));
      for (const id of ids) {
        if (stopped || !uid) break;
        await ensureBookInCloud(uid, id);
      }
    } finally {
      running = false;
      if (again && !stopped) {
        again = false;
        void pass();
      }
    }
  };

  let unsub: () => void = () => {};
  void import("./firebase").then(({ subscribeAuth }) => {
    if (stopped) return;
    unsub = subscribeAuth((user) => {
      uid = user && !user.isAnonymous ? user.uid : null;
      if (uid) void pass();
    });
  });
  const onOnline = () => void pass();
  window.addEventListener("online", onOnline);
  return () => {
    stopped = true;
    unsub();
    window.removeEventListener("online", onOnline);
  };
}
