/**
 * Comunidade de leitores: conversas abertas sobre os livros, qualquer que
 * seja a cópia (catálogo, EPUB ou PDF importado) — o livro é identificado
 * pela obra (ver works.ts), então todos caem na mesma conversa.
 *
 *   posts/{postId}
 *     { uid, name, photo, emoji, workKey, book { title, author, cover, slug },
 *       kind, text, spoiler, chapter, format, progress, pair, likes, replies,
 *       createdAt }
 *   posts/{postId}/likes/{uid}        uma curtida por leitor
 *   posts/{postId}/replies/{replyId}  respostas { uid, name, photo, emoji,
 *                                     text, createdAt }
 *   works/{workKey}                   a obra: título, capa, nº de conversas e
 *                                     a última atividade (para "Em alta")
 *   users/{uid}/communityReplies/{id} espelho das respostas (exclusão de conta)
 *   reports/{id}                      denúncias (só criação; leitura no console)
 *
 * Contas anônimas leem, mas só contas reais escrevem (ver firestore.rules).
 */
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  addDoc,
  type DocumentData,
  type Query,
  type QueryDocumentSnapshot,
  type Timestamp,
} from "firebase/firestore";
import type { User } from "firebase/auth";

import { getFirebase } from "./firebase";
import { withDeadline } from "./async-utils";
import { slugFor } from "./library";
import { workKey, workTitle } from "./works";

export const POST_MAX = 1500;
export const REPLY_MAX = 1000;
const WRITE_TIMEOUT_MS = 10000;

export type PostKind = "comentario" | "pergunta" | "recomendacao" | "trecho";

export const KIND_LABEL: Record<PostKind, string> = {
  comentario: "Comentário",
  pergunta: "Pergunta",
  recomendacao: "Recomendação",
  trecho: "Trecho",
};

export interface CommunityBook {
  title: string;
  author: string;
  cover: string | null;
  slug: string;
}

export interface CommunityPost {
  id: string;
  uid: string;
  name: string;
  photo: string | null;
  emoji: string | null;
  workKey: string;
  book: CommunityBook;
  kind: PostKind;
  text: string;
  spoiler: boolean;
  /** "Cap. 3", "p. 120"… where the reader was. */
  chapter: string | null;
  /** How they are reading it: EPUB, PDF, ONLINE (catálogo)… */
  format: string | null;
  /** 0–100, when they chose to show it. */
  progress: number | null;
  /** For a recommendation: "se gostou deste, leia…". */
  pair: { title: string; author: string; slug: string } | null;
  likes: number;
  replies: number;
  createdAt: number;
}

export interface CommunityReply {
  id: string;
  uid: string;
  name: string;
  photo: string | null;
  emoji: string | null;
  text: string;
  createdAt: number;
}

export interface CommunityWork {
  key: string;
  title: string;
  author: string;
  cover: string | null;
  slug: string;
  posts: number;
  lastAt: number;
  lastText: string;
  lastName: string;
}

const ms = (t: unknown) =>
  t && typeof (t as Timestamp).toMillis === "function" ? (t as Timestamp).toMillis() : Date.now();

function need() {
  const fb = getFirebase();
  if (!fb) throw new Error("A conta não está disponível neste ambiente agora.");
  return fb;
}

const httpsOnly = (u: string | null | undefined, max = 500) =>
  u && /^https:\/\//.test(u) && u.length <= max ? u : null;

/** The book as the community shows it, from any copy of it. */
export function communityBook(b: {
  title: string;
  author?: string | null;
  cover?: string | null;
}): CommunityBook & { key: string } {
  const author = (b.author ?? "").trim().slice(0, 120);
  const title = workTitle(b.title, author).slice(0, 200);
  return {
    key: workKey(b.title, author),
    title,
    author,
    // Imported files keep their cover as a data URL — too big to share.
    cover: httpsOnly(b.cover),
    slug: slugFor(title, author).slice(0, 200),
  };
}

export interface Me {
  user: User;
  profile?: {
    displayName?: string | null;
    photoURL?: string | null;
    avatarEmoji?: string | null;
  } | null;
}

function identity({ user, profile }: Me) {
  return {
    uid: user.uid,
    name: (profile?.displayName || user.displayName || "Leitor").trim().slice(0, 60),
    photo: httpsOnly(profile?.photoURL ?? user.photoURL),
    emoji: profile?.avatarEmoji ? profile.avatarEmoji.slice(0, 16) : null,
  };
}

