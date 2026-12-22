/**
 * "Baixar meus dados" (LGPD, art. 18: acesso e portabilidade). Reads
 * everything the account keeps in Firestore, straight from the browser
 * with the reader's own session (the security rules only let each person
 * read their own data), and turns it into one readable JSON file.
 *
 * The heavy book files themselves (EPUB/PDF) are not included: they are the
 * reader's own files and stay on their devices; the export lists them.
 */
import type { User } from "firebase/auth";

export const EXPORT_FORMAT_VERSION = 1;

type Plain = null | boolean | number | string | Plain[] | { [k: string]: Plain };

export interface RawDoc {
  id: string;
  data: Record<string, unknown>;
}

export interface RawExport {
  account: {
    uid: string;
    email: string | null;
    displayName: string | null;
    providers: string[];
    createdAt: string | null;
    lastSignInAt: string | null;
  };
  profile: Record<string, unknown> | null;
  library: RawDoc[];
  progress: RawDoc[];
  annotations: RawDoc[];
  diary: RawDoc[];
  goals: RawDoc[];
  preferences: RawDoc[];
  lumi: RawDoc[];
  importedFiles: { epub: RawDoc[]; pdf: RawDoc[] };
  reviews: RawDoc[];
  posts: RawDoc[];
  replies: RawDoc[];
  shares: RawDoc[];
  shareComments: RawDoc[];
  reminder: Record<string, unknown> | null;
}

