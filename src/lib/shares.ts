/**
 * Indicações: a book one reader recommends to others, with its own little
 * conversation.
 *
 *   shares/{shareId}
 *     { by, byName, book { title, author, cover, slug, source?, id? },
 *       note, participants: [uid…], names: { uid: name }, createdAt, lastAt }
 *   shares/{shareId}/comments/{commentId}
 *     { uid, name, photo?, text, parentId (null = top level), createdAt }
 *
 * The link /indicacao/{shareId} is the invitation: whoever opens it signed
 * in can join (the id is random and only travels in that link). Only
 * participants read the conversation, write in it, or list the share; each
 * person deletes only their own comments (see firestore.rules).
 */
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type Timestamp,
} from "firebase/firestore";
import type { User } from "firebase/auth";

import { getFirebase } from "./firebase";

export const COMMENT_MAX = 1000;
export const NOTE_MAX = 280;
export const MAX_PARTICIPANTS = 20;

export interface SharedBook {
  title: string;
  author: string;
  cover: string | null;
  slug: string;
  source?: string | null;
  id?: string | null;
}

export interface Share {
  id: string;
  by: string;
  byName: string;
  book: SharedBook;
  note: string;
  participants: string[];
  names: Record<string, string>;
  createdAt: number;
  lastAt: number;
  /** False while one of our own writes (e.g. joining) awaits the server. */
  confirmed?: boolean;
}

export interface ShareComment {
  id: string;
  uid: string;
  name: string;
  photo: string | null;
  text: string;
  parentId: string | null;
  createdAt: number;
}

const ms = (t: unknown) =>
  t && typeof (t as Timestamp).toMillis === "function" ? (t as Timestamp).toMillis() : Date.now();

function nameOf(user: User) {
  return (user.displayName || "Leitor").slice(0, 60);
}

function need() {
  const fb = getFirebase();
  if (!fb) throw new Error("A conta não está disponível neste ambiente agora.");
  return fb;
}

function toShare(id: string, d: Record<string, unknown>): Share {
  return {
    id,
    by: String(d.by ?? ""),
    byName: String(d.byName ?? "Leitor"),
    book: d.book as SharedBook,
    note: String(d.note ?? ""),
    participants: (d.participants as string[]) ?? [],
    names: (d.names as Record<string, string>) ?? {},
    createdAt: ms(d.createdAt),
    lastAt: ms(d.lastAt ?? d.createdAt),
  };
}

/** Creates the recommendation and returns its link. */
export async function createShare(user: User, book: SharedBook, note: string): Promise<string> {
  const fb = need();
  const ref = await addDoc(collection(fb.db, "shares"), {
    by: user.uid,
    byName: nameOf(user),
    book: {
      title: book.title.slice(0, 200),
      author: book.author.slice(0, 120),
      cover: book.cover && /^https:\/\//.test(book.cover) ? book.cover.slice(0, 500) : null,
      slug: book.slug.slice(0, 200),
      source: book.source ?? null,
      id: book.id ?? null,
    },
    note: note.trim().slice(0, NOTE_MAX),
    participants: [user.uid],
    names: { [user.uid]: nameOf(user) },
    createdAt: serverTimestamp(),
    lastAt: serverTimestamp(),
  });
  return `${window.location.origin}/indicacao/${ref.id}`;
}

/** Live share; `null` when it doesn't exist (or isn't reachable). */
export function subscribeShare(
  shareId: string,
  cb: (share: Share | null, error?: unknown) => void,
): () => void {
  const fb = getFirebase();
  if (!fb) {
    cb(null);
    return () => {};
  }
  return onSnapshot(
    doc(fb.db, "shares", shareId),
    { includeMetadataChanges: true },
    (snap) =>
      cb(
        snap.exists()
          ? { ...toShare(snap.id, snap.data()), confirmed: !snap.metadata.hasPendingWrites }
          : null,
      ),
    (err) => cb(null, err),
  );
}