function toPost(d: QueryDocumentSnapshot<DocumentData>): CommunityPost {
  const p = d.data();
  return {
    id: d.id,
    uid: String(p.uid ?? ""),
    name: String(p.name ?? "Leitor"),
    photo: (p.photo as string | null) ?? null,
    emoji: (p.emoji as string | null) ?? null,
    workKey: String(p.workKey ?? ""),
    book: p.book as CommunityBook,
    kind: (p.kind as PostKind) ?? "comentario",
    text: String(p.text ?? ""),
    spoiler: !!p.spoiler,
    chapter: (p.chapter as string | null) ?? null,
    format: (p.format as string | null) ?? null,
    progress: typeof p.progress === "number" ? p.progress : null,
    pair: (p.pair as CommunityPost["pair"]) ?? null,
    likes: Math.max(0, Number(p.likes ?? 0)),
    replies: Math.max(0, Number(p.replies ?? 0)),
    createdAt: ms(p.createdAt),
  };
}

/**
 * Listens to a query that needs a composite index; until the index is
 * deployed (or while it builds), falls back to the same filter without the
 * ordering and sorts on the device, so the screen still fills in.
 */
function listenPosts(
  primary: Query<DocumentData>,
  fallback: Query<DocumentData> | null,
  cb: (posts: CommunityPost[]) => void,
  onError?: () => void,
): () => void {
  let stop = () => {};
  const emit = (docs: QueryDocumentSnapshot<DocumentData>[]) =>
    cb(docs.map(toPost).sort((a, b) => b.createdAt - a.createdAt));
  stop = onSnapshot(
    primary,
    (snap) => emit(snap.docs),
    (err) => {
      if (fallback && (err as { code?: string }).code === "failed-precondition") {
        stop = onSnapshot(
          fallback,
          (snap) => emit(snap.docs),
          () => onError?.(),
        );
      } else {
        console.warn("[community] listen failed", err);
        onError?.();
      }
    },
  );
  return () => stop();
}

/** Everything, newest first. */
export function subscribeFeed(
  cb: (posts: CommunityPost[]) => void,
  onError?: () => void,
  max = 60,
): () => void {
  const fb = getFirebase();
  if (!fb) {
    cb([]);
    return () => {};
  }
  const col = collection(fb.db, "posts");
  return listenPosts(query(col, orderBy("createdAt", "desc"), limit(max)), null, cb, onError);
}

/** The conversation about one book. */
export function subscribeWorkPosts(
  key: string,
  cb: (posts: CommunityPost[]) => void,
  onError?: () => void,
): () => void {
  const fb = getFirebase();
  if (!fb) {
    cb([]);
    return () => {};
  }
  const col = collection(fb.db, "posts");
  return listenPosts(
    query(col, where("workKey", "==", key), orderBy("createdAt", "desc"), limit(150)),
    query(col, where("workKey", "==", key), limit(150)),
    cb,
    onError,
  );
}

/** "Se gostou de X, leia Y" from every reader. */
export function subscribeRecommendations(
  cb: (posts: CommunityPost[]) => void,
  onError?: () => void,
): () => void {
  const fb = getFirebase();
  if (!fb) {
    cb([]);
    return () => {};
  }
  const col = collection(fb.db, "posts");
  return listenPosts(
    query(col, where("kind", "==", "recomendacao"), orderBy("createdAt", "desc"), limit(60)),
    query(col, where("kind", "==", "recomendacao"), limit(60)),
    cb,
    onError,
  );
}

/** Books with the liveliest conversations, most recent activity first. */
export function subscribeTrendingWorks(
  cb: (works: CommunityWork[]) => void,
  onError?: () => void,
): () => void {
  const fb = getFirebase();
  if (!fb) {
    cb([]);
    return () => {};
  }
  return onSnapshot(
    query(collection(fb.db, "works"), orderBy("lastAt", "desc"), limit(30)),
    (snap) =>
      cb(
        snap.docs
          .map((d) => {
            const w = d.data();
            return {
              key: d.id,
              title: String(w.title ?? ""),
              author: String(w.author ?? ""),
              cover: (w.cover as string | null) ?? null,
              slug: String(w.slug ?? ""),
              posts: Math.max(0, Number(w.posts ?? 0)),
              lastAt: ms(w.lastAt),
              lastText: String(w.lastText ?? ""),
              lastName: String(w.lastName ?? ""),
            };
          })
          .filter((w) => w.posts > 0),
      ),
    (err) => {
      console.warn("[community] works failed", err);
      onError?.();
    },
  );
}

