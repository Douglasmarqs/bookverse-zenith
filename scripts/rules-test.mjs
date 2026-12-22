/**
 * Testes das regras do Firestore e do Storage contra os emuladores locais.
 *
 *   firebase emulators:start --only auth,firestore,storage   (em outro terminal)
 *   node scripts/rules-test.mjs
 *
 * Firestore: carrega o `firestore.rules` deste repositório num projeto
 * isolado (`demo-bv-rules`), sem mexer nas regras que o emulador já usa
 * para o projeto do app. Storage: o emulador tem um só conjunto de regras
 * para todos os buckets, então o teste usa as regras que já estão
 * carregadas (as do `storage.rules`, com que o emulador foi iniciado) e um
 * bucket só de teste. Nada aqui fala com o Firebase real.
 */
import { readFileSync } from "node:fs";
import { initializeApp, deleteApp } from "firebase/app";
import {
  connectFirestoreEmulator,
  doc,
  collection,
  getDoc,
  getDocs,
  getFirestore,
  increment,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  writeBatch,
  setLogLevel,
} from "firebase/firestore";
import {
  connectStorageEmulator,
  getStorage,
  ref,
  uploadBytes,
  getBytes,
  deleteObject,
} from "firebase/storage";

const HOST = "127.0.0.1";
const FS_PORT = Number(process.env.FIRESTORE_PORT ?? 8080);
const ST_PORT = Number(process.env.STORAGE_PORT ?? 9199);
const PROJECT = "demo-bv-rules";
const BUCKET = "demo-bv-rules.appspot.com";

setLogLevel("silent");

const rules = readFileSync(
  process.env.RULES_FILE ?? new URL("../firestore.rules", import.meta.url),
  "utf8",
);
const put = await fetch(`http://${HOST}:${FS_PORT}/emulator/v1/projects/${PROJECT}:securityRules`, {
  method: "PUT",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ rules: { files: [{ name: "firestore.rules", content: rules }] } }),
}).catch(() => null);
if (!put?.ok) {
  console.error("Emulador do Firestore não respondeu em", `${HOST}:${FS_PORT}`);
  process.exit(2);
}
// Limpa os dados do projeto de teste (só ele) antes de começar.
await fetch(
  `http://${HOST}:${FS_PORT}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`,
  {
    method: "DELETE",
  },
);

const apps = [];
/** Um cliente por pessoa. `provider` = "anonymous" simula visitante. */
function client(uid, provider = "google.com") {
  const app = initializeApp(
    { projectId: PROJECT, apiKey: "demo", storageBucket: BUCKET },
    `${uid ?? "nobody"}-${apps.length}`,
  );
  apps.push(app);
  const db = getFirestore(app);
  const storage = getStorage(app);
  const token = uid ? { sub: uid, user_id: uid, firebase: { sign_in_provider: provider } } : null;
  connectFirestoreEmulator(db, HOST, FS_PORT, token ? { mockUserToken: token } : {});
  connectStorageEmulator(storage, HOST, ST_PORT, token ? { mockUserToken: token } : {});
  return { db, storage, uid };
}
/** Admin: ignora as regras (só para preparar dados). */
function admin() {
  const app = initializeApp({ projectId: PROJECT, apiKey: "demo" }, `admin-${apps.length}`);
  apps.push(app);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, HOST, FS_PORT, { mockUserToken: "owner" });
  return db;
}

let passed = 0;
const failures = [];
async function expectOk(name, fn) {
  try {
    await fn();
    passed++;
  } catch (err) {
    failures.push(`${name}: esperava permitir, veio ${err?.code ?? err}`);
  }
}
async function expectDenied(name, fn) {
  try {
    await fn();
    failures.push(`${name}: esperava negar, foi permitido`);
  } catch (err) {
    const code = String(err?.code ?? "");
    if (code.includes("permission-denied") || code.includes("unauthorized")) passed++;
    else failures.push(`${name}: esperava negar, veio ${code || err}`);
  }
}

const ana = client("ana");
const bia = client("bia");
const guest = client("guest", "anonymous");
const nobody = client(null);
const root = admin();