/** The recommendations this reader takes part in, newest first. */
export function subscribeMyShares(uid: string, cb: (shares: Share[]) => void): () => void {
  const fb = getFirebase();
  if (!fb) {
    cb([]);
    return () => {};
  }
  return onSnapshot(
    query(collection(fb.db, "shares"), where("participants", "array-contains", uid), limit(50)),
    (snap) => cb(snap.docs.map((d) => toShare(d.id, d.data())).sort((a, b) => b.lastAt - a.lastAt)),
    () => cb([]),
  );
}

export async function joinShare(user: User, shareId: string): Promise<void> {
  const fb = need();
  await updateDoc(doc(fb.db, "shares", shareId), {
    participants: arrayUnion(user.uid),
    [`names.${user.uid}`]: nameOf(user),
  });
}

export async function leaveShare(uid: string, shareId: string): Promise<void> {
  const fb = need();
  await updateDoc(doc(fb.db, "shares", shareId), {
    participants: arrayRemove(uid),
    [`names.${uid}`]: deleteField(),
  });
}

export function subscribeComments(
  shareId: string,
  cb: (comments: ShareComment[]) => void,
): () => void {
  const fb = getFirebase();
  if (!fb) {
    cb([]);
    return () => {};
  }
  return onSnapshot(
    query(
      collection(fb.db, "shares", shareId, "comments"),
      orderBy("createdAt", "asc"),
      limit(300),
    ),
    (snap) =>
      cb(
        snap.docs.map((d) => {
          const c = d.data();
          return {
            id: d.id,
            uid: String(c.uid ?? ""),
            name: String(c.name ?? "Leitor"),
            photo: (c.photo as string | null) ?? null,
            text: String(c.text ?? ""),
            parentId: (c.parentId as string | null) ?? null,
            createdAt: ms(c.createdAt),
          };
        }),
      ),
    () => cb([]),
  );
}

export async function addComment(
  user: User,
  shareId: string,
  text: string,
  parentId: string | null,
): Promise<void> {
  const fb = need();
  const clean = text.trim().slice(0, COMMENT_MAX);
  if (!clean) return;
  await addDoc(collection(fb.db, "shares", shareId, "comments"), {
    uid: user.uid,
    name: nameOf(user),
    photo: user.photoURL && /^https:\/\//.test(user.photoURL) ? user.photoURL.slice(0, 500) : null,
    text: clean,
    parentId,
    createdAt: serverTimestamp(),
  });
  // "Last activity", so the list puts lively conversations first.
  void updateDoc(doc(fb.db, "shares", shareId), { lastAt: serverTimestamp() }).catch(() => {});
}

export async function deleteComment(shareId: string, commentId: string): Promise<void> {
  const fb = need();
  await deleteDoc(doc(fb.db, "shares", shareId, "comments", commentId));
}

/** The person who created it can take the recommendation down. */
export async function deleteShare(shareId: string): Promise<void> {
  const fb = need();
  await deleteDoc(doc(fb.db, "shares", shareId));
}

/**
 * Account deletion: removes this reader's comments, leaves the
 * conversations they joined and deletes the ones they created (the
 * server then clears those conversations, see functions/src/shares.ts).
 */
export async function forgetMeInShares(uid: string): Promise<void> {
  const fb = getFirebase();
  if (!fb) return;
  const mine = await getDocs(
    query(collection(fb.db, "shares"), where("participants", "array-contains", uid), limit(200)),
  ).catch(() => null);
  for (const s of mine?.docs ?? []) {
    const own = await getDocs(
      query(collection(fb.db, "shares", s.id, "comments"), where("uid", "==", uid), limit(500)),
    ).catch(() => null);
    await Promise.all((own?.docs ?? []).map((d) => deleteDoc(d.ref).catch(() => {})));
    if (s.data().by === uid) await deleteDoc(s.ref).catch(() => {});
    else await leaveShare(uid, s.id).catch(() => {});
  }
}