/** One book's community doc (title, cover, count), or null before any post. */
export function subscribeWork(key: string, cb: (work: CommunityWork | null) => void): () => void {
  const fb = getFirebase();
  if (!fb) {
    cb(null);
    return () => {};
  }
  return onSnapshot(
    doc(fb.db, "works", key),
    (snap) => {
      const w = snap.data();
      cb(
        w
          ? {
              key,
              title: String(w.title ?? ""),
              author: String(w.author ?? ""),
              cover: (w.cover as string | null) ?? null,
              slug: String(w.slug ?? ""),
              posts: Math.max(0, Number(w.posts ?? 0)),
              lastAt: ms(w.lastAt),
              lastText: String(w.lastText ?? ""),
              lastName: String(w.lastName ?? ""),
            }
          : null,
      );
    },
    () => cb(null),
  );
}

export interface NewPost {
  book: { title: string; author?: string | null; cover?: string | null };
  kind: PostKind;
  text: string;
  spoiler: boolean;
  chapter?: string | null;
  format?: string | null;
  progress?: number | null;
  pair?: { title: string; author?: string | null } | null;
}

export async function createPost(me: Me, input: NewPost): Promise<string> {
  const fb = need();
  const text = input.text.trim().slice(0, POST_MAX);
  if (!text) throw new Error("Escreva alguma coisa antes de publicar.");
  const b = communityBook(input.book);
  const who = identity(me);
  const pair =
    input.kind === "recomendacao" && input.pair?.title.trim()
      ? (() => {
          const p = communityBook({ title: input.pair.title.trim(), author: input.pair.author });
          return { title: p.title, author: p.author, slug: p.slug };
        })()
      : null;
  const ref = doc(collection(fb.db, "posts"));
  const batch = writeBatch(fb.db);
  batch.set(ref, {
    ...who,
    workKey: b.key,
    book: { title: b.title, author: b.author, cover: b.cover, slug: b.slug },
    kind: input.kind,
    text,
    spoiler: !!input.spoiler,
    chapter: input.chapter?.trim().slice(0, 80) || null,
    format: input.format?.slice(0, 12) || null,
    progress:
      typeof input.progress === "number"
        ? Math.max(0, Math.min(100, Math.round(input.progress)))
        : null,
    pair,
    likes: 0,
    replies: 0,
    createdAt: serverTimestamp(),
  });
  batch.set(
    doc(fb.db, "works", b.key),
    {
      title: b.title,
      author: b.author,
      slug: b.slug,
      ...(b.cover ? { cover: b.cover } : {}),
      posts: increment(1),
      lastAt: serverTimestamp(),
      lastText: input.spoiler ? "" : text.slice(0, 140),
      lastName: who.name,
    },
    { merge: true },
  );
  await withDeadline(
    batch.commit(),
    WRITE_TIMEOUT_MS,
    "Não foi possível publicar agora. Tente novamente.",
  );
  return ref.id;
}

export async function deletePost(post: CommunityPost): Promise<void> {
  const fb = need();
  const batch = writeBatch(fb.db);
  batch.delete(doc(fb.db, "posts", post.id));
  batch.update(doc(fb.db, "works", post.workKey), { posts: increment(-1) });
  try {
    await withDeadline(batch.commit(), WRITE_TIMEOUT_MS, "Não foi possível apagar agora.");
  } catch {
    // The book's counter may be out of step (or gone): the post still goes.
    await withDeadline(
      deleteDoc(doc(fb.db, "posts", post.id)),
      WRITE_TIMEOUT_MS,
      "Não foi possível apagar agora.",
    );
  }
}

/** Who liked one post (doc id = uid). */
export function subscribeLikedByMe(
  postIds: string[],
  uid: string,
  cb: (liked: Set<string>) => void,
): () => void {
  const fb = getFirebase();
  if (!fb || !postIds.length) {
    cb(new Set());
    return () => {};
  }
  const liked = new Set<string>();
  const stops = postIds.map((id) =>
    onSnapshot(
      doc(fb.db, "posts", id, "likes", uid),
      (snap) => {
        if (snap.exists()) liked.add(id);
        else liked.delete(id);
        cb(new Set(liked));
      },
      () => {},
    ),
  );
  return () => stops.forEach((s) => s());
}