/* ------------------------------- perfil ------------------------------- */
const zeroProfile = (uid) => ({
  uid,
  displayName: "Ana",
  photoURL: null,
  xp: 0,
  booksCompleted: 0,
  chaptersRead: 0,
  currentStreak: 0,
  longestStreak: 0,
  lastActiveDate: null,
  weekStart: null,
  weeklyChaptersRead: 0,
  weeklyXp: 0,
  weeklyBooksAdded: 0,
  monthStart: null,
  monthlyXp: 0,
  monthlyChaptersRead: 0,
  monthlyReadingMinutes: 0,
  readingMinutes: 0,
  pagesRead: 0,
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
});
const anaRef = doc(ana.db, "users", "ana");

await expectDenied("perfil: campo extra na criação", () =>
  setDoc(anaRef, { ...zeroProfile("ana"), isAdmin: true }),
);
await expectDenied("perfil: XP inicial diferente de zero", () =>
  setDoc(anaRef, { ...zeroProfile("ana"), xp: 50 }),
);
await expectDenied("perfil: e-mail no perfil público", () =>
  setDoc(anaRef, { ...zeroProfile("ana"), email: "ana@teste.dev" }),
);
await expectDenied("perfil: sequência inventada na criação", () =>
  setDoc(anaRef, { ...zeroProfile("ana"), lastActiveDate: "2026-01-01" }),
);
await expectDenied("perfil: nome gigante", () =>
  setDoc(anaRef, { ...zeroProfile("ana"), displayName: "a".repeat(101) }),
);
await expectDenied("perfil: criar o de outra pessoa", () =>
  setDoc(doc(bia.db, "users", "ana"), zeroProfile("ana")),
);
await expectOk("perfil: criação igual à do app", () => setDoc(anaRef, zeroProfile("ana")));
await expectOk("perfil: criação da Bia", () =>
  setDoc(doc(bia.db, "users", "bia"), { ...zeroProfile("bia"), displayName: "Bia" }),
);
await expectOk("perfil: trocar nome, identificador e bio", () =>
  setDoc(
    anaRef,
    {
      displayName: "Ana B.",
      username: "ana_b",
      bio: "Gosto de Machado.",
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  ),
);
await expectOk("perfil: foto própria pequena", () =>
  setDoc(anaRef, { customPhotoDataUrl: "data:image/jpeg;base64,AAAA" }, { merge: true }),
);
await expectOk("perfil: apagar identificador e bio", () =>
  setDoc(anaRef, { username: null, bio: null }, { merge: true }),
);
await expectDenied("perfil: nome vazio", () =>
  setDoc(anaRef, { displayName: "" }, { merge: true }),
);
await expectDenied("perfil: identificador inválido", () =>
  setDoc(anaRef, { username: "A B!" }, { merge: true }),
);
await expectDenied("perfil: bio acima de 280", () =>
  setDoc(anaRef, { bio: "b".repeat(281) }, { merge: true }),
);
await expectDenied("perfil: mudar XP pelo navegador", () => updateDoc(anaRef, { xp: 9999 }));
await expectDenied("perfil: campo novo na edição", () =>
  setDoc(anaRef, { role: "admin" }, { merge: true }),
);
await expectDenied("perfil: editar o de outra pessoa", () =>
  setDoc(doc(bia.db, "users", "ana"), { displayName: "hack" }, { merge: true }),
);
await expectOk("perfil: outra pessoa logada lê (ranking)", () =>
  getDoc(doc(bia.db, "users", "ana")),
);
await expectDenied("perfil: sem login não lê", () => getDoc(doc(nobody.db, "users", "ana")));

/* --------------------------- dados privados --------------------------- */
const privateCollections = [
  "library",
  "progress",
  "annotations",
  "lumi",
  "goals",
  "diary",
  "preferences",
  "reviewIndex",
  "epubFiles",
  "pdfFiles",
  "communityReplies",
];
for (const c of privateCollections) {
  await expectOk(`${c}: dona escreve`, () => setDoc(doc(ana.db, "users", "ana", c, "x"), { a: 1 }));
  await expectOk(`${c}: dona lê`, () => getDoc(doc(ana.db, "users", "ana", c, "x")));
  await expectDenied(`${c}: outra pessoa lê`, () => getDoc(doc(bia.db, "users", "ana", c, "x")));
  await expectDenied(`${c}: outra pessoa escreve`, () =>
    setDoc(doc(bia.db, "users", "ana", c, "y"), { a: 1 }),
  );
  await expectDenied(`${c}: outra pessoa lista`, () =>
    getDocs(collection(bia.db, "users", "ana", c)),
  );
}
await expectOk("epub chunks: dona escreve", () =>
  setDoc(doc(ana.db, "users", "ana", "epubFiles", "x", "chunks", "0"), { d: "…" }),
);
await expectDenied("epub chunks: outra pessoa lê", () =>
  getDoc(doc(bia.db, "users", "ana", "epubFiles", "x", "chunks", "0")),
);
await expectDenied("histórico de pontos: só o servidor", () =>
  getDocs(collection(ana.db, "users", "ana", "gamificationEvents")),
);
await expectDenied("subcoleção desconhecida", () =>
  setDoc(doc(ana.db, "users", "ana", "segredos", "x"), { a: 1 }),
);

/* ------------------------------ resenhas ------------------------------ */
const review = {
  uid: "ana",
  displayName: "Ana",
  photoURL: null,
  avatarEmoji: null,
  rating: 4,
  text: "Um livro bonito.",
  spoiler: false,
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
};
await expectOk("resenha: a própria", () =>
  setDoc(doc(ana.db, "books", "b1", "reviews", "ana"), review),
);
await expectDenied("resenha: campo extra", () =>
  setDoc(doc(ana.db, "books", "b1", "reviews", "ana"), { ...review, admin: true }),
);
await expectDenied("resenha: texto acima de 2000", () =>
  setDoc(doc(ana.db, "books", "b1", "reviews", "ana"), { ...review, text: "t".repeat(2001) }),
);
await expectDenied("resenha: em nome de outra pessoa", () =>
  setDoc(doc(bia.db, "books", "b1", "reviews", "ana"), { ...review }),
);
await expectDenied("resenha: visitante anônimo", () =>
  setDoc(doc(guest.db, "books", "b1", "reviews", "guest"), { ...review, uid: "guest" }),
);
await expectOk("resenha: curtida própria", () =>
  setDoc(doc(bia.db, "books", "b1", "reviews", "ana", "likes", "bia"), {
    createdAt: serverTimestamp(),
  }),
);
await expectDenied("resenha: curtida com campo extra", () =>
  setDoc(doc(ana.db, "books", "b1", "reviews", "ana", "likes", "ana"), {
    createdAt: serverTimestamp(),
    spam: "x",
  }),
);
await expectDenied("resenha: curtida em nome de outra pessoa", () =>
  setDoc(doc(ana.db, "books", "b1", "reviews", "ana", "likes", "bia"), {
    createdAt: serverTimestamp(),
  }),
);

/* ----------------------------- comunidade ----------------------------- */
const book = {
  title: "Dom Casmurro",
  author: "Machado de Assis",
  cover: null,
  slug: "dom-casmurro",
};
const post = (uid, extra = {}) => ({
  uid,
  name: "Ana",
  photo: null,
  emoji: null,
  workKey: "dom-casmurro",
  book,
  kind: "comentario",
  text: "Capitu é a melhor personagem.",
  spoiler: false,
  chapter: null,
  format: null,
  progress: 40,
  pair: null,
  likes: 0,
  replies: 0,
  createdAt: serverTimestamp(),
  ...extra,
});
const work = {
  title: book.title,
  author: book.author,
  slug: book.slug,
  posts: increment(1),
  lastAt: serverTimestamp(),
  lastText: "Capitu é a melhor personagem.",
  lastName: "Ana",
};
async function publish(c, id, data) {
  const b = writeBatch(c.db);
  b.set(doc(c.db, "posts", id), data);
  b.set(doc(c.db, "works", "dom-casmurro"), work, { merge: true });
  await b.commit();
}
await expectOk("post: publicação igual à do app", () => publish(ana, "p1", post("ana")));
await expectDenied("post: campo extra", () => publish(ana, "p2", post("ana", { pinned: true })));
await expectDenied("post: curtidas iniciais", () => publish(ana, "p3", post("ana", { likes: 99 })));
await expectDenied("post: texto acima de 1500", () =>
  publish(ana, "p4", post("ana", { text: "x".repeat(1501) })),
);
await expectDenied("post: em nome de outra pessoa", () => publish(bia, "p5", post("ana")));
await expectDenied("post: visitante anônimo", () => publish(guest, "p6", post("guest")));
await expectDenied("post: tipo desconhecido", () =>
  publish(ana, "p7", post("ana", { kind: "anuncio" })),
);

async function like(c, on) {
  const b = writeBatch(c.db);
  const r = doc(c.db, "posts", "p1", "likes", c.uid);
  if (on) b.set(r, { createdAt: serverTimestamp() });
  else b.delete(r);
  b.update(doc(c.db, "posts", "p1"), { likes: increment(on ? 1 : -1) });
  await b.commit();
}
await expectOk("post: curtir", () => like(bia, true));
await expectDenied("post: curtir duas vezes", () => like(bia, true));
await expectOk("post: descurtir", () => like(bia, false));
await expectDenied("post: contador sem a curtida", () =>
  updateDoc(doc(bia.db, "posts", "p1"), { likes: increment(1) }),
);
await expectDenied("post: contador de 5 em 5", () =>
  updateDoc(doc(bia.db, "posts", "p1"), { likes: increment(5) }),
);
await expectDenied("post: editar o texto de outra pessoa", () =>
  updateDoc(doc(bia.db, "posts", "p1"), { text: "trocado" }),
);

const reply = (uid, extra = {}) => ({
  uid,
  name: "Bia",
  photo: null,
  emoji: null,
  text: "Concordo!",
  createdAt: serverTimestamp(),
  ...extra,
});
async function answer(c, id, data) {
  const b = writeBatch(c.db);
  b.set(doc(c.db, "posts", "p1", "replies", id), data);
  b.update(doc(c.db, "posts", "p1"), { replies: increment(1) });
  await b.commit();
}
await expectOk("resposta: igual à do app", () => answer(bia, "r1", reply("bia")));
await expectDenied("resposta: campo extra", () => answer(bia, "r2", reply("bia", { html: "<b>" })));
await expectDenied("resposta: em nome de outra pessoa", () => answer(bia, "r3", reply("ana")));
await expectDenied("resposta: outra pessoa apaga", () =>
  deleteDoc(doc(client("caio").db, "posts", "p1", "replies", "r1")),
);
await expectOk("resposta: dona da conversa modera", () =>
  deleteDoc(doc(ana.db, "posts", "p1", "replies", "r1")),
);
await expectDenied("post: outra pessoa apaga", () => deleteDoc(doc(bia.db, "posts", "p1")));
await expectDenied("obra: criar com contagem falsa", () =>
  setDoc(doc(bia.db, "works", "outra"), { ...work, posts: 50 }),
);
await expectDenied("obra: apagar", () => deleteDoc(doc(ana.db, "works", "dom-casmurro")));
await expectDenied("comunidade: sem login não lê", () => getDocs(collection(nobody.db, "posts")));

/* ----------------------------- indicações ----------------------------- */
const share = (extra = {}) => ({
  by: "ana",
  byName: "Ana",
  book: { ...book, source: "gutenberg", id: "55752" },
  note: "Leia este!",
  participants: ["ana"],
  names: { ana: "Ana" },
  createdAt: serverTimestamp(),
  lastAt: serverTimestamp(),
  ...extra,
});
await expectOk("indicação: criar", () => setDoc(doc(ana.db, "shares", "s1"), share()));
await expectDenied("indicação: incluir outra pessoa", () =>
  setDoc(doc(ana.db, "shares", "s2"), share({ participants: ["ana", "bia"] })),
);
await expectDenied("indicação: campo extra", () =>
  setDoc(doc(ana.db, "shares", "s3"), share({ public: true })),
);
await expectDenied("indicação: origem do livro gigante", () =>
  setDoc(doc(ana.db, "shares", "s4"), share({ book: { ...book, source: "x".repeat(41) } })),
);
await expectDenied("indicação: não participante comenta", () =>
  setDoc(doc(bia.db, "shares", "s1", "comments", "c0"), {
    uid: "bia",
    name: "Bia",
    photo: null,
    text: "oi",
    parentId: null,
    createdAt: serverTimestamp(),
  }),
);
await expectDenied("indicação: não participante lê comentários", () =>
  getDocs(collection(bia.db, "shares", "s1", "comments")),
);
await expectOk("indicação: entrar pelo link", async () => {
  const r = doc(bia.db, "shares", "s1");
  await updateDoc(r, { participants: ["ana", "bia"], "names.bia": "Bia" });
});
await expectDenied("indicação: colocar outra pessoa", () =>
  updateDoc(doc(bia.db, "shares", "s1"), {
    participants: ["ana", "bia", "caio"],
    "names.caio": "C",
  }),
);
await expectOk("indicação: participante comenta", () =>
  setDoc(doc(bia.db, "shares", "s1", "comments", "c1"), {
    uid: "bia",
    name: "Bia",
    photo: null,
    text: "Comecei hoje.",
    parentId: null,
    createdAt: serverTimestamp(),
  }),
);
await expectDenied("indicação: apagar comentário alheio", () =>
  deleteDoc(doc(ana.db, "shares", "s1", "comments", "c1")),
);
await expectDenied("indicação: visitante anônimo abre", () =>
  getDoc(doc(guest.db, "shares", "s1")),
);
await expectOk("indicação: lista só as minhas", () =>
  getDocs(query(collection(bia.db, "shares"), where("participants", "array-contains", "bia"))),
);
await expectDenied("indicação: listar todas", () => getDocs(collection(bia.db, "shares")));

/* ---------------------- lembretes, denúncias, resto ---------------------- */
const reminder = { uid: "ana", enabled: true, hour: 20, tz: "America/Sao_Paulo", tokens: ["t1"] };
await expectOk("lembrete: o próprio", () => setDoc(doc(ana.db, "pushReminders", "ana"), reminder));
await expectDenied("lembrete: hora inválida", () =>
  setDoc(doc(ana.db, "pushReminders", "ana"), { ...reminder, hour: 25 }),
);
await expectDenied("lembrete: campo extra", () =>
  setDoc(doc(ana.db, "pushReminders", "ana"), { ...reminder, admin: true }),
);
await expectDenied("lembrete: outra pessoa lê os tokens", () =>
  getDoc(doc(bia.db, "pushReminders", "ana")),
);
await expectOk("denúncia: enviar", () =>
  setDoc(doc(bia.db, "reports", "rep1"), {
    by: "bia",
    postId: "p1",
    reason: "spam",
    createdAt: serverTimestamp(),
  }),
);
await expectDenied("denúncia: ler", () => getDoc(doc(bia.db, "reports", "rep1")));
await expectDenied("cache de domínio público: cliente lê", () =>
  getDoc(doc(ana.db, "publicDomainBooks", "1")),
);
await expectDenied("coleção desconhecida", () => setDoc(doc(ana.db, "misc", "x"), { a: 1 }));

/* -------------------------------- storage -------------------------------- */
const epub = new Uint8Array([80, 75, 3, 4]);
const anaFile = (st) => ref(st, "users/ana/epubs/b1/source.epub");
let storageUp = true;
try {
  await uploadBytes(anaFile(ana.storage), epub, { contentType: "application/epub+zip" });
  passed++;
} catch (err) {
  if (String(err?.code).includes("retry-limit") || String(err?.message).includes("ECONNREFUSED")) {
    storageUp = false;
    console.warn("Emulador do Storage não respondeu: testes de Storage pulados.");
  } else failures.push(`storage: dona envia EPUB: ${err?.code ?? err}`);
}
if (storageUp) {
  await expectOk("storage: dona lê", () => getBytes(anaFile(ana.storage)));
  await expectDenied("storage: outra pessoa lê", () => getBytes(anaFile(bia.storage)));
  await expectDenied("storage: sem login lê", () => getBytes(anaFile(nobody.storage)));
  await expectDenied("storage: outra pessoa sobrescreve", () =>
    uploadBytes(anaFile(bia.storage), epub, { contentType: "application/epub+zip" }),
  );
  await expectDenied("storage: tipo errado (HTML como EPUB)", () =>
    uploadBytes(ref(ana.storage, "users/ana/epubs/b2/source.epub"), epub, {
      contentType: "text/html",
    }),
  );
  await expectDenied("storage: nome de arquivo fora da lista", () =>
    uploadBytes(ref(ana.storage, "users/ana/epubs/b2/page.html"), epub, {
      contentType: "application/json",
    }),
  );
  await expectDenied("storage: pasta fora de users/", () =>
    uploadBytes(ref(ana.storage, "public/x.pdf"), epub, { contentType: "application/pdf" }),
  );
  await expectDenied("storage: outra pessoa apaga", () => deleteObject(anaFile(bia.storage)));
  await expectOk("storage: dona apaga", () => deleteObject(anaFile(ana.storage)));
}

void root;
await Promise.all(apps.map((a) => deleteApp(a).catch(() => {})));

console.log(`\n${passed} regras conferidas, ${failures.length} falhas.`);
for (const f of failures) console.log("  FALHA", f);
process.exit(failures.length ? 1 : 0);
