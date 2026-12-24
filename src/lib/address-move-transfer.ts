/**
 * The browser side of the move (see address-move.ts): reads what this device
 * has, and hands it from the old address to the new one with postMessage,
 * one book at a time, each confirmed before the next. Both sides check the
 * other's exact origin. Books already there are never overwritten.
 */
import {
  LEGACY_ORIGIN,
  MOVED_KEY,
  MOVE_PATH,
  NEW_ORIGIN,
  hasGuestProgress,
  mergeSetting,
  parseToNew,
  readMoved,
  travels,
  type BookRef,
  type StoreName,
  type ToNew,
  type ToOld,
} from "./address-move";

/** Same names and shape as epub-store.ts and pdf-store.ts. */
const DB: Record<StoreName, string> = { epub: "bookverse-epub", pdf: "bookverse-pdf" };
const STORE = "books";

function open(store: StoreName): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB[store], 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) {
        req.result.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function inStore<T>(
  store: StoreName,
  mode: IDBTransactionMode,
  run: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await open(store);
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = run(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** Every book file kept in this browser. */
export async function localBooks(): Promise<BookRef[]> {
  const out: BookRef[] = [];
  for (const store of ["epub", "pdf"] as const) {
    const ids = await inStore(store, "readonly", (s) => s.getAllKeys());
    for (const id of ids) if (typeof id === "string") out.push({ store, id });
  }
  return out;
}

export function movedAlready() {
  return readMoved(localStorage.getItem(MOVED_KEY));
}

export function guestHasProgress(): boolean {
  return hasGuestProgress(Object.keys(localStorage));
}

function rememberMoved(ids: string[]) {
  const before = movedAlready();
  localStorage.setItem(
    MOVED_KEY,
    JSON.stringify({ books: [...new Set([...before.books, ...ids])], progress: true }),
  );
}

/** Is the new address up from here? (Offline, nobody is sent anywhere.) */
export async function newAddressAnswers(): Promise<boolean> {
  if (!navigator.onLine) return false;
  try {
    await fetch(`${NEW_ORIGIN}/robots.txt`, {
      mode: "no-cors",
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------ old address ------------------------------ */

/**
 * Opens the new address and hands everything over. Call it straight from a
 * tap (browsers only open windows then). Rejects if the other window can't
 * talk to this one, closes, or can't store a book; nothing is lost, it can
 * be tried again.
 */
export function sendEverything(
  books: BookRef[],
  onProgress: (done: number) => void,
): Promise<void> {
  const child = window.open(`${NEW_ORIGIN}${MOVE_PATH}`, "bookverse-mudanca");
  if (!child) return Promise.reject(new Error("blocked"));

  return new Promise<void>((resolve, reject) => {
    let answered: ((ok: boolean) => void) | null = null;
    let started = false;
    let alive = Date.now();

    const watch = setInterval(() => {
      if (child.closed) finish(new Error("closed"));
      else if (Date.now() - alive > (started ? 60_000 : 25_000)) finish(new Error("timeout"));
    }, 500);
    const finish = (err?: Error) => {
      clearInterval(watch);
      window.removeEventListener("message", onMessage);
      if (err) reject(err);
      else resolve();
    };
    const send = (m: ToNew) =>
      new Promise<void>((ok, no) => {
        answered = (good) => {
          answered = null;
          if (good) ok();
          else no(new Error("refused"));
        };
        child.postMessage(m, NEW_ORIGIN);
      });

    async function run() {
      const entries = Object.keys(localStorage)
        .filter(travels)
        .map((k): [string, string] => [k, localStorage.getItem(k) ?? ""]);
      await send({ type: "bookverse-move:settings", entries });
      for (const [i, b] of books.entries()) {
        const record = (await inStore(b.store, "readonly", (s) => s.get(b.id))) as
          { id: string } | undefined;
        if (record) {
          await send({
            type: "bookverse-move:book",
            store: b.store,
            record,
            n: i + 1,
            of: books.length,
          });
        }
        onProgress(i + 1);
      }
      await send({ type: "bookverse-move:end" });
      rememberMoved(books.map((b) => b.id));
    }

    const onMessage = (e: MessageEvent<ToOld>) => {
      if (e.origin !== NEW_ORIGIN || e.source !== child) return;
      alive = Date.now();
      if (e.data?.type === "bookverse-move:ready" && !started) {
        started = true;
        run().then(() => finish(), finish);
      } else if (e.data?.type === "bookverse-move:ok") answered?.(true);
      else if (e.data?.type === "bookverse-move:fail") answered?.(false);
    };
    window.addEventListener("message", onMessage);
  });
}

/* ------------------------------ new address ------------------------------ */

async function saveBook(store: StoreName, record: { id: string }) {
  const there = await inStore(store, "readonly", (s) => s.getKey(record.id));
  if (there === undefined) await inStore(store, "readwrite", (s) => s.put(record));
}

function saveSettings(entries: [string, string][]) {
  for (const [key, value] of entries) {
    const next = mergeSetting(key, localStorage.getItem(key), value);
    if (next !== null) localStorage.setItem(key, next);
  }
}

/** Receives from the window that opened this one, if it is the old address. */
export function receiveEverything(on: {
  progress: (n: number, of: number) => void;
  done: () => void;
  failed: () => void;
}): () => void {
  const from = window.opener as Window | null;
  if (!from) {
    on.failed();
    return () => {};
  }
  let started = false;
  const reply = (m: ToOld) => from.postMessage(m, LEGACY_ORIGIN);
  const onMessage = async (e: MessageEvent) => {
    if (e.origin !== LEGACY_ORIGIN || e.source !== from) return;
    const m = parseToNew(e.data);
    if (!m) return;
    started = true;
    try {
      if (m.type === "bookverse-move:settings") saveSettings(m.entries);
      else if (m.type === "bookverse-move:book") {
        on.progress(m.n, m.of);
        await saveBook(m.store, m.record);
      }
      reply({ type: "bookverse-move:ok" });
      if (m.type === "bookverse-move:end") on.done();
    } catch (err) {
      console.warn("[move] could not keep it", err);
      reply({ type: "bookverse-move:fail" });
      on.failed();
    }
  };
  window.addEventListener("message", onMessage);
  // Says "ready" until the other side starts: it may still be loading.
  const hello = setInterval(() => {
    if (started) clearInterval(hello);
    else reply({ type: "bookverse-move:ready" });
  }, 400);
  const giveUp = setTimeout(() => {
    if (!started) on.failed();
  }, 20_000);
  return () => {
    clearInterval(hello);
    clearTimeout(giveUp);
    window.removeEventListener("message", onMessage);
  };
}