export async function setLike(postId: string, uid: string, like: boolean): Promise<void> {
  const fb = need();
  const batch = writeBatch(fb.db);
  const ref = doc(fb.db, "posts", postId, "likes", uid);
  if (like) batch.set(ref, { createdAt: serverTimestamp() });
  else batch.delete(ref);
  batch.update(doc(fb.db, "posts", postId), { likes: increment(like ? 1 : -1) });
  await withDeadline(batch.commit(), WRITE_TIMEOUT_MS, "Não foi possível curtir agora.");
}

export function subscribeReplies(
  postId: string,
  cb: (replies: CommunityReply[]) => void,
): () => void {
  const fb = getFirebase();
  if (!fb) {
    cb([]);
    return () => {};
  }
  return onSnapshot(
    query(collection(fb.db, "posts", postId, "replies"), orderBy("createdAt", "asc"), limit(200)),
    (snap) =>
      cb(
        snap.docs.map((d) => {
          const r = d.data();
          return {
            id: d.id,
            uid: String(r.uid ?? ""),
            name: String(r.name ?? "Leitor"),
            photo: (r.photo as string | null) ?? null,
            emoji: (r.emoji as string | null) ?? null,
            text: String(r.text ?? ""),
            createdAt: ms(r.createdAt),
          };
        }),
      ),
    () => cb([]),
  );
}

export async function addReply(me: Me, postId: string, text: string): Promise<void> {
  const fb = need();
  const clean = text.trim().slice(0, REPLY_MAX);
  if (!clean) return;
  const ref = doc(collection(fb.db, "posts", postId, "replies"));
  const batch = writeBatch(fb.db);
  batch.set(ref, { ...identity(me), text: clean, createdAt: serverTimestamp() });
  batch.update(doc(fb.db, "posts", postId), { replies: increment(1) });
  await withDeadline(batch.commit(), WRITE_TIMEOUT_MS, "Não foi possível responder agora.");
  // Mirror so account deletion finds this reply without a collection-group query.
  void setDoc(doc(fb.db, "users", me.user.uid, "communityReplies", ref.id), { postId }).catch(
    () => {},
  );
}

export async function deleteReply(postId: string, reply: CommunityReply): Promise<void> {
  const fb = need();
  const batch = writeBatch(fb.db);
  batch.delete(doc(fb.db, "posts", postId, "replies", reply.id));
  batch.update(doc(fb.db, "posts", postId), { replies: increment(-1) });
  try {
    await withDeadline(batch.commit(), WRITE_TIMEOUT_MS, "Não foi possível apagar agora.");
  } catch {
    // The post itself may already be gone.
    await withDeadline(
      deleteDoc(doc(fb.db, "posts", postId, "replies", reply.id)),
      WRITE_TIMEOUT_MS,
      "Não foi possível apagar agora.",
    );
  }
}

export async function reportPost(uid: string, postId: string, reason: string): Promise<void> {
  const fb = need();
  await withDeadline(
    addDoc(collection(fb.db, "reports"), {
      by: uid,
      postId: postId.slice(0, 40),
      reason: reason.slice(0, 200),
      createdAt: serverTimestamp(),
    }),
    WRITE_TIMEOUT_MS,
    "Não foi possível enviar a denúncia agora.",
  );
}

/* Posts this reader hid (after reporting) stay hidden on this device. */
const HIDDEN_KEY = "bookverse:community-hidden";
export function hiddenPosts(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}
export function hidePost(id: string) {
  try {
    const s = hiddenPosts();
    s.add(id);
    localStorage.setItem(HIDDEN_KEY, JSON.stringify([...s].slice(-300)));
  } catch {
    // private mode
  }
}

/**
 * Account deletion: this reader's posts (and their counts on the books)
 * and replies. Likes on others' posts are removed with each post's own
 * likes when those are deleted; ours are left anonymous (doc id only).
 */
export async function forgetMeInCommunity(uid: string): Promise<void> {
  const fb = getFirebase();
  if (!fb) return;
  const mine = await getDocs(
    query(collection(fb.db, "posts"), where("uid", "==", uid), limit(500)),
  ).catch(() => null);
  for (const d of mine?.docs ?? []) await deletePost(toPost(d)).catch(() => {});
  const replies = await getDocs(collection(fb.db, "users", uid, "communityReplies")).catch(
    () => null,
  );
  for (const r of replies?.docs ?? []) {
    const postId = String(r.data().postId ?? "");
    if (postId)
      await deleteReply(postId, {
        id: r.id,
        uid,
        name: "",
        photo: null,
        emoji: null,
        text: "",
        createdAt: 0,
      }).catch(() => {});
    await deleteDoc(r.ref).catch(() => {});
  }
}