/** Firestore values → JSON: Timestamps become ISO dates, the rest is kept. */
export function toPlain(value: unknown, depth = 0): Plain {
  if (depth > 20) return null;
  if (value === null || value === undefined) return null;
  if (typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (Array.isArray(value)) return value.map((v) => toPlain(v, depth + 1));
  if (typeof value === "object") {
    const v = value as Record<string, unknown> & { toDate?: () => Date };
    if (typeof v.toDate === "function") {
      try {
        return toPlain(v.toDate(), depth + 1);
      } catch {
        return null;
      }
    }
    // A Timestamp that lost its prototype (e.g. from the cache).
    if (typeof v.seconds === "number" && typeof v.nanoseconds === "number" && keysAre(v, 2)) {
      return new Date(v.seconds * 1000 + Math.floor(v.nanoseconds / 1e6)).toISOString();
    }
    // A DocumentReference: keep only where it points.
    if (typeof v.path === "string" && "firestore" in v) return v.path;
    const out: Record<string, Plain> = {};
    for (const k of Object.keys(v).sort()) {
      if (typeof v[k] === "function") continue;
      out[k] = toPlain(v[k], depth + 1);
    }
    return out;
  }
  return null;
}

function keysAre(v: object, n: number) {
  return Object.keys(v).length === n;
}

const docs = (list: RawDoc[]) =>
  [...list]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((d) => ({ id: d.id, ...(toPlain(d.data) as Record<string, Plain>) }));

/** Builds the file's content. Pure, so it can be tested without Firebase. */
export function buildDataExport(raw: RawExport, now = new Date()) {
  const reminder = raw.reminder ? (toPlain(raw.reminder) as Record<string, Plain>) : null;
  if (reminder && Array.isArray(reminder.tokens)) {
    // Device push tokens are secrets of the device, not reading data.
    reminder.tokens = `${reminder.tokens.length} aparelho(s) cadastrado(s)`;
  }
  return {
    formato: "bookverse-meus-dados",
    versao: EXPORT_FORMAT_VERSION,
    geradoEm: now.toISOString(),
    sobre:
      "Cópia dos dados da sua conta no BookVerse, lidos agora do banco de dados com a sua sessão. " +
      "Os arquivos de livros que você importou (EPUB, PDF) não vão aqui: estão listados em arquivosImportados.",
    conta: raw.account,
    perfil: raw.profile ? toPlain(raw.profile) : null,
    biblioteca: docs(raw.library),
    progresso: docs(raw.progress),
    destaquesENotas: docs(raw.annotations),
    diario: docs(raw.diary),
    metas: docs(raw.goals),
    preferencias: docs(raw.preferences),
    conversasComALumi: docs(raw.lumi),
    arquivosImportados: { epub: docs(raw.importedFiles.epub), pdf: docs(raw.importedFiles.pdf) },
    resenhas: docs(raw.reviews),
    comunidade: { publicacoes: docs(raw.posts), respostas: docs(raw.replies) },
    indicacoes: { conversas: docs(raw.shares), meusComentarios: docs(raw.shareComments) },
    lembrete: reminder,
    naoIncluido: [
      "Histórico de pontos do ranking (fica só no servidor; os totais estão em perfil).",
      "Livros baixados e preferências guardados só neste aparelho (armazenamento do navegador).",
      "Conteúdo dos arquivos EPUB/PDF importados.",
    ],
  };
}

export type DataExport = ReturnType<typeof buildDataExport>;

export function exportFileName(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `bookverse-meus-dados-${y}-${m}-${d}.json`;
}

/** Reads every piece of the account from Firestore (owner-only reads). */
export async function collectUserData(user: User): Promise<RawExport> {
  const [{ getFirebase }, fs] = await Promise.all([
    import("./firebase"),
    import("firebase/firestore"),
  ]);
  const fb = getFirebase();
  if (!fb) throw new Error("O login não está disponível neste ambiente agora.");
  const { collection, doc, getDoc, getDocs, limit, query, where } = fs;
  const uid = user.uid;
  const db = fb.db;

  const all = async (...path: string[]): Promise<RawDoc[]> => {
    const snap = await getDocs(collection(db, path.join("/")));
    return snap.docs.map((d) => ({ id: d.id, data: d.data() }));
  };
  const one = async (...path: string[]) => {
    const snap = await getDoc(doc(db, path.join("/")));
    return snap.exists() ? (snap.data() as Record<string, unknown>) : null;
  };
  const sub = (name: string) => all("users", uid, name);

  const [
    profile,
    library,
    progress,
    annotations,
    diary,
    goals,
    preferences,
    lumi,
    epub,
    pdf,
    reviewIndex,
    replyIndex,
    reminder,
    postsSnap,
    sharesSnap,
  ] = await Promise.all([
    one("users", uid),
    sub("library"),
    sub("progress"),
    sub("annotations"),
    sub("diary"),
    sub("goals"),
    sub("preferences"),
    sub("lumi"),
    sub("epubFiles"),
    sub("pdfFiles"),
    sub("reviewIndex"),
    sub("communityReplies"),
    one("pushReminders", uid).catch(() => null),
    getDocs(query(collection(db, "posts"), where("uid", "==", uid), limit(1000))),
    getDocs(
      query(collection(db, "shares"), where("participants", "array-contains", uid), limit(500)),
    ),
  ]);

  const reviews = (
    await Promise.all(
      reviewIndex.map(async (r): Promise<RawDoc | null> => {
        const data = await one("books", r.id, "reviews", uid).catch(() => null);
        return data ? { id: r.id, data } : null;
      }),
    )
  ).filter((r): r is RawDoc => !!r);

  const replies = (
    await Promise.all(
      replyIndex.map(async (r): Promise<RawDoc | null> => {
        const postId = String(r.data.postId ?? "");
        if (!postId) return null;
        const data = await one("posts", postId, "replies", r.id).catch(() => null);
        return data ? { id: r.id, data: { postId, ...data } } : null;
      }),
    )
  ).filter((r): r is RawDoc => !!r);

  const shares = sharesSnap.docs.map((d) => ({ id: d.id, data: d.data() }));
  const shareComments = (
    await Promise.all(
      shares.map(async (s) => {
        const snap = await getDocs(
          query(collection(db, "shares", s.id, "comments"), where("uid", "==", uid), limit(500)),
        ).catch(() => null);
        return (snap?.docs ?? []).map((d) => ({ id: d.id, data: { shareId: s.id, ...d.data() } }));
      }),
    )
  ).flat();

  const meta = user.metadata;
  return {
    account: {
      uid,
      email: user.email ?? null,
      displayName: user.displayName ?? null,
      providers: user.providerData.map((p) => p.providerId),
      createdAt: meta.creationTime ? new Date(meta.creationTime).toISOString() : null,
      lastSignInAt: meta.lastSignInTime ? new Date(meta.lastSignInTime).toISOString() : null,
    },
    profile,
    library,
    progress,
    annotations,
    diary,
    goals,
    preferences,
    lumi,
    importedFiles: { epub, pdf },
    reviews,
    posts: postsSnap.docs.map((d) => ({ id: d.id, data: d.data() })),
    replies,
    shares,
    shareComments,
    reminder,
  };
}

/** Saves the JSON as a file on the device. */
export function saveJsonFile(data: unknown, name: string): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
