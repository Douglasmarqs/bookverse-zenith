/**
 * The account side of leaving the old address: sends what this browser still
 * owes to the cloud, and says which books only exist on this device.
 */
import { collection, getDocs, waitForPendingWrites } from "firebase/firestore";

import type { BookRef } from "./address-move";
import { withFallback } from "./async-utils";
import { ensureBookInCloud } from "./cloud-heal";
import { getFirebase } from "./firebase";
import { flushPendingProgress } from "./reader-store";

async function inCloud(uid: string, b: BookRef): Promise<boolean> {
  const exists =
    b.store === "epub"
      ? await (await import("./epub-store")).epubCloudCopyExists(uid, b.id)
      : await (await import("./pdf-store")).pdfCloudCopyExists(uid, b.id);
  return exists === true;
}

/** Books of this device that the account doesn't have after syncing. */
export async function syncAccount(uid: string, books: BookRef[]): Promise<BookRef[]> {
  await flushPendingProgress();
  const fb = getFirebase();
  if (fb) await withFallback(waitForPendingWrites(fb.db), 8000, undefined);
  if (!fb || !books.length) return books;

  const shelf = await withFallback(
    getDocs(collection(fb.db, "users", uid, "library")).then(
      (s) => new Set(s.docs.map((d) => d.get("readerId") as string | undefined)),
    ),
    10_000,
    new Set<string | undefined>(),
  );
  const missing: BookRef[] = [];
  for (const b of books) {
    if (await inCloud(uid, b)) continue;
    // On the account's shelf, but its upload never finished: finish it.
    if (shelf.has(b.id)) {
      await ensureBookInCloud(uid, b.id);
      if (await inCloud(uid, b)) continue;
    }
    missing.push(b);
  }
  return missing;
}

/** Puts books that were only on this device in the reader's own account. */
export async function saveToAccount(
  uid: string,
  books: BookRef[],
  onProgress: (done: number) => void,
): Promise<void> {
  const [{ addToLibrary }, epub, pdf] = await Promise.all([
    import("./library"),
    import("./epub-store"),
    import("./pdf-store"),
  ]);
  for (const [i, b] of books.entries()) {
    if (b.store === "epub") {
      const book = await epub.getEpubBook(b.id);
      if (book) {
        await epub.uploadParsedEpubBook(uid, book);
        await addToLibrary(
          uid,
          {
            title: book.title,
            author: book.author,
            cover: book.cover ?? null,
            readerId: book.id,
            language: book.language ?? null,
          },
          "lendo",
        );
      }
    } else {
      const book = await pdf.getPdfBook(b.id);
      if (book) {
        await pdf.uploadPdfBookToCloud(uid, book);
        await addToLibrary(
          uid,
          { title: book.title, author: book.author, cover: book.cover ?? null, readerId: book.id },
          "lendo",
        );
      }
    }
    if (!(await inCloud(uid, b))) throw new Error("not in the cloud yet");
    onProgress(i + 1);
  }
}
