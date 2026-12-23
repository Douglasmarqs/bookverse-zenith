import {
  createFileRoute,
  Link,
  notFound,
  useNavigate,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { OFFLINE_UID, rememberLastBook } from "@/lib/nav";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { User } from "firebase/auth";
import { ensureUser, subscribeAuth } from "@/lib/firebase";
import { AnimatePresence, motion, useMotionValue, useMotionValueEvent } from "motion/react";
import "@fontsource-variable/literata/opsz.css";
import "@fontsource/atkinson-hyperlegible/400.css";
import "@fontsource/atkinson-hyperlegible/700.css";
import { READER_FONTS } from "@/components/reader/settings-panel";
import { useReadingTimer } from "@/lib/ritual";
import { setAmbient, stopAmbient } from "@/lib/ambient-sound";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  List,
  Settings2,
  Cloud,
  CloudOff,
  Sparkles,
  Bookmark as BookmarkIcon,
  Highlighter,
  StickyNote,
  X as XIcon,
  Trash2,
  X,
  Share2,
  Languages,
  Search as SearchIcon,
  Keyboard,
  Clock,
  Headphones,
  NotebookPen,
  ALargeSmall,
  Copy,
  BookA,
  MessagesSquare,
  Download,
} from "lucide-react";
import "@fontsource-variable/newsreader/opsz.css";
import "@fontsource-variable/newsreader/opsz-italic.css";

import { getSampleBook, type Book } from "@/lib/sample-book";
import { getPublicDomainBook, parseGutenbergReaderId } from "@/lib/public-domain";
import { downloadBook, downloadedReaderId, useDownloads } from "@/lib/catalog";
import { LumiMascot } from "@/components/lumi-mascot";
import {
  downloadEpubBookFromCloud,
  type CloudProgress,
  getEpubBook,
  isEpubReaderId,
  saveEpubBook,
} from "@/lib/epub-store";
import {
  downloadPdfBookFromCloud,
  ensurePdfBookText,
  getPdfBook,
  isPdfReaderId,
  savePdfBook,
  uploadPdfBookToCloud,
  type PdfBook,
} from "@/lib/pdf-store";
import {
  loadProgressRemote,
  loadProgressLocal,
  peekRemoteProgress,
  loadSettings,
  loadSettingsRemote,
  saveProgress,
  saveSettings,
  saveSettingsRemote,
  DEFAULT_SETTINGS,
  type ReaderSettings,
  type ReadingProgress,
} from "@/lib/reader-store";
import { resolveTurnStyle, type TurnStyle } from "@/lib/reader-store";
import {
  PAGE_ZONE,
  TURN_MS,
  TurnStage,
  tween,
  type TurnStageHandle,
} from "@/components/reader/page-turn";
import { TouchSelection } from "@/components/reader/touch-selection";
import {
  subscribeAnnotations,
  addHighlight,
  removeHighlight,
  restoreHighlight,
  updateHighlightColor,
  updateHighlightNote,
  bookmarkAt,
  removeBookmark,
  toggleBookmark,
  uniqueBookmarks,
  type BookAnnotations,
  type Highlight,
  type HighlightColor,
} from "@/lib/annotations";
import { ReaderSettingsPanel } from "@/components/reader/settings-panel";
import { ListenMode } from "@/components/reader/listen-mode";
import { PageOverview } from "@/components/reader/page-overview";
import { openLumiPanel } from "@/lib/lumi-panel-store";
import { recordGamificationMilestone } from "@/lib/user-profile";
import { markAsReading, setLibraryStatus, slugFor } from "@/lib/library";
import { communityBook } from "@/lib/community";
import { useLockDocumentScroll } from "@/hooks/use-lock-document-scroll";
import { toast } from "sonner";
import { describeFirestoreError } from "@/lib/async-utils";
import { ReaderPageSkeleton } from "@/components/reader-page-skeleton";
import { PdfPageViewer } from "@/components/reader/pdf-page-viewer";
import { usePdfMode } from "@/lib/pdf-mode";
import { LumiFace } from "@/components/brand/lumi";
import { ChapterToast, type ChapterToastData } from "@/components/reader/chapter-toast";
import { humanize } from "@/lib/chapter-title";
import { ReaderPullSheet, type PullSheetAsk } from "@/components/reader/reader-pull-sheet";
import { ensureBookInCloud } from "@/lib/cloud-heal";
import { languageOfBook, rememberBookLanguage } from "@/lib/book-language";
import {
  loadSpellingTable,
  looksOldSpelling,
  modernize,
  toModernOffset,
  toOriginalOffset,
  type ModernText,
  type SpellingTable,
} from "@/lib/orthography";
import { backdropClose } from "@/lib/backdrop";
import {
  HIGHLIGHT_ACCENT,
  HIGHLIGHT_COLORS,
  HIGHLIGHT_NAME,
  highlightBackground,
  highlightUnderline,
} from "@/components/reader/highlight-palette";
import { HighlightNoteEditor } from "@/components/reader/highlight-note-editor";
import { ProgressButton } from "@/components/progress-button";
import { buildHighlightsMarkdown, markdownFileName } from "@/lib/annotations-export";

export const Route = createFileRoute("/reader/$bookId")({
  head: () => ({
    meta: [
      { title: "Leitor — BookVerse" },
      {
        name: "description",
        content: "Experiência de leitura imersiva, personalizável e sincronizada.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: ({
    params,
  }):
    | { source: "sample"; book: Book }
    | { source: "gutenberg"; gutenbergId: number }
    | { source: "epub"; localId: string }
    | { source: "pdf"; localId: string } => {
    const sample = getSampleBook(params.bookId);
    if (sample) return { source: "sample", book: sample };
    const gutenbergId = parseGutenbergReaderId(params.bookId);
    if (gutenbergId !== null) return { source: "gutenberg", gutenbergId };
    if (isEpubReaderId(params.bookId)) return { source: "epub", localId: params.bookId };
    if (isPdfReaderId(params.bookId)) return { source: "pdf", localId: params.bookId };
    throw notFound();
  },
  notFoundComponent: () => (
    <div className="mx-auto max-w-md px-6 py-32 text-center">
      <h2 className="font-display text-3xl">Livro não encontrado</h2>
      <p className="mt-3 text-muted-foreground">
        Este título não está disponível em sua biblioteca.
      </p>
      <Link
        to="/"
        className="mt-6 inline-block rounded-full bg-gold px-5 py-2.5 text-sm font-medium text-primary-foreground"
      >
        Voltar
      </Link>
    </div>
  ),
  component: GuardedReaderPage,
});

type ReaderSession =
  | { state: "loading" }
  | { state: "ready"; uid: string; guest: boolean }
  | { state: "redirecting" }
  | { state: "unavailable" };

/**
 * Public-domain classics and the sample book open for everyone: a visitor
 * gets an anonymous session, so progress, highlights and bookmarks are saved
 * from the first page — and creating an account later links that same
 * session, keeping everything. Private EPUB/PDF files still need an account.
 */

function useReaderSession(allowGuest: boolean): ReaderSession {
  const navigate = useNavigate();
  const href = useRouterState({ select: (s) => s.location.href });
  const originRef = useRef(href);
  const [session, setSession] = useState<ReaderSession>({ state: "loading" });

  useEffect(() => {
    let cancelled = false;
    let triedGuest = false;
    const unsub = subscribeAuth((u) => {
      if (cancelled) return;
      if (u && (!u.isAnonymous || allowGuest)) {
        setSession({ state: "ready", uid: u.uid, guest: u.isAnonymous });
        return;
      }
      if (allowGuest) {
        if (triedGuest) return;
        triedGuest = true;
        void ensureUser().then((guest) => {
          // No guest session (anonymous sign-in off, or offline): the book
          // still opens from this device; progress stays on this device.
          if (!cancelled && !guest) setSession({ state: "ready", uid: OFFLINE_UID, guest: true });
        });
        return;
      }
      setSession({ state: "redirecting" });
      navigate({
        to: "/auth",
        search: { redirect: originRef.current },
        replace: true,
        viewTransition: false,
      });
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [allowGuest, navigate]);

  return session;
}

function LumiIcon({ className = "" }: { className?: string }) {
  return <LumiFace size={22} className={`${className} !h-[22px] !w-[22px]`} />;
}

const ReaderGuestContext = createContext(false);

function GuardedReaderPage() {
  const loaderData = Route.useLoaderData();
  // Books saved on this device (downloads and imports) open for guests
  // too; only cloud copies of personal files need an account.
  const session = useReaderSession(true);

  if (session.state !== "ready") {
    return (
      <div className="mx-auto grid min-h-[calc(100vh-8rem)] max-w-md place-items-center px-6 text-center">
        {session.state === "unavailable" ? (
          <div>
            <p className="font-display text-4xl">Não foi possível abrir o livro</p>
            <p className="mt-3 text-sm text-muted-foreground">
              A leitura como convidado não está disponível agora. Entre na sua conta para continuar.
            </p>
            <Link to="/auth" search={{ redirect: undefined }} className="btn-primary mt-6">
              Entrar
            </Link>
          </div>
        ) : (
          <div>
            <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-gold/30 border-t-gold" />
            <p className="mt-4 text-sm text-muted-foreground">
              {session.state === "loading" ? "Abrindo o livro…" : "Redirecionando para o login…"}
            </p>
          </div>
        )}
      </div>
    );
  }

  const { uid, guest } = session;
  let content: React.ReactNode;
  if (loaderData.source === "sample") {
    content = <ReaderPage uid={uid} book={loaderData.book} />;
  } else if (loaderData.source === "epub") {
    content = <EpubBookLoader uid={uid} localId={loaderData.localId} />;
  } else if (loaderData.source === "pdf") {
    content = <PdfBookLoader uid={uid} localId={loaderData.localId} />;
  } else {
    content = <GutenbergBookLoader uid={uid} gutenbergId={loaderData.gutenbergId} />;
  }
  return <ReaderGuestContext.Provider value={guest}>{content}</ReaderGuestContext.Provider>;
}

function EpubBookLoader({ uid, localId }: { uid: string; localId: string }) {
  const guest = useContext(ReaderGuestContext);
  const [book, setBook] = useState<Book | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stage, setStage] = useState<"local" | "cloud">("local");
  const [progress, setProgress] = useState<CloudProgress | null>(null);
  const [slow, setSlow] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setBook(null);
    setError(null);
    setStage("local");
    setProgress(null);
    setSlow(false);
    // Offer a way out if the cloud is taking long (bad signal, big book).
    const slowTimer = setTimeout(() => !cancelled && setSlow(true), 12_000);

    async function load() {
      const local = await getEpubBook(localId).catch((err) => {
        console.warn("[reader] failed to read local epub store", err);
        return null;
      });
      if (cancelled) return;
      if (local) {
        setBook(local);
        // Make sure the account's cloud has it too (an interrupted upload
        // would leave it unopenable on the reader's other devices).
        if (!guest) void ensureBookInCloud(uid, localId);
        return;
      }
      // Not on this device/browser (imported elsewhere — on iPhone the
      // home-screen app and Safari keep separate storage): fetch the
      // private cloud copy and keep it here for next time.
      if (guest) {
        setError(
          "Este livro não está salvo neste aparelho. Entre na sua conta para buscá-lo na nuvem, ou baixe-o de novo em Explorar.",
        );
        return;
      }
      setStage("cloud");
      try {
        const cloudBook = await downloadEpubBookFromCloud(uid, localId, (p) => {
          if (!cancelled) setProgress(p);
        });
        if (cancelled) return;
        if (cloudBook) {
          setBook(cloudBook);
          void saveEpubBook(cloudBook).catch(() => {});
          return;
        }
        setError(
          "A cópia deste EPUB não chegou à sua nuvem — o envio depois da importação foi interrompido. Abra o livro no aparelho (ou navegador) onde você o importou: ele envia a cópia sozinho e o livro passa a abrir aqui. Ou importe o arquivo de novo.",
        );
      } catch {
        if (!cancelled)
          setError(
            "A conexão parou no meio do download. Verifique a internet e tente de novo — o que já foi lido continua salvo.",
          );
      }
    }

    void load().finally(() => clearTimeout(slowTimer));
    return () => {
      cancelled = true;
      clearTimeout(slowTimer);
    };
  }, [localId, uid, guest, attempt]);

  if (error) {
    return (
      <div className="mx-auto max-w-md px-6 py-32 text-center">
        <h2 className="font-display text-3xl">Não foi possível abrir este livro</h2>
        <p className="mt-3 text-muted-foreground">{error}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <button
            type="button"
            onClick={() => setAttempt((n) => n + 1)}
            className="rounded-full bg-gold px-5 py-2.5 text-sm font-medium text-primary-foreground"
          >
            Tentar de novo
          </button>
          <Link
            to="/adicionar"
            className="rounded-full bg-secondary px-5 py-2.5 text-sm font-medium"
          >
            Importar de novo
          </Link>
          <Link
            to="/biblioteca"
            className="rounded-full bg-secondary px-5 py-2.5 text-sm font-medium"
          >
            Voltar à biblioteca
          </Link>
        </div>
      </div>
    );
  }

  if (!book) {
    const mb = (n: number) => (n / 1024 / 1024).toFixed(1).replace(".", ",");
    const label =
      stage === "local"
        ? "Abrindo seu livro…"
        : progress && progress.loaded > 0
          ? `${progress.file === "source" ? "Recuperando o arquivo original" : "Baixando da sua nuvem"} · ${mb(progress.loaded)}${progress.total ? ` de ${mb(progress.total)}` : ""} MB`
          : "Buscando sua cópia na nuvem…";
    const ratio = progress?.total ? Math.min(1, progress.loaded / progress.total) : null;
    return (
      <div className="relative">
        <ReaderPageSkeleton label={label} />
        <div className="mx-auto -mt-8 max-w-xs px-6">
          {stage === "cloud" && (
            <div className="h-1.5 overflow-hidden rounded-full bg-secondary/60">
              <div
                className={`h-full rounded-full bg-gold transition-[width] duration-300 ${ratio === null ? "w-1/3 animate-pulse" : ""}`}
                style={ratio === null ? undefined : { width: `${Math.max(4, ratio * 100)}%` }}
              />
            </div>
          )}
          {slow && (
            <div className="mt-6 text-center">
              <p className="text-sm text-muted-foreground">
                Está demorando mais que o normal. Na primeira vez em um aparelho o livro vem da
                nuvem; depois abre na hora.
              </p>
              <div className="mt-4 flex justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setAttempt((n) => n + 1)}
                  className="rounded-full bg-secondary px-4 py-2 text-sm font-medium"
                >
                  Tentar de novo
                </button>
                <Link
                  to="/biblioteca"
                  className="rounded-full bg-secondary px-4 py-2 text-sm font-medium"
                >
                  Voltar
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return <ReaderPage uid={uid} book={book} />;
}

function PdfBookLoader({ uid, localId }: { uid: string; localId: string }) {
  const guest = useContext(ReaderGuestContext);
  const [book, setBook] = useState<PdfBook | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stage, setStage] = useState<"local" | "cloud">("local");

  useEffect(() => {
    let cancelled = false;
    setBook(null);
    setError(null);
    setStage("local");

    async function load() {
      const local = await getPdfBook(localId).catch((err) => {
        console.warn("[reader] failed to read local pdf store", err);
        return null;
      });
      if (cancelled) return;
      if (local) {
        const upgraded = await ensurePdfBookText(local);
        if (cancelled) return;
        setBook(upgraded);
        if (upgraded !== local) {
          void savePdfBook(upgraded).catch(() => {});
          if (!guest)
            void uploadPdfBookToCloud(uid, upgraded).catch((error) =>
              console.warn("[pdf] background text-layer sync failed", error),
            );
        } else if (!guest) void ensureBookInCloud(uid, localId);
        return;
      }
      if (guest) {
        setError(
          "Este PDF não está salvo neste aparelho. Entre na sua conta para buscá-lo na nuvem, ou importe-o de novo.",
        );
        return;
      }
      setStage("cloud");
      const cloudBook = await downloadPdfBookFromCloud(uid, localId);
      if (cancelled) return;
      if (cloudBook) {
        const upgraded = await ensurePdfBookText(cloudBook);
        if (cancelled) return;
        setBook(upgraded);
        void savePdfBook(upgraded).catch(() => {});
        if (upgraded !== cloudBook) {
          void uploadPdfBookToCloud(uid, upgraded).catch((error) =>
            console.warn("[pdf] background text-layer sync failed", error),
          );
        }
        return;
      }
      setError(
        "Este PDF não foi encontrado neste navegador nem na sua cópia privada. Importe-o novamente em Minha biblioteca.",
      );
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [localId, uid, guest]);

  if (error) {
    return (
      <div className="mx-auto max-w-md px-6 py-32 text-center">
        <h2 className="font-display text-3xl">Não foi possível abrir este PDF</h2>
        <p className="mt-3 text-muted-foreground">{error}</p>
        <Link
          to="/biblioteca"
          className="mt-6 inline-block rounded-full bg-gold px-5 py-2.5 text-sm font-medium text-primary-foreground"
        >
          Voltar à biblioteca
        </Link>
      </div>
    );
  }

  if (!book) {
    return (
      <ReaderPageSkeleton label={stage === "cloud" ? "Preparando seu PDF…" : "Abrindo PDF…"} />
    );
  }

  return <PdfReaderPage uid={uid} book={book} />;
}

function PdfReaderPage({ uid, book }: { uid: string; book: PdfBook }) {
  const pdfMode = usePdfMode();
  if (book.readerBook && pdfMode === "leitura") {
    return <ReaderPage uid={uid} book={book.readerBook} />;
  }

  return <PdfOriginalViewer uid={uid} book={book} />;
}

function PdfOriginalViewer({ uid, book }: { uid: string; book: PdfBook }) {
  return <PdfPageViewer uid={uid} book={book} />;
}

function GutenbergBookLoader({ uid, gutenbergId }: { uid: string; gutenbergId: number }) {
  const navigate = useNavigate();
  const [book, setBook] = useState<Book | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const key = `gutenberg:${gutenbergId}`;
  const downloads = useDownloads();
  const state = downloads.get(key);

  // Same fast path as Explorar: the EPUB comes through our server (mirrors in
  // parallel, light edition for heavy books, CDN cache) and stays on the
  // device. The old text endpoint is only a last resort.
  useEffect(() => {
    let cancelled = false;
    setBook(null);
    setError(null);
    void (async () => {
      try {
        let readerId = downloadedReaderId(key);
        let local = readerId ? await getEpubBook(readerId).catch(() => null) : null;
        if (!local) {
          readerId = await downloadBook({
            key,
            source: "gutenberg",
            id: String(gutenbergId),
            title: "",
            author: "",
          });
          local = await getEpubBook(readerId);
        }
        if (cancelled) return;
        if (local && readerId) {
          void navigate({ to: "/reader/$bookId", params: { bookId: readerId }, replace: true });
          return;
        }
        throw new Error("missing");
      } catch {
        try {
          const b = await getPublicDomainBook(gutenbergId);
          if (!cancelled) setBook(b);
        } catch {
          if (!cancelled) {
            setError(
              "Não conseguimos baixar este livro agora. Confira sua internet e tente de novo — às vezes o acervo demora a responder.",
            );
          }
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [gutenbergId, attempt, key, navigate]);

  if (error) {
    return (
      <div className="mx-auto flex min-h-[100dvh] max-w-md flex-col items-center justify-center px-6 text-center">
        <LumiMascot size={120} thinking />
        <h2 className="mt-4 font-display text-[28px] leading-tight">
          Não foi possível abrir este livro
        </h2>
        <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">{error}</p>
        <div className="mt-6 flex w-full flex-col gap-2.5">
          <button
            type="button"
            onClick={() => setAttempt((a) => a + 1)}
            className="press h-[52px] rounded-full bg-gold text-[15.5px] font-semibold text-white"
          >
            Tentar novamente
          </button>
          <Link
            to="/descobrir"
            search={{}}
            className="press flex h-[52px] items-center justify-center rounded-full bg-card text-[15.5px] font-semibold shadow-[inset_0_0_0_1px_var(--border)]"
          >
            Escolher outro livro
          </Link>
        </div>
      </div>
    );
  }

  if (!book) {
    const pct =
      state?.state === "downloading"
        ? Math.round(state.progress * 100)
        : state?.state === "preparing"
          ? 100
          : 0;
    return (
      <ReaderPageSkeleton
        label={
          state?.state === "preparing"
            ? "Preparando as páginas…"
            : pct > 0
              ? `Baixando o livro… ${pct}%`
              : "Baixando o livro…"
        }
      />
    );
  }

  return <ReaderPage uid={uid} book={book} />;
}

const THEME_STYLES = {
  light: {
    bg: "#FFFFFF",
    fg: "#1B1B1B",
    muted: "#8B8A85",
    accent: "#FF4D1A",
    rule: "rgba(0,0,0,0.09)",
  },
  paper: {
    bg: "#F7F3EA",
    fg: "#2A2620",
    muted: "#8F877A",
    accent: "#E5482B",
    rule: "rgba(42,38,32,0.11)",
  },
  sepia: {
    bg: "#F5ECD9",
    fg: "#3B2F22",
    muted: "#9A8A72",
    accent: "#C2451E",
    rule: "rgba(59,47,34,0.14)",
  },
  gray: {
    bg: "#3A3A3D",
    fg: "#E8E6E1",
    muted: "#A9A7A1",
    accent: "#FF8A5B",
    rule: "rgba(232,230,225,0.14)",
  },
  dark: {
    bg: "#111113",
    fg: "#D9D6CF",
    muted: "#6E6D68",
    accent: "#FF6436",
    rule: "rgba(217,214,207,0.12)",
  },
  amoled: {
    bg: "#000000",
    fg: "#E6E3DC",
    muted: "#6E6D68",
    accent: "#FF6436",
    rule: "rgba(230,227,220,0.14)",
  },
} as const;

const PAGE_GESTURE_HINT_KEY = "bookverse:reader-page-gesture-tip";
// Top clears the notch + the quiet running title; bottom clears the home
// indicator, the footer line and the pull handle.

/**
 * The page-turn stage needs a copy of the pages being turned. Copying the
 * whole chapter (often 50+ pages) on every turn froze phones, so on long
 * chapters we copy just the blocks that appear on the two pages involved,
 * with the first one nudged to exactly where it sat on screen.
 */
function sliceForTurn(
  article: HTMLElement,
  scroller: HTMLElement,
  stride: number,
  colWidth: number,
  a: number,
  b: number,
): { html: string; base: number } | null {
  const kids = Array.from(article.children) as HTMLElement[];
  if (kids.length < 2 || stride <= 0 || colWidth <= 0) return null;
  const sRect = scroller.getBoundingClientRect();
  const padTop = parseFloat(getComputedStyle(scroller).paddingTop) || 0;
  const colOf = (x: number) => Math.floor((x - sRect.left + scroller.scrollLeft + 1) / colWidth);
  const perPage = Math.max(1, Math.round(stride / colWidth));
  const pageOf = (x: number) => Math.floor(colOf(x) / perPage);
  const rects = (el: HTMLElement) => el.getClientRects();
  const first = Math.min(a, b);
  const last = Math.max(a, b);

  // First block still visible on `first`, last block starting by `last`.
  let lo = 0;
  let hi = kids.length - 1;
  let start = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const r = rects(kids[mid]!);
    if (r.length && pageOf(r[r.length - 1]!.left) >= first) {
      start = mid;
      hi = mid - 1;
    } else lo = mid + 1;
  }
  if (start < 0) return null;
  lo = start;
  hi = kids.length - 1;
  let end = start;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const r = rects(kids[mid]!);
    if (r.length && pageOf(r[0]!.left) <= last) {
      end = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  const r0 = rects(kids[start]!)[0];
  if (!r0) return null;
  const startCol = colOf(r0.left);
  const base = Math.floor(startCol / perPage);
  const shell = article.cloneNode(false) as HTMLElement;
  // Empty leading columns when the block starts on the right half of a spread.
  for (let c = base * perPage; c < startCol; c++) {
    const gap = document.createElement("div");
    gap.setAttribute("style", "height:1px;break-after:column;-webkit-column-break-after:always");
    shell.appendChild(gap);
  }
  for (let i = start; i <= end; i++) {
    const copy = kids[i]!.cloneNode(true) as HTMLElement;
    copy.querySelectorAll("img[loading]").forEach((img) => img.removeAttribute("loading"));
    if (i === start) copy.style.marginTop = `${Math.max(0, r0.top - (sRect.top + padTop))}px`;
    shell.appendChild(copy);
  }
  return { html: shell.outerHTML, base };
}

/** Book illustrations are stored as data: URLs (often hundreds of KB of
 * text). Shown as short blob: URLs instead, so the page, its copies for
 * page turns and every DOM operation stay light; decoded once per image. */
const blobUrls = new Map<string, string>();
function displaySrc(src: string): string {
  if (!src.startsWith("data:") || typeof URL.createObjectURL !== "function") return src;
  const hit = blobUrls.get(src);
  if (hit) return hit;
  let url = src;
  try {
    const comma = src.indexOf(",");
    const head = src.slice(0, comma);
    const mime = /^data:([^;,]+)/.exec(head)?.[1] ?? "image/jpeg";
    const body = src.slice(comma + 1);
    const bytes = head.includes(";base64")
      ? Uint8Array.from(atob(body), (c) => c.charCodeAt(0))
      : new TextEncoder().encode(decodeURIComponent(body));
    url = URL.createObjectURL(new Blob([bytes], { type: mime }));
  } catch {
    url = src;
  }
  blobUrls.set(src, url);
  return url;
}

const PAGE_PADDING =
  "max(4.25rem, calc(var(--safe-top, 0px) + 2.9rem)) 0 calc(max(1.1rem, var(--safe-bottom, 0px)) + 3.4rem)";
const ACCENT = "#FF4D1A";

function romanize(n: number): string {
  const map: [number, string][] = [
    [1000, "M"],
    [900, "CM"],
    [500, "D"],
    [400, "CD"],
    [100, "C"],
    [90, "XC"],
    [50, "L"],
    [40, "XL"],
    [10, "X"],
    [9, "IX"],
    [5, "V"],
    [4, "IV"],
    [1, "I"],
  ];
  let out = "";
  for (const [v, r] of map)
    while (n >= v) {
      out += r;
      n -= v;
    }
  return out;
}
type PageTurnDirection = "next" | "previous";

type PageTurn = {
  direction: PageTurnDirection;
  pageIndex: number;
  snapshot: string;
};

type SelectedPassage = {
  text: string;
  context: string;
  startParagraphIndex: number;
  endParagraphIndex: number;
  startOffset: number;
  endOffset: number;
  /** Where the selection sits on screen, to place the popover next to it. */
  rect?: { top: number; bottom: number; left: number; right: number };
};

function ReaderPage({ uid, book }: { uid: string; book: Book }) {
  const router = useRouter();
  const [settings, setSettings] = useState<ReaderSettings>(DEFAULT_SETTINGS);
  const [chapterIndex, setChapterIndex] = useState(0);
  const [scrollRatio, setScrollRatio] = useState(0);
  const [panelOpen, setPanelOpen] = useState(false);
  const [tocOpen, setTocOpen] = useState(false);
  const [tocTab, setTocTab] = useState<"toc" | "highlights" | "bookmarks" | "search">("toc");
  const [searchQuery, setSearchQuery] = useState("");
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [scrubValue, setScrubValue] = useState<number | null>(null);
  const [annotations, setAnnotations] = useState<BookAnnotations>({
    highlights: [],
    bookmarks: [],
    pdfRegions: [],
  });
  const [activeHighlightId, setActiveHighlightId] = useState<string | null>(null);
  const [editingNoteFor, setEditingNoteFor] = useState<string | null>(null);
  const [saved, setSaved] = useState(true);
  const [hydrated, setHydrated] = useState(false);
  // Opening a book shows a small "where you are" card instead of the whole
  // control panel; a tap brings the controls.
  const [controlsVisible, setControlsVisible] = useState(false);
  const [resumeCard, setResumeCard] = useState<"in" | "out" | null>("in");
  /** Bumped to open the pull sheet from elsewhere (the resume card). */
  const [sheetSignal, setSheetSignal] = useState(0);
  /** Where you were before jumping from the sheet's chapter bar. */
  const [jumpBack, setJumpBack] = useState<{
    chapterIndex: number;
    scrollRatio: number;
    label: string;
  } | null>(null);
  const chapterTitles = useMemo(() => book.chapters.map((c) => c.title), [book.chapters]);
  /** How far the pull sheet is up (0–1): the page recedes behind it. */
  const sheetPull = useMotionValue(0);
  const readerRootRef = useRef<HTMLDivElement>(null);
  const pageBgRef = useRef("");
  const [selectedPassage, setSelectedPassage] = useState<SelectedPassage | null>(null);
  const [completedChapterIndexes, setCompletedChapterIndexes] = useState<number[]>([]);
  const [bookCompletionRecorded, setBookCompletionRecorded] = useState(false);
  const [chapterCompletionOpen, setChapterCompletionOpen] = useState(false);
  const [completingChapter, setCompletingChapter] = useState(false);
  const controlsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Active reading time feeds the daily ritual on the home screen.
  useReadingTimer(uid);
  const chapterStartedAtRef = useRef(Date.now());

  // Paginated mode: content is laid out in CSS columns exactly as wide as
  // the visible container, so each "column" is one full page — navigation
  // moves horizontally by exactly one measured page width at a time.
  const [pageIndex, setPageIndex] = useState(0);
  const [pageCount, setPageCount] = useState(1);
  const scrollPadRef = useRef<HTMLSpanElement>(null);
  const [pageWidthPx, setPageWidthPx] = useState(0);
  const [showPageGestureHint, setShowPageGestureHint] = useState(false);
  const [turn, setTurn] = useState<{
    from: number;
    to: number;
    style: Exclude<TurnStyle, "instantaneo">;
    snapshot: string;
    /** Page the trimmed snapshot starts on (0 when it's the whole chapter). */
    base: number;
  } | null>(null);
  const stageRef = useRef<TurnStageHandle>(null);
  const turnModeRef = useRef<"auto" | "drag">("auto");
  const dragRef = useRef<{
    x: number;
    y: number;
    t: number;
    active: boolean;
    dir: 1 | -1;
    p: number;
    target?: number;
  } | null>(null);
  const turnRef = useRef<typeof turn>(null);
  turnRef.current = turn;
  const cancelTweenRef = useRef<(() => void) | null>(null);
  const pagesTurnedRef = useRef(0);
  const [einkFlash, setEinkFlash] = useState(false);
  const [listenOpen, setListenOpen] = useState(false);
  const [overviewOpen, setOverviewOpen] = useState(false);
  const pendingRatioRef = useRef<number | null>(null);
  /** Bumped when a saved spot arrives, so the pages are measured again and
   * it is applied even when it's in the chapter already on screen (the
   * measurement only re-ran on a chapter change, so the page was lost). */
  const [restoreTick, setRestoreTick] = useState(0);
  const isProgrammaticScroll = useRef(false);
  const suppressPageNavigationUntilRef = useRef(0);

  const contentRef = useRef<HTMLDivElement>(null);
  const articleRef = useRef<HTMLElement>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const snapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isPageTurningRef = useRef(false);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    if (controlsTimer.current) clearTimeout(controlsTimer.current);
    controlsTimer.current = setTimeout(() => setControlsVisible(false), 3600);
  }, []);
  // Typing a note: the reading bars would cover the field, so they step away.
  useEffect(() => {
    if (!editingNoteFor) return;
    if (controlsTimer.current) clearTimeout(controlsTimer.current);
    setControlsVisible(false);
  }, [editingNoteFor]);

  const openedAtRef = useRef(0);
  useEffect(() => {
    openedAtRef.current = Date.now();
    setControlsVisible(false);
    setResumeCard("in");
    const out = setTimeout(() => setResumeCard((c) => (c ? "out" : c)), 3600);
    const gone = setTimeout(() => setResumeCard(null), 4100);
    return () => {
      clearTimeout(out);
      clearTimeout(gone);
      if (controlsTimer.current) clearTimeout(controlsTimer.current);
    };
  }, [book.id]);
  // Opening the controls sends the card away at once.
  useEffect(() => {
    if (!controlsVisible) return;
    setResumeCard((c) => (c === "in" ? "out" : c));
    const id = setTimeout(() => setResumeCard(null), 450);
    return () => clearTimeout(id);
  }, [controlsVisible]);

  const guest = useContext(ReaderGuestContext);
  const [guestTipOpen, setGuestTipOpen] = useState(true);
  // Lets the dock's "Ler" button (and the landing) jump straight back in.
  useEffect(() => {
    rememberLastBook(book.id, book.title, book.author);
  }, [book.id, book.title, book.author]);

  // Opening a book counts as "starting" it — track it in the library so it
  // shows up under "Minha biblioteca" / "Continue lendo" and can be resumed.
  useEffect(() => {
    // The book's language, for the PT/EN tag on the shelf (personal files).
    const language =
      book.id.startsWith("epub-") || book.id.startsWith("pdf-") ? languageOfBook(book) : null;
    if (language) rememberBookLanguage(book.id, language);
    void markAsReading(
      uid,
      { title: book.title, author: book.author, cover: book.cover },
      book.id,
      { language },
    );
  }, [uid, book]);

  useEffect(() => subscribeAnnotations(uid, book.id, setAnnotations), [uid, book.id]);

  // Hydrate settings + progress after mount (avoid SSR mismatch).
  useEffect(() => {
    const s = loadSettings();
    setSettings(s);
    void loadSettingsRemote(uid, s).then((remote) => setSettings(remote));
    void loadProgressRemote(book.id).then((loaded) => {
      // Saved against a different chapter split of the same book (e.g. an
      // older import on another device): land on the same overall spot.
      let p = loaded;
      if (
        p?.chapterCount &&
        p.chapterCount !== book.chapters.length &&
        typeof p.overallRatio === "number"
      ) {
        const sizes = book.chapters.map((c) => Math.max(1, c.paragraphs.length));
        let left = p.overallRatio * sizes.reduce((a, b) => a + b, 0);
        let ci = 0;
        while (ci < sizes.length - 1 && left > sizes[ci]!) left -= sizes[ci++]!;
        p = { ...p, chapterIndex: ci, scrollRatio: Math.min(1, left / sizes[ci]!) };
      }
      const saved = p;
      if (saved) {
        const p = saved;
        setChapterIndex(Math.min(p.chapterIndex, book.chapters.length - 1));
        setCompletedChapterIndexes(
          [...new Set((p.completedChapterIndexes ?? []).filter((index) => index >= 0))].sort(
            (a, b) => a - b,
          ),
        );
        setBookCompletionRecorded(Boolean(p.bookCompletionRecorded));
        pendingRatioRef.current = p.scrollRatio;
        setRestoreTick((t) => t + 1);
        if (s.mode === "scroll") {
          requestAnimationFrame(() => {
            const el = contentRef.current;
            if (el) el.scrollTop = p.scrollRatio * (el.scrollHeight - el.clientHeight);
            pendingRatioRef.current = null;
          });
        }
        // Paginated mode: left for the page-measurement effect below to
        // consume once it knows how many pages this chapter actually has.
      }
      setHydrated(true);
    });
  }, [book.id, book.chapters, uid]);

  // Persist settings.
  useEffect(() => {
    if (!hydrated) return;
    saveSettings(settings);
    void saveSettingsRemote(uid, settings);
  }, [settings, hydrated, uid]);

  // Debounced progress save.
  const queueSave = useCallback(
    (progress: ReadingProgress) => {
      setSaved(false);
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        saveProgress(book.id, progress);
        setSaved(true);
      }, 600);
    },
    [book.id],
  );

  // Where each chapter sits in the whole book, by its length in words: a
  // three-paragraph chapter isn't worth as much as a long one in "% lido",
  // and the chapter bar shows chapters at their real size.
  const bookMap = useMemo(() => {
    const words = book.chapters.map((c) =>
      c.paragraphs.reduce((n: number, p: string) => n + (p.match(/\S+/g)?.length ?? 0), 0),
    );
    const sized = words.map((w) => Math.max(40, w));
    const total = sized.reduce((a, b) => a + b, 0) || 1;
    const weights = sized.map((w) => w / total);
    const starts: number[] = [];
    let acc = 0;
    for (const w of weights) {
      starts.push(acc);
      acc += w;
    }
    const n = weights.length;
    const toFraction = (ch: number, r: number) => {
      const i = Math.max(0, Math.min(n - 1, ch));
      return Math.min(1, (starts[i] ?? 0) + (weights[i] ?? 0) * Math.max(0, Math.min(1, r)));
    };
    const fromFraction = (v: number) => {
      const x = Math.max(0, Math.min(1, v));
      let i = n - 1;
      while (i > 0 && (starts[i] ?? 0) > x) i--;
      const w = weights[i] || 1;
      return { chapter: i, ratio: Math.max(0, Math.min(1, (x - (starts[i] ?? 0)) / w)) };
    };
    return { weights, starts, toFraction, fromFraction };
  }, [book.chapters]);

  const makeProgress = useCallback(
    (
      nextChapterIndex: number,
      nextScrollRatio: number,
      page?: { index: number; count: number },
    ): ReadingProgress => ({
      chapterIndex: nextChapterIndex,
      scrollRatio: nextScrollRatio,
      overallRatio: bookMap.toFraction(nextChapterIndex, nextScrollRatio),
      chapterCount: book.chapters.length,
      ...(page ? { pageIndex: page.index, pageCount: page.count } : {}),
      completedChapterIndexes,
      bookCompletionRecorded,
      updatedAt: Date.now(),
    }),
    [book.chapters.length, bookCompletionRecorded, completedChapterIndexes, bookMap],
  );

  const onScroll = useCallback(() => {
    const el = contentRef.current;
    if (!el) return;
    const denom = el.scrollHeight - el.clientHeight;
    const r = denom > 0 ? el.scrollTop / denom : 0;
    setScrollRatio(r);
    queueSave(makeProgress(chapterIndex, r));
  }, [chapterIndex, makeProgress, queueSave]);

  const goto = useCallback(
    (i: number, edgeRatio: 0 | 1 = 0) => {
      const clamped = Math.max(0, Math.min(book.chapters.length - 1, i));
      setChapterIndex(clamped);
      chapterStartedAtRef.current = Date.now();
      setScrollRatio(edgeRatio);
      setChapterCompletionOpen(false);
      setActiveHighlightId(null);
      setSelectedPassage(null);
      setEditingNoteFor(null);
      if (settings.mode === "paginated") {
        // Consumed by the page-measurement effect below once it knows how
        // many pages the newly-loaded chapter actually has — edgeRatio 1
        // means "land on the last page" (flipping backward into a chapter
        // should feel like arriving at its end, not its start).
        pendingRatioRef.current = edgeRatio;
      } else {
        requestAnimationFrame(() => {
          const el = contentRef.current;
          if (el)
            el.scrollTo({
              top: edgeRatio * (el.scrollHeight - el.clientHeight),
              behavior: "instant" as ScrollBehavior,
            });
        });
      }
      queueSave(makeProgress(clamped, edgeRatio));
      setTocOpen(false);
    },
    [book.chapters.length, makeProgress, queueSave, settings.mode],
  );

  /** Lands on any position: a chapter plus a 0–1 ratio inside it. Used by
   * bookmarks, highlights, search results and the location scrubber, in
   * both paginated and scroll modes (and within the current chapter). */
  const jumpTo = useCallback(
    (targetChapter: number, ratio: number) => {
      const clamped = Math.max(0, Math.min(book.chapters.length - 1, targetChapter));
      const r = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
      setTocOpen(false);
      setSelectedPassage(null);
      setActiveHighlightId(null);
      setChapterCompletionOpen(false);
      if (settings.mode === "paginated") {
        if (clamped === chapterIndex) {
          const el = contentRef.current;
          if (!el || pageWidthPx <= 0) return;
          const target = Math.round(r * Math.max(0, pageCount - 1));
          isProgrammaticScroll.current = true;
          el.scrollTo({ left: target * pageWidthPx, behavior: "instant" as ScrollBehavior });
          setPageIndex(target);
          const nr = pageCount > 1 ? target / (pageCount - 1) : 0;
          setScrollRatio(nr);
          queueSave(makeProgress(clamped, nr, { index: target, count: pageCount }));
          setTimeout(() => {
            isProgrammaticScroll.current = false;
          }, 200);
        } else {
          pendingRatioRef.current = r;
          chapterStartedAtRef.current = Date.now();
          setChapterIndex(clamped);
          setScrollRatio(r);
          queueSave(makeProgress(clamped, r));
        }
        return;
      }
      if (clamped !== chapterIndex) chapterStartedAtRef.current = Date.now();
      setChapterIndex(clamped);
      setScrollRatio(r);
      queueSave(makeProgress(clamped, r));
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const el = contentRef.current;
          if (el) el.scrollTo({ top: r * (el.scrollHeight - el.clientHeight) });
        }),
      );
    },
    [
      book.chapters.length,
      chapterIndex,
      makeProgress,
      pageCount,
      pageWidthPx,
      queueSave,
      settings.mode,
    ],
  );

  // Read on another device while this one waited in the background: offer
  // to pick up from there when the app comes back (never jumps on its own).
  const herePosRef = useRef({ chapterIndex, scrollRatio });
  herePosRef.current = { chapterIndex, scrollRatio };
  const jumpToRef = useRef(jumpTo);
  jumpToRef.current = jumpTo;
  useEffect(() => {
    if (!hydrated) return;
    let busy = false;
    let offered = 0;
    const check = async () => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      const mine = loadProgressLocal(book.id)?.updatedAt ?? 0;
      const remote = await peekRemoteProgress(book.id);
      busy = false;
      if (!remote || remote.updatedAt <= mine + 1000 || remote.updatedAt === offered) return;
      let ch = remote.chapterIndex;
      let ratio = remote.scrollRatio;
      if (
        remote.chapterCount &&
        remote.chapterCount !== book.chapters.length &&
        typeof remote.overallRatio === "number"
      ) {
        const at = bookMap.fromFraction(remote.overallRatio);
        ch = at.chapter;
        ratio = at.ratio;
      }
      const here = herePosRef.current;
      if (ch === here.chapterIndex && Math.abs(ratio - here.scrollRatio) < 0.04) return;
      offered = remote.updatedAt;
      const pct = Math.round(bookMap.toFraction(ch, ratio) * 100);
      toast(`Você leu em outro aparelho`, {
        id: "progress-elsewhere",
        description: `Parou no capítulo ${romanize(ch + 1)}, ${pct}% do livro.`,
        duration: 12000,
        action: { label: "Ir para lá", onClick: () => jumpToRef.current(ch, ratio) },
      });
    };
    const onVisible = () => void check();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    window.addEventListener("online", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("online", onVisible);
    };
  }, [hydrated, book.id, book.chapters.length, bookMap]);

  /** Reaching the end records the chapter once and advances immediately.
   * Chapter indices are persisted with progress, making reloads, back/next
   * navigation and a second device idempotent instead of XP-generating. */
  const completeCurrentChapter = useCallback(() => {
    if (completingChapter) return;
    const chapterAlreadyCompleted = completedChapterIndexes.includes(chapterIndex);
    const isLastChapter = chapterIndex === book.chapters.length - 1;
    const nextCompleted = chapterAlreadyCompleted
      ? completedChapterIndexes
      : [...completedChapterIndexes, chapterIndex].sort((a, b) => a - b);

    setCompletingChapter(true);
    setCompletedChapterIndexes(nextCompleted);
    const didRecordBook = bookCompletionRecorded || !isLastChapter;
    if (isLastChapter) setBookCompletionRecorded(true);

    const progress: ReadingProgress = {
      ...makeProgress(chapterIndex, scrollRatio, { index: pageIndex, count: pageCount }),
      completedChapterIndexes: nextCompleted,
      bookCompletionRecorded: isLastChapter ? true : bookCompletionRecorded,
      updatedAt: Date.now(),
    };
    // Completion is an important boundary: write now rather than waiting
    // for the normal debounce. `saveProgress` remains local-first offline.
    saveProgress(book.id, progress);

    if (!chapterAlreadyCompleted) {
      const minutes = Math.max(1, Math.round((Date.now() - chapterStartedAtRef.current) / 60_000));
      void recordGamificationMilestone("chapter-completed", `${book.id}:${chapterIndex}`, {
        chapterIndex,
        chapterCount: book.chapters.length,
        readingMinutes: minutes,
        pagesRead: Math.max(1, pageCount),
      });
    }
    if (isLastChapter) {
      void setLibraryStatus(uid, slugFor(book.title, book.author), "concluido").catch((err) =>
        console.warn("[reader] failed to mark book as completed in library", err),
      );
      if (!didRecordBook)
        void recordGamificationMilestone("book-completed", slugFor(book.title, book.author));
      toast.success("Livro concluído. Sua estante foi atualizada.");
    }

    setCompletingChapter(false);
    if (isLastChapter) {
      setChapterCompletionOpen(false);
      return;
    }
    goto(chapterIndex + 1, 0);
  }, [
    book.chapters.length,
    book.id,
    book.author,
    book.title,
    bookCompletionRecorded,
    chapterIndex,
    completedChapterIndexes,
    completingChapter,
    goto,
    makeProgress,
    pageCount,
    pageIndex,
    scrollRatio,
    uid,
  ]);

  // Track the container's visible width — each CSS column is set to
  // exactly this wide, so precisely one page shows in the viewport at a
  // time (rather than "roughly this size", which is what column-width
  // alone would give you, and could show 2+ pages side by side on a wide
  // screen).
  useEffect(() => {
    if (settings.mode !== "paginated") return;
    const el = contentRef.current;
    if (!el) return;
    const update = () => setPageWidthPx(el.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [settings.mode]);

  // Recompute how many pages the current chapter takes at this width/font/
  // spacing, and land on the right one — either a restored/edge position
  // from `goto`, or roughly where we already were if just the font size
  // (etc.) changed under our feet.
  useEffect(() => {
    if (settings.mode !== "paginated" || pageWidthPx <= 0) return;
    const el = contentRef.current;
    if (!el) return;
    const raf = requestAnimationFrame(() => {
      // Measure without the previous chapter's end spacer.
      if (scrollPadRef.current) scrollPadRef.current.style.left = "0px";
      const rawPages = el.scrollWidth / pageWidthPx;
      const wholePages = Math.floor(rawPages);
      const remainder = rawPages - wholePages;
      // Browsers can report scrollWidth a few px past an exact multiple of
      // the measured page width (column-width is a hint, not an exact
      // contract), and naive rounding turns that sliver into a whole
      // extra, nearly-blank trailing page — especially visible on
      // image-heavy chapters (comics, illustrated books) where one page
      // is mostly a single picture. Only count the partial page if it
      // holds a meaningful chunk of content.
      const count = Math.max(1, remainder > 0.12 ? wholePages + 1 : Math.max(wholePages, 1));
      setPageCount(count);
      // The last page/spread may be only partly filled (an odd column in
      // the two-page view): stretch the scroll area so it can be reached
      // exactly, instead of being clamped and repeating the previous page.
      const pad = scrollPadRef.current;
      if (pad) {
        const need = el.scrollWidth < count * pageWidthPx - 1;
        pad.style.left = need ? `${count * pageWidthPx - 1}px` : "0px";
      }
      const pendingRatio = pendingRatioRef.current;
      const target =
        pendingRatio !== null
          ? Math.round(pendingRatio * (count - 1))
          : Math.min(pageIndex, count - 1);
      pendingRatioRef.current = null;
      el.scrollTo({ left: target * pageWidthPx, behavior: "instant" as ScrollBehavior });
      setPageIndex(target);
      const art = articleRef.current;
      if (chapterFadeRef.current && art) {
        chapterFadeRef.current = false;
        art.style.opacity = "";
        art.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: "ease-out" });
      }
    });
    return () => cancelAnimationFrame(raf);
    // pageIndex is read but intentionally not a dependency — it would
    // fight the "stay near current position" logic above on every page turn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    settings.mode,
    pageWidthPx,
    chapterIndex,
    settings.fontSize,
    settings.lineHeight,
    settings.margin,
    settings.maxWidth,
    settings.font,
    restoreTick,
  ]);

  // iOS Safari turns a drag from the screen edge into "go back a page in
  // history", sliding the previous screen in over the book. Cancelling the
  // touch at the edges stops that; taps there are re-sent as clicks so the
  // edge controls (back button, page zones) keep working.
  useEffect(() => {
    if (settings.mode !== "paginated") return;
    const EDGE = 22;
    let start: { x: number; y: number; t: number } | null = null;
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t || e.touches.length > 1) return;
      if (t.clientX > EDGE && t.clientX < window.innerWidth - EDGE) {
        start = null;
        return;
      }
      // Panels, sheets and fields keep their native behaviour.
      const el = e.target as Element | null;
      if (el?.closest?.("[role=dialog], input, textarea, select, [contenteditable]")) return;
      if (e.cancelable) e.preventDefault();
      start = { x: t.clientX, y: t.clientY, t: performance.now() };
    };
    const onEnd = (e: TouchEvent) => {
      const s = start;
      start = null;
      const t = e.changedTouches[0];
      if (!s || !t) return;
      if (Math.hypot(t.clientX - s.x, t.clientY - s.y) < 10 && performance.now() - s.t < 600) {
        // A real click at the same spot (HTMLElement.click() would carry
        // no coordinates, and page zones read where the tap landed).
        document.elementFromPoint(t.clientX, t.clientY)?.dispatchEvent(
          new MouseEvent("click", {
            bubbles: true,
            cancelable: true,
            view: window,
            clientX: t.clientX,
            clientY: t.clientY,
            screenX: t.screenX,
            screenY: t.screenY,
          }),
        );
      }
    };
    document.addEventListener("touchstart", onStart, { passive: false, capture: true });
    document.addEventListener("touchend", onEnd, { capture: true });
    return () => {
      document.removeEventListener("touchstart", onStart, { capture: true });
      document.removeEventListener("touchend", onEnd, { capture: true });
    };
  }, [settings.mode]);

  const turnStyle = resolveTurnStyle(settings);

  // Lands the real column on `targetPage` (instantly — any animation has
  // already been played by the turn stage on top of it).
  const commitPage = useCallback(
    (targetPage: number) => {
      const el = contentRef.current;
      if (!el || pageWidthPx <= 0) return;
      isProgrammaticScroll.current = true;
      el.scrollTo({ left: targetPage * pageWidthPx, behavior: "instant" as ScrollBehavior });
      setPageIndex(targetPage);
      const r = pageCount > 1 ? targetPage / (pageCount - 1) : 0;
      setScrollRatio(r);
      queueSave(makeProgress(chapterIndex, r, { index: targetPage, count: pageCount }));
      setTimeout(() => {
        isProgrammaticScroll.current = false;
      }, 150);
      if (settings.einkRefresh) {
        pagesTurnedRef.current += 1;
        if (pagesTurnedRef.current % 6 === 0) {
          setEinkFlash(true);
          setTimeout(() => setEinkFlash(false), 140);
        }
      }
    },
    [chapterIndex, makeProgress, pageCount, pageWidthPx, queueSave, settings.einkRefresh],
  );

  const finishTurn = useCallback(
    (target: number | null) => {
      if (target !== null) commitPage(target);
      // One frame later, so the real column is already in place underneath.
      requestAnimationFrame(() => {
        setTurn(null);
        isPageTurningRef.current = false;
        dragRef.current = null;
      });
    },
    [commitPage],
  );

  /** Mounts the turn stage for a one-page move. False when not animating. */
  const beginTurn = useCallback(
    (target: number, mode: "auto" | "drag"): boolean => {
      const article = articleRef.current;
      if (turnStyle === "instantaneo" || !article || pageWidthPx <= 0 || isPageTurningRef.current) {
        return false;
      }
      isPageTurningRef.current = true;
      turnModeRef.current = mode;
      const scroller = contentRef.current;
      const cut = scroller
        ? sliceForTurn(
            article,
            scroller,
            pageWidthPx,
            parseFloat(getComputedStyle(scroller).columnWidth) || pageWidthPx,
            pageIndex,
            target,
          )
        : null;
      setTurn({
        from: pageIndex,
        to: target,
        style: turnStyle,
        snapshot: cut?.html ?? article.outerHTML,
        base: cut?.base ?? 0,
      });
      return true;
    },
    [pageIndex, pageWidthPx, turnStyle],
  );

  // Plays an automatic turn (keys, taps, buttons) once the stage is mounted.
  useEffect(() => {
    if (!turn) return;
    if (turnModeRef.current === "drag") {
      stageRef.current?.set(dragRef.current?.p ?? 0);
      return;
    }
    const done = () => finishTurn(turn.to);
    let cancelled = false;
    const start = () => {
      if (cancelled) return;
      cancelTweenRef.current =
        stageRef.current?.play(0, 1, TURN_MS[turn.style], done) ??
        tween(0, 1, TURN_MS[turn.style], (p) => stageRef.current?.set(p), done);
    };
    // Pictures on the two pages are decoded first (a few ms when cached),
    // so no image pops in mid-turn. Text-only pages start at once.
    const ready = stageRef.current?.ready();
    if (ready) void ready.then(start);
    else start();
    return () => {
      cancelled = true;
      cancelTweenRef.current?.();
    };
  }, [turn, finishTurn]);

  useEffect(
    () => () => {
      cancelTweenRef.current?.();
      isPageTurningRef.current = false;
    },
    [],
  );

  // Crossing into another chapter: the current page slides (or fades) away
  // as a compositor animation started *before* the new chapter is laid
  // out, so the motion never stops even while the browser is busy; the
  // new chapter then fades in as soon as it has been measured.
  const chapterFadeRef = useRef(false);
  const crossChapter = useCallback(
    (dir: 1 | -1, go: () => void) => {
      const scroller = contentRef.current;
      const article = articleRef.current;
      const host = scroller?.parentElement;
      if (
        turnStyle === "instantaneo" ||
        !scroller ||
        !article ||
        !host ||
        pageWidthPx <= 0 ||
        typeof article.animate !== "function"
      ) {
        go();
        return;
      }
      const pageTheme = THEME_STYLES[settings.theme];
      const colW = parseFloat(getComputedStyle(scroller).columnWidth) || pageWidthPx;
      const cut = sliceForTurn(article, scroller, pageWidthPx, colW, pageIndex, pageIndex);
      const overlay = document.createElement("div");
      overlay.setAttribute("aria-hidden", "true");
      Object.assign(overlay.style, {
        position: "absolute",
        inset: "0",
        zIndex: "5",
        overflow: "hidden",
        pointerEvents: "none",
        background: pageTheme.bg,
        color: pageTheme.fg,
        contain: "strict",
        willChange: "transform, opacity",
      });
      const page = document.createElement("div");
      Object.assign(page.style, {
        width: `${pageWidthPx}px`,
        height: "100%",
        columnWidth: `${colW}px`,
        columnGap: "0px",
        columnFill: "auto",
        padding: PAGE_PADDING,
        boxSizing: "border-box",
        transform: `translateX(${-(cut ? pageIndex - cut.base : pageIndex) * pageWidthPx}px)`,
      });
      // A copy of our own rendered page, never raw book markup.
      page.innerHTML = cut?.html ?? article.outerHTML;
      overlay.appendChild(page);
      host.appendChild(overlay);
      isPageTurningRef.current = true;
      article.style.opacity = "0";
      chapterFadeRef.current = true;
      const frames =
        turnStyle === "esmaecer"
          ? [{ opacity: 1 }, { opacity: 0 }]
          : [
              { transform: "translateX(0)", opacity: 1 },
              { transform: `translateX(${dir > 0 ? -100 : 100}%)`, opacity: 0.4 },
            ];
      requestAnimationFrame(() => {
        const anim = overlay.animate(frames, {
          duration: turnStyle === "esmaecer" ? 260 : 440,
          easing: "cubic-bezier(0.65, 0, 0.35, 1)",
          fill: "forwards",
        });
        anim.onfinish = () => overlay.remove();
        anim.oncancel = () => overlay.remove();
        // Let the compositor take the animation before the heavy layout.
        setTimeout(() => {
          isPageTurningRef.current = false;
          go();
        }, 32);
        // Never leave the page hidden if the new chapter can't be measured.
        setTimeout(() => {
          if (chapterFadeRef.current) {
            chapterFadeRef.current = false;
            article.style.opacity = "";
          }
        }, 2500);
      });
    },
    [pageIndex, pageWidthPx, settings.theme, turnStyle],
  );

  const goToPage = useCallback(
    (targetPage: number) => {
      const selection = window.getSelection();
      if (
        Date.now() < suppressPageNavigationUntilRef.current ||
        (selection && !selection.isCollapsed)
      ) {
        return;
      }
      if (isPageTurningRef.current) return;
      if (targetPage < 0) {
        if (chapterIndex > 0) crossChapter(-1, () => goto(chapterIndex - 1, 1));
        return;
      }
      if (targetPage >= pageCount) {
        if (chapterIndex === book.chapters.length - 1) setChapterCompletionOpen(true);
        else crossChapter(1, completeCurrentChapter);
        return;
      }
      if (Math.abs(targetPage - pageIndex) === 1 && beginTurn(targetPage, "auto")) return;
      commitPage(targetPage);
    },
    [
      beginTurn,
      book.chapters.length,
      chapterIndex,
      commitPage,
      completeCurrentChapter,
      crossChapter,
      goto,
      pageCount,
      pageIndex,
    ],
  );

  const dismissPageGestureHint = useCallback(() => {
    setShowPageGestureHint(false);
    try {
      localStorage.setItem(PAGE_GESTURE_HINT_KEY, "seen");
    } catch {
      // Private browsing can disable storage. The hint is still harmless.
    }
  }, []);

  // Page turns are deliberate rather than a raw horizontal scrollbar: a
  // lateral gesture advances exactly one virtual page, with the same paper
  // leaf animation used by the keyboard and the edge controls.
  /** Page mode on a touch screen: the reader does its own text selection. */
  const [coarse, setCoarse] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia?.("(pointer: coarse)");
    if (!mq) return;
    setCoarse(mq.matches);
    const on = () => setCoarse(mq.matches);
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  const touchSelect = coarse && settings.mode === "paginated";
  const selectBusyRef = useRef(false);
  /** A selection handle is being dragged: the action bar steps aside. */
  const [selAdjusting, setSelAdjusting] = useState(false);
  const selectGuardRef = useRef(0);
  const barOpenRef = useRef(false);
  barOpenRef.current = !!(selectedPassage || activeHighlightId);
  /** When a touch last put the selection bar away (that tap does nothing else). */
  const dismissTapRef = useRef(0);
  const handlePaginatedTouchStart = useCallback((event: React.TouchEvent<HTMLDivElement>) => {
    if (event.target instanceof Element && event.target.closest("[data-reader-action='true']")) {
      dragRef.current = null;
      return;
    }
    if (!window.getSelection()?.isCollapsed || isPageTurningRef.current) {
      suppressPageNavigationUntilRef.current = Date.now() + 700;
      dragRef.current = null;
      return;
    }
    // The system already dropped the selection (a tap elsewhere): its bar
    // goes too, and the page is free to turn again. That tap only puts the
    // bar away (no page turn, no controls); a swipe still turns.
    if (barOpenRef.current) {
      dismissTapRef.current = Date.now();
      setSelectedPassage(null);
      setActiveHighlightId(null);
    }
    const touch = event.touches[0];
    // Both edges start a page turn alike: the browser's own "back" swipe
    // is already cancelled at the screen edges (see the edge guard), so a
    // drag from the left edge turns back just as one from the right turns
    // forward.
    dragRef.current = touch
      ? { x: touch.clientX, y: touch.clientY, t: performance.now(), active: false, dir: 1, p: 0 }
      : null;
  }, []);

  // Folha / Deslizar follow the finger: the page moves with it and only
  // turns for real when you let go past a quarter (or flick).
  // In the browser (not the installed app), Safari scrolls and rubber-bands
  // the page *behind* the reader when a finger moves vertically — the whole
  // book slid down while you dragged a page. While reading, the document is
  // pinned, and in page mode every move belongs to the page turn.
  const touchAreaRef = useRef<HTMLDivElement>(null);
  useLockDocumentScroll();
  useEffect(() => {
    const el = touchAreaRef.current;
    if (!el || settings.mode !== "paginated") return;
    const onMove = (e: TouchEvent) => {
      if (e.touches.length !== 1 || !e.cancelable) return; // pinch stays free
      const t = e.target as Element | null;
      if (t?.closest?.("[role=dialog], input, textarea, select, [contenteditable]")) return;
      // Only once a page turn is under way: before that the touch may be
      // the start of a long press, and the system's text selection (loupe,
      // handles) must get it untouched.
      if (!dragRef.current?.active) return;
      e.preventDefault();
    };
    el.addEventListener("touchmove", onMove, { passive: false });
    return () => el.removeEventListener("touchmove", onMove);
  }, [settings.mode]);

  const handlePaginatedTouchMove = useCallback(
    (event: React.TouchEvent<HTMLDivElement>) => {
      const d = dragRef.current;
      const touch = event.touches[0];
      if (!d || !touch) return;
      if (selectBusyRef.current) {
        dragRef.current = null;
        return;
      }
      const dx = touch.clientX - d.x;
      const dy = touch.clientY - d.y;
      if (!d.active) {
        if (Math.abs(dx) < 10 || Math.abs(dx) <= Math.abs(dy) * 1.2) return;
        if (!window.getSelection()?.isCollapsed) return;
        const dir: 1 | -1 = dx < 0 ? 1 : -1;
        const target = pageIndex + dir;
        const followable = turnStyle === "folha" || turnStyle === "deslizar";
        if (!followable || target < 0 || target >= pageCount) return;
        d.dir = dir;
        d.target = target;
        d.active = beginTurn(target, "drag");
        if (!d.active) return;
      }
      const width = contentRef.current?.clientWidth ?? 360;
      d.p = Math.max(0, Math.min(1, (-dx * d.dir) / (width * 0.85)));
      stageRef.current?.set(d.p);
    },
    [beginTurn, pageCount, pageIndex, turnStyle],
  );

  const handlePaginatedTouchEnd = useCallback(
    (event: React.TouchEvent<HTMLDivElement>) => {
      const d = dragRef.current;
      const touch = event.changedTouches[0];
      if (!d || !touch) return;
      if (!d.active && (selectBusyRef.current || Date.now() < selectGuardRef.current)) {
        dragRef.current = null;
        return;
      }
      const dx = touch.clientX - d.x;
      const dy = touch.clientY - d.y;

      // Read the turn from a ref: on a fast swipe the finger can lift before
      // React has committed the stage, and the leaf must still settle.
      if (d.active) {
        const style =
          turnRef.current?.style ?? (turnStyle === "instantaneo" ? "deslizar" : turnStyle);
        const elapsed = Math.max(1, performance.now() - d.t);
        const flick = Math.abs(dx) / elapsed > 0.5 && Math.sign(-dx) === d.dir;
        const complete = d.p > 0.25 || flick;
        const ms = TURN_MS[style] * (complete ? 1 - d.p : d.p) + 120;
        const target = turnRef.current?.to ?? d.target ?? null;
        suppressPageNavigationUntilRef.current = Date.now() + 450;
        const settle = () => finishTurn(complete ? target : null);
        cancelTweenRef.current =
          stageRef.current?.play(d.p, complete ? 1 : 0, ms, settle) ??
          tween(d.p, complete ? 1 : 0, ms, (p) => stageRef.current?.set(p), settle);
        if (complete) dismissPageGestureHint();
        return;
      }
      dragRef.current = null;

      const selection = window.getSelection();
      if (
        Date.now() < suppressPageNavigationUntilRef.current ||
        (selection && !selection.isCollapsed)
      ) {
        suppressPageNavigationUntilRef.current = Date.now() + 700;
        return;
      }
      // Ignore taps, text-selection gestures, and mostly vertical motions.
      if (Math.abs(dx) < 44 || Math.abs(dx) <= Math.abs(dy) * 1.2) return;
      dismissPageGestureHint();
      // Like a paper book (and a Kindle): swipe left for the next page.
      goToPage(pageIndex + (dx < 0 ? 1 : -1));
    },
    [dismissPageGestureHint, finishTurn, goToPage, pageIndex, turnStyle],
  );

  // The browser can take over a long edge-to-edge drag (touchcancel). Let
  // the leaf fall back instead of leaving the page stuck mid-turn.
  const handlePaginatedTouchCancel = useCallback(() => {
    const d = dragRef.current;
    if (!d?.active) {
      dragRef.current = null;
      return;
    }
    cancelTweenRef.current?.();
    cancelTweenRef.current = tween(
      d.p,
      0,
      TURN_MS[turnRef.current?.style ?? "deslizar"] * d.p + 120,
      (p) => stageRef.current?.set(p),
      () => finishTurn(null),
    );
  }, [finishTurn]);

  // Safety net: a drag turn with no finger on the page settles on its own.
  useEffect(() => {
    if (!turn || turnModeRef.current !== "drag") return;
    const id = window.setInterval(() => {
      if (turnRef.current === turn && !dragRef.current) finishTurn(null);
    }, 1500);
    return () => window.clearInterval(id);
  }, [turn, finishTurn]);

  useEffect(() => {
    if (!hydrated || settings.mode !== "paginated") return;
    try {
      if (localStorage.getItem(PAGE_GESTURE_HINT_KEY) !== "seen") {
        setShowPageGestureHint(true);
      }
    } catch {
      setShowPageGestureHint(true);
    }
  }, [hydrated, settings.mode]);

  // Native swipe/drag is left free (no CSS scroll-snap — it can't target
  // individual CSS-column boundaries), then snapped to the nearest page
  // once the gesture settles. Skipped while a `goToPage` call is already
  // animating its own scroll, so the two don't fight each other.
  const onPaginatedScroll = useCallback(() => {
    if (isProgrammaticScroll.current) return;
    // Dragging a selection handle makes the browser scroll the columns to
    // follow it (half of the next page slid in). The page stays put.
    const sel = window.getSelection();
    const el0 = contentRef.current;
    if (el0 && sel && !sel.isCollapsed && sel.anchorNode && el0.contains(sel.anchorNode)) {
      const want = pageIndex * pageWidthPx;
      if (Math.abs(el0.scrollLeft - want) > 1) el0.scrollLeft = want;
      return;
    }
    if (snapTimer.current) clearTimeout(snapTimer.current);
    snapTimer.current = setTimeout(() => {
      const el = contentRef.current;
      if (!el || pageWidthPx <= 0) return;
      const nearest = Math.max(0, Math.min(pageCount - 1, Math.round(el.scrollLeft / pageWidthPx)));
      if (Math.abs(el.scrollLeft - nearest * pageWidthPx) > 2) {
        el.scrollTo({ left: nearest * pageWidthPx, behavior: "smooth" });
      }
      setPageIndex(nearest);
      const r = pageCount > 1 ? nearest / (pageCount - 1) : 0;
      setScrollRatio(r);
      queueSave(makeProgress(chapterIndex, r, { index: nearest, count: pageCount }));
    }, 120);
  }, [pageWidthPx, pageCount, pageIndex, chapterIndex, makeProgress, queueSave]);

  // Keyboard: arrows/space/PageUp/PageDown turn pages (or scroll), and
  // single letters open the main tools — ignored while typing.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const tag = (document.activeElement?.tagName ?? "").toLowerCase();
      if (tag === "input" || tag === "textarea" || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = contentRef.current;
      const forward =
        e.key === "ArrowRight" || e.key === "PageDown" || (e.key === " " && !e.shiftKey);
      const back = e.key === "ArrowLeft" || e.key === "PageUp" || (e.key === " " && e.shiftKey);
      if (forward || back) {
        e.preventDefault();
        if (settings.mode === "paginated") goToPage(pageIndex + (forward ? 1 : -1));
        else el?.scrollBy({ top: (forward ? 1 : -1) * el.clientHeight * 0.88, behavior: "smooth" });
        return;
      }
      const k = e.key.toLowerCase();
      if (k === "escape") {
        setTocOpen(false);
        setPanelOpen(false);
        setShortcutsOpen(false);
      } else if (k === "t") {
        setTocTab("toc");
        setTocOpen((v) => !v);
      } else if (k === "v" && settings.mode === "paginated") {
        setOverviewOpen((v) => !v);
      } else if (k === "o") {
        setListenOpen((v) => !v);
      } else if (k === "/" || k === "f") {
        e.preventDefault();
        setTocTab("search");
        setTocOpen(true);
      } else if (k === "a") {
        setPanelOpen((v) => !v);
      } else if (k === "m") {
        void handleAddBookmark();
      } else if (k === "?") {
        setShortcutsOpen((v) => !v);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // handleAddBookmark is recreated every render; the latest one is fine.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.mode, pageIndex, goToPage]);

  // Ambient sound: browsers only allow audio after a gesture, so a saved
  // soundscape starts on the reader's first tap/key, and stops on exit.
  useEffect(() => {
    if (!hydrated) return;
    const kind = settings.ambient ?? "off";
    if (kind === "off") {
      stopAmbient();
      return;
    }
    const start = () => setAmbient(kind, settings.ambientVolume ?? 0.35);
    window.addEventListener("pointerdown", start, { once: true });
    window.addEventListener("keydown", start, { once: true });
    return () => {
      window.removeEventListener("pointerdown", start);
      window.removeEventListener("keydown", start);
    };
  }, [hydrated, settings.ambient, settings.ambientVolume]);
  useEffect(() => () => stopAmbient(), []);

  const theme = THEME_STYLES[settings.theme];
  pageBgRef.current = theme.bg;
  // As the pull sheet rises, the page recedes behind it like a card (iOS
  // style): it shrinks a touch, drops, rounds its corners and the room
  // around it darkens. Written straight to the DOM — no re-render per frame.
  // It moves the page's frame (not the scrolling page inside it), and once
  // the frame has its own layer it keeps it: tearing the layer down at the
  // end of the close is what made Safari flash the whole page.
  const applyRecede = useCallback((p: number) => {
    const frame = touchAreaRef.current;
    const root = readerRootRef.current;
    if (!frame || !root) return;
    const bg = pageBgRef.current;
    const k = Math.max(0, Math.min(1, p));
    if (k <= 0.002) {
      if (!frame.style.transform) return;
      frame.style.transform = "translate3d(0, 0, 0) scale(1)";
      frame.style.borderRadius = "0px";
      frame.style.boxShadow = "none";
      frame.style.backgroundColor = bg;
      root.style.backgroundColor = bg;
      root.style.transitionProperty = "";
      return;
    }
    root.style.transitionProperty = "none";
    frame.style.transformOrigin = "50% 0%";
    frame.style.transform = `translate3d(0, ${(k * 14).toFixed(2)}px, 0) scale(${(1 - k * 0.07).toFixed(4)})`;
    frame.style.borderRadius = `${(k * 28).toFixed(2)}px`;
    frame.style.backgroundColor = bg;
    frame.style.boxShadow = `0 26px 70px -26px rgba(0,0,0,${(k * 0.6).toFixed(3)})`;
    root.style.backgroundColor = `color-mix(in srgb, #0b0b0d ${(k * 100).toFixed(1)}%, ${bg})`;
  }, []);
  useMotionValueEvent(sheetPull, "change", applyRecede);
  // Switching theme from the sheet repaints the receded page too.
  useEffect(() => {
    if (touchAreaRef.current?.style.transform) applyRecede(sheetPull.get());
  }, [theme.bg, applyRecede, sheetPull]);
  // The status bar (iPhone) wears the page colour while reading, and the
  // app's own colour comes back on the way out.
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    const prev = meta?.getAttribute("content");
    meta?.setAttribute("content", theme.bg);
    const html = document.documentElement;
    const prevBg = html.style.backgroundColor;
    html.style.backgroundColor = theme.bg;
    return () => {
      if (prev) meta?.setAttribute("content", prev);
      html.style.backgroundColor = prevBg;
    };
  }, [theme.bg]);
  // "Ortografia atualizada": old Portuguese editions in today's spelling.
  // Only what is shown changes — highlights are saved against the original.
  const oldSpelling = useMemo(
    () =>
      languageOfBook(book) === "pt" &&
      looksOldSpelling(book.chapters.slice(0, 8).flatMap((c) => c.paragraphs)),
    [book],
  );
  const modernOn = oldSpelling && !!settings.modernSpelling;
  const [spellTable, setSpellTable] = useState<SpellingTable | null>(null);
  useEffect(() => {
    if (!modernOn || spellTable) return;
    let alive = true;
    loadSpellingTable()
      .then((t) => alive && setSpellTable(t))
      .catch(() => {
        if (alive) toast.error("Não deu para carregar a ortografia atualizada agora.");
      });
    return () => {
      alive = false;
    };
  }, [modernOn, spellTable]);
  // Once per device: a book in the old spelling offers today's.
  useEffect(() => {
    if (!hydrated || !oldSpelling || settings.modernSpelling) return;
    const KEY = "bookverse:spelling-hint";
    try {
      if (localStorage.getItem(KEY)) return;
    } catch {
      return;
    }
    const id = window.setTimeout(() => {
      try {
        localStorage.setItem(KEY, "seen");
      } catch {
        /* private mode: shown again next time, harmless */
      }
      toast("Grafia de época", {
        id: "spelling-hint",
        description:
          "Este livro está escrito como na edição original (elle, póde). Quer ler na ortografia de hoje?",
        duration: 12000,
        action: {
          label: "Atualizar",
          onClick: () =>
            setSettings((s) => ({ ...s, modernSpelling: true, updatedAt: Date.now() })),
        },
      });
    }, 4500);
    return () => window.clearTimeout(id);
  }, [hydrated, oldSpelling, settings.modernSpelling]);
  const rawChapter = book.chapters[chapterIndex];
  const modernParas = useMemo<ModernText[] | null>(
    () =>
      modernOn && spellTable && rawChapter
        ? rawChapter.paragraphs.map((p) => modernize(p, spellTable))
        : null,
    [modernOn, spellTable, rawChapter],
  );
  const chapter = useMemo(
    () =>
      modernParas && spellTable && rawChapter
        ? {
            ...rawChapter,
            title: modernize(rawChapter.title, spellTable).text,
            paragraphs: modernParas.map((m) => m.text),
          }
        : rawChapter,
    [modernParas, spellTable, rawChapter],
  );
  /** Offset in the shown text → offset in the original (what is saved). */
  const savedOffset = (pi: number, off: number, edge: "start" | "end") => {
    const m = modernParas?.[pi];
    return m ? toOriginalOffset(m, off, edge) : off;
  };
  // "Luz quente à noite": warms the page by itself from 20h to 6h.
  const [nightHours, setNightHours] = useState(false);
  useEffect(() => {
    const check = () => {
      const h = new Date().getHours();
      setNightHours(h >= 20 || h < 6);
    };
    check();
    const id = setInterval(check, 5 * 60_000);
    return () => clearInterval(id);
  }, []);
  const effectiveWarmth = Math.max(settings.warmth ?? 0, settings.autoWarm && nightHours ? 35 : 0);
  const darkPage =
    settings.theme === "gray" || settings.theme === "dark" || settings.theme === "amoled";
  // The app's own surfaces around the page (mockups 09–11).
  const chrome = darkPage
    ? {
        bar: "rgba(24,24,27,.92)",
        card: "#1c1c1f",
        surface2: "#2a2a2f",
        ink: "#f3f2ee",
        muted: "#a8a7a1",
        line: "#33333a",
        lilac: "#2c2852",
      }
    : {
        bar: "rgba(255,255,255,.92)",
        card: "#ffffff",
        surface2: "#ecebe6",
        ink: "#131313",
        muted: "#5c5b56",
        line: "#e4e2dc",
        lilac: "#e3e0ff",
      };

  const overallProgress = useMemo(
    () => bookMap.toFraction(chapterIndex, scrollRatio),
    [bookMap, chapterIndex, scrollRatio],
  );

  // Word counts drive Kindle-style "time left" estimates (≈230 words/min).
  const chapterWords = useMemo(
    () =>
      book.chapters.map((c) =>
        c.paragraphs.reduce((n: number, p: string) => n + (p.match(/\S+/g)?.length ?? 0), 0),
      ),
    [book.chapters],
  );
  const WPM = 230;
  // A printed-book page holds ~250 words: gives "108 / 256" style locations.
  const totalWords = chapterWords.reduce((a, b) => a + b, 0);
  const bookPages = Math.max(1, Math.round(totalWords / 250));
  // Location in "printed pages": the estimate for everything before this
  // chapter, plus the real page we're on inside it (so each turn steps by
  // exactly one page — or two in the side-by-side spread).
  const pagesBeforeChapter = Math.round(
    chapterWords.slice(0, chapterIndex).reduce((a, b) => a + b, 0) / 250,
  );
  const chapterPagesEst = Math.max(1, Math.round((chapterWords[chapterIndex] ?? 0) / 250));
  const spreadCols =
    settings.mode === "paginated" && settings.twoPage !== false && pageWidthPx >= 900 ? 2 : 1;
  const bookPage =
    settings.mode === "paginated"
      ? Math.min(
          bookPages,
          pagesBeforeChapter + Math.min(chapterPagesEst, pageIndex * spreadCols + 1),
        )
      : Math.min(bookPages, Math.max(1, Math.round(overallProgress * bookPages) || 1));
  // Real pages inside the chapter, exact at this size/font.
  const chapterPageTotal = pageCount * spreadCols;
  const chapterPageFrom = pageIndex * spreadCols + 1;
  const chapterPageLabel =
    spreadCols === 2
      ? `${chapterPageFrom}–${Math.min(chapterPageTotal, chapterPageFrom + 1)}`
      : `${chapterPageFrom}`;

  const minutesLeftInChapter = Math.max(
    0,
    Math.ceil(((chapterWords[chapterIndex] ?? 0) * (1 - scrollRatio)) / WPM),
  );
  const minutesLeftInBook = Math.max(
    0,
    Math.ceil(
      ((chapterWords[chapterIndex] ?? 0) * (1 - scrollRatio) +
        chapterWords.slice(chapterIndex + 1).reduce((a, b) => a + b, 0)) /
        WPM,
    ),
  );

  // A new chapter: the controls step aside and a quick note (with Lumi)
  // says where you've arrived — it floats away on its own.
  const [chapterToast, setChapterToast] = useState<ChapterToastData | null>(null);
  const toastChapterRef = useRef<number | null>(null);
  useEffect(() => {
    const prev = toastChapterRef.current;
    toastChapterRef.current = chapterIndex;
    if (prev === null || prev === chapterIndex) return;
    // Restoring where you stopped isn't "a new chapter" — the resume card
    // covers the opening.
    if (Date.now() - openedAtRef.current < 2000) return;
    setControlsVisible(false);
    setResumeCard(null);
    const words = chapterWords[chapterIndex] ?? 0;
    const mins = Math.max(1, Math.round(words / WPM));
    const raw = humanize(book.chapters[chapterIndex]?.title ?? "");
    const label = `Capítulo ${romanize(chapterIndex + 1)}`;
    setChapterToast({
      key: Date.now(),
      label,
      title: raw && raw.toLowerCase() !== label.toLowerCase() ? raw : "",
      minutes: words > 0 ? `${mins} min` : `de ${book.chapters.length}`,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapterIndex]);
  const closeChapterToast = useCallback(() => setChapterToast(null), []);

  // The controls card tidies itself away when left alone.
  const [controlsPoke, setControlsPoke] = useState(0);
  useEffect(() => {
    if (!controlsVisible || scrubValue !== null) return;
    if (panelOpen || tocOpen || listenOpen || overviewOpen) return;
    const t = setTimeout(() => setControlsVisible(false), 5000);
    return () => clearTimeout(t);
  }, [controlsVisible, scrubValue, controlsPoke, panelOpen, tocOpen, listenOpen, overviewOpen]);

  // Feeds "Lendo agora" and the Início card with where you are.
  useEffect(() => {
    if (!hydrated) return;
    rememberLastBook(book.id, book.title, book.author, {
      progress: overallProgress,
      chapter: `Cap. ${romanize(chapterIndex + 1)}`,
      chapterMinutesLeft: minutesLeftInChapter,
      bookMinutesLeft: minutesLeftInBook,
      ...(book.cover && !book.cover.startsWith("data:") ? { cover: book.cover } : {}),
    });
  }, [
    hydrated,
    book.id,
    book.title,
    book.author,
    book.cover,
    overallProgress,
    chapterIndex,
    minutesLeftInChapter,
    minutesLeftInBook,
  ]);

  // /reader/…?ouvir=1 (the headphones buttons) opens straight into Ouvir.
  useEffect(() => {
    if (!hydrated) return;
    if (new URLSearchParams(window.location.search).get("ouvir")) setListenOpen(true);
  }, [hydrated]);

  const searchResults = useMemo(() => {
    const q = searchQuery
      .trim()
      .toLocaleLowerCase("pt-BR")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    if (q.length < 2) return [];
    const out: {
      chapterIndex: number;
      paragraphIndex: number;
      before: string;
      match: string;
      after: string;
    }[] = [];
    book.chapters.forEach((c, ci) => {
      c.paragraphs.forEach((p: string, pi: number) => {
        if (out.length >= 80) return;
        const norm = p
          .toLocaleLowerCase("pt-BR")
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "");
        const at = norm.indexOf(q);
        if (at < 0) return;
        out.push({
          chapterIndex: ci,
          paragraphIndex: pi,
          before: (at > 60 ? "…" : "") + p.slice(Math.max(0, at - 60), at),
          match: p.slice(at, at + q.length),
          after: p.slice(at + q.length, at + q.length + 80) + "…",
        });
      });
    });
    return out;
  }, [searchQuery, book.chapters]);

  const chapterHighlights = useMemo(() => {
    const own = annotations.highlights.filter((highlight) => highlight.chapterId === chapter.id);
    if (!modernParas) return own;
    // Saved against the original text: carried over to the updated one.
    return own.map((h) => {
      const m = modernParas[h.paragraphIndex];
      if (!m || !m.spans.length) return h;
      return {
        ...h,
        startOffset: toModernOffset(m, h.startOffset ?? 0, "start"),
        endOffset: h.endOffset == null ? h.endOffset : toModernOffset(m, h.endOffset, "end"),
      };
    });
  }, [annotations.highlights, chapter.id, modernParas]);
  const activeHighlight = useMemo(
    () => chapterHighlights.find((highlight) => highlight.id === activeHighlightId) ?? null,
    [activeHighlightId, chapterHighlights],
  );

  const captureTextSelection = useCallback(
    (
      event?: React.PointerEvent,
      own?: { range: Range; box: { top: number; bottom: number; left: number; right: number } },
    ) => {
      const selection = window.getSelection();
      if (!own) {
        if (
          event?.target instanceof Element &&
          event.target.closest("[data-reader-action='true']") &&
          (!selection || selection.isCollapsed)
        ) {
          return;
        }
        if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
          return;
        }
      }
      const range = own ? own.range : selection!.getRangeAt(0);
      const content = contentRef.current;
      if (!content || !content.contains(range.commonAncestorContainer)) {
        return;
      }
      const paragraphFor = (node: Node) => {
        const element =
          node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
        return element?.closest<HTMLElement>("[data-paragraph-index]") ?? null;
      };
      const startParagraph = paragraphFor(range.startContainer);
      const endParagraph = paragraphFor(range.endContainer);
      if (!startParagraph || !endParagraph) return;

      const startIndex = Number(startParagraph.dataset.paragraphIndex);
      const endIndex = Number(endParagraph.dataset.paragraphIndex);
      if (
        !Number.isFinite(startIndex) ||
        !Number.isFinite(endIndex) ||
        startIndex < 0 ||
        endIndex < startIndex
      ) {
        return;
      }

      const offsetIn = (paragraph: HTMLElement, node: Node, offset: number) => {
        const before = document.createRange();
        try {
          before.selectNodeContents(paragraph);
          before.setEnd(node, offset);
          return Math.max(
            0,
            Math.min(paragraph.textContent?.length ?? 0, before.toString().length),
          );
        } catch {
          return 0;
        }
      };
      const text = (own ? range.toString() : selection!.toString()).replace(/\s+/g, " ").trim();
      if (text.length < 2) return;
      suppressPageNavigationUntilRef.current = Date.now() + 450;

      const startOffset = offsetIn(startParagraph, range.startContainer, range.startOffset);
      const endOffset = offsetIn(endParagraph, range.endContainer, range.endOffset);
      if (startIndex === endIndex && endOffset <= startOffset) return;
      const context = chapter.paragraphs
        .slice(Math.max(0, startIndex - 1), Math.min(chapter.paragraphs.length, endIndex + 2))
        .join(" ")
        .slice(0, 1500);
      setActiveHighlightId(null);
      setControlsVisible(false);
      const box = own ? own.box : range.getBoundingClientRect();
      // Paragraphs joined with a space (a raw range string runs them together).
      const paraText = (i: number) =>
        content.querySelector<HTMLElement>(`[data-paragraph-index="${i}"]`)?.textContent ??
        chapter.paragraphs[i] ??
        "";
      let joined = text;
      if (endIndex > startIndex) {
        const parts = [paraText(startIndex).slice(startOffset)];
        for (let i = startIndex + 1; i < endIndex; i++) parts.push(paraText(i));
        parts.push(paraText(endIndex).slice(0, endOffset));
        joined = parts
          .map((t) => t.replace(/\s+/g, " ").trim())
          .filter(Boolean)
          .join(" ");
      }
      setSelectedPassage({
        rect: { top: box.top, bottom: box.bottom, left: box.left, right: box.right },
        text: joined.slice(0, 1800),
        context,
        startParagraphIndex: startIndex,
        endParagraphIndex: endIndex,
        startOffset,
        endOffset,
      });
    },
    [chapter.paragraphs],
  );

  // The selection bar shows up once the finger lifts — never while the
  // system is still running its own selection gesture (loupe, handles) —
  // and follows later adjustments of the handles.
  useEffect(() => {
    let touching = 0;
    let t: ReturnType<typeof setTimeout> | null = null;
    const capture = () => {
      if (t) clearTimeout(t);
      t = setTimeout(() => {
        if (touching) return;
        const sel = window.getSelection();
        const content = contentRef.current;
        if (!sel || sel.isCollapsed || !content || !sel.anchorNode) return;
        if (!content.contains(sel.anchorNode)) return;
        captureTextSelection();
      }, 180);
    };
    const onStart = (e: TouchEvent) => {
      touching = e.touches.length;
    };
    const onEnd = (e: TouchEvent) => {
      touching = e.touches.length;
      if (!touching) capture();
    };
    document.addEventListener("selectionchange", capture);
    document.addEventListener("touchstart", onStart, { capture: true, passive: true });
    document.addEventListener("touchend", onEnd, { capture: true, passive: true });
    document.addEventListener("touchcancel", onEnd, { capture: true, passive: true });
    return () => {
      document.removeEventListener("selectionchange", capture);
      document.removeEventListener("touchstart", onStart, { capture: true });
      document.removeEventListener("touchend", onEnd, { capture: true });
      document.removeEventListener("touchcancel", onEnd, { capture: true });
      if (t) clearTimeout(t);
    };
  }, [captureTextSelection]);

  function askLumiAboutPassage(
    action: string,
    topic: "translation" | "explanation" | "character" | "flashcards",
    passage = selectedPassage,
  ) {
    if (!passage) return;
    openLumiPanel({
      bookTitle: book.title,
      bookAuthor: book.author,
      chapterTitle: chapter.title,
      chapterExcerpt: passage.context,
      selectedText: passage.text,
      topic,
      positionLabel: `Capítulo ${chapterIndex + 1} de ${book.chapters.length}`,
      initialPrompt: `${action} o trecho selecionado, considerando o contexto da leitura.`,
    });
    window.getSelection()?.removeAllRanges();
    setSelectedPassage(null);
  }

  function exitReader() {
    if (router.history.canGoBack()) router.history.back();
    else void router.navigate({ to: "/" });
  }

  /** The community conversation about this book (any edition or format),
   * optionally with a passage ready to post. */
  function openConversation(passage?: string) {
    const b = communityBook({ title: book.title, author: book.author, cover: book.cover });
    window.getSelection()?.removeAllRanges();
    setSelectedPassage(null);
    setActiveHighlightId(null);
    void router.navigate({
      to: "/comunidade/$key",
      params: { key: b.key },
      search: {
        title: b.title,
        ...(b.author ? { author: b.author } : {}),
        ...(b.cover ? { cover: b.cover } : {}),
        ...(passage
          ? {
              escrever: "trecho" as const,
              texto: passage.slice(0, 1500),
              cap: `Cap. ${chapterIndex + 1}`,
            }
          : {}),
      },
    });
  }

  function askLumiFromSheet(ask: PullSheetAsk) {
    const paras = chapter.paragraphs;
    const at = Math.min(paras.length - 1, Math.max(0, Math.floor(scrollRatio * paras.length)));
    const here = paras
      .slice(Math.max(0, at - 1), at + 4)
      .join(" ")
      .slice(0, 2200);
    const soFar = paras
      .slice(0, at + 1)
      .join(" ")
      .slice(-4000);
    const base = {
      bookTitle: book.title,
      bookAuthor: book.author,
      chapterTitle: chapter.title,
      positionLabel: `Capítulo ${chapterIndex + 1} de ${book.chapters.length}`,
    };
    if (typeof ask === "object") {
      openLumiPanel({ ...base, topic: "question", chapterExcerpt: here, initialPrompt: ask.free });
      return;
    }
    const map = {
      resumo: {
        topic: "summary" as const,
        chapterExcerpt: soFar,
        initialPrompt:
          "Resuma o que aconteceu neste capítulo até o ponto em que estou, em poucos tópicos, sem adiantar nada do que vem depois.",
      },
      pagina: {
        topic: "explanation" as const,
        chapterExcerpt: here,
        initialPrompt:
          "Explique de forma simples o trecho que estou lendo agora (contexto, sentido e algo que valha notar).",
      },
      personagens: {
        topic: "character" as const,
        chapterExcerpt: soFar,
        initialPrompt:
          "Quem são os personagens que apareceram até aqui e qual a relação entre eles? Sem spoilers do que ainda não li.",
      },
      palavras: {
        topic: "explanation" as const,
        chapterExcerpt: here,
        initialPrompt:
          "Liste as palavras ou expressões menos comuns deste trecho com um significado curto para cada.",
      },
    }[ask];
    openLumiPanel({ ...base, ...map });
  }

  /**
   * Removes a highlight (tapping its colour again, "Remover", the list),
   * with a toast that can put it back, note included.
   */
  async function removeHighlightWithUndo(highlight: Highlight) {
    // The saved copy (original offsets), not the one mapped to the
    // updated spelling on screen.
    const saved = annotations.highlights.find((h) => h.id === highlight.id) ?? highlight;
    if (activeHighlightId === highlight.id) setActiveHighlightId(null);
    if (editingNoteFor === highlight.id) setEditingNoteFor(null);
    try {
      await removeHighlight(uid, book.id, highlight.id);
      navigator.vibrate?.([4, 40, 4]);
      toast("Destaque removido", {
        id: `hl-removed-${highlight.id}`,
        duration: 6000,
        action: {
          label: "Desfazer",
          onClick: () => {
            void restoreHighlight(uid, book.id, saved).catch((err) =>
              toast.error(describeFirestoreError(err, "Não foi possível desfazer agora.")),
            );
          },
        },
      });
    } catch (err) {
      toast.error(describeFirestoreError(err, "Não foi possível remover o destaque agora."));
    }
  }

  async function handleHighlightColor(color: HighlightColor, openNote = false) {
    try {
      if (activeHighlight) {
        // Tapping the colour that is already on takes the highlight off.
        if (activeHighlight.color === color) {
          await removeHighlightWithUndo(activeHighlight);
        } else {
          await updateHighlightColor(uid, book.id, activeHighlight.id, color);
        }
        return;
      }
      if (!selectedPassage) return;
      let created = 0;
      let first: Highlight | null = null;
      for (
        let paragraphIndex = selectedPassage.startParagraphIndex;
        paragraphIndex <= selectedPassage.endParagraphIndex;
        paragraphIndex += 1
      ) {
        const paragraph = chapter.paragraphs[paragraphIndex] ?? "";
        const startOffset =
          paragraphIndex === selectedPassage.startParagraphIndex ? selectedPassage.startOffset : 0;
        const endOffset =
          paragraphIndex === selectedPassage.endParagraphIndex
            ? selectedPassage.endOffset
            : paragraph.length;
        if (endOffset <= startOffset) continue;
        const h = await addHighlight(uid, book.id, {
          chapterId: chapter.id,
          chapterIndex,
          paragraphIndex,
          startOffset: savedOffset(paragraphIndex, startOffset, "start"),
          endOffset: savedOffset(paragraphIndex, endOffset, "end"),
          color,
          excerpt: paragraph.slice(startOffset, Math.min(endOffset, startOffset + 140)),
        });
        first ??= h;
        created += 1;
      }
      window.getSelection()?.removeAllRanges();
      setSelectedPassage(null);
      if (openNote && first) {
        // Straight to the note: no highlight menu over the field.
        setActiveHighlightId(null);
        setEditingNoteFor(first.id);
      }
    } catch (err) {
      toast.error(describeFirestoreError(err, "Não foi possível salvar o destaque agora."));
    }
  }

  async function handleShareHighlight(highlight: Highlight) {
    const paragraph = chapter.paragraphs[highlight.paragraphIndex] ?? "";
    const start = Math.max(0, highlight.startOffset ?? 0);
    const end = Math.min(paragraph.length, highlight.endOffset ?? paragraph.length);
    const quote = paragraph.slice(start, end).trim();
    if (!quote) return;
    const text = `"${quote}"\n— ${book.title}${book.author ? `, ${book.author}` : ""}\n\nLido no BookVerse 🦉`;
    try {
      if (navigator.share) {
        await navigator.share({ text, title: book.title });
        return;
      }
      await navigator.clipboard.writeText(text);
      toast.success("Trecho copiado — cole onde quiser compartilhar.");
    } catch (err) {
      // AbortError just means the person closed the native share sheet —
      // not an actual failure, so it shouldn't show an error toast.
      if (err instanceof Error && err.name === "AbortError") return;
      try {
        await navigator.clipboard.writeText(text);
        toast.success("Trecho copiado — cole onde quiser compartilhar.");
      } catch {
        toast.error("Não foi possível compartilhar esse trecho agora.");
      }
    }
  }

  /** Saves a note (the editor calls it as you type, a moment after you stop). */
  async function handleSaveNote(highlightId: string, note: string) {
    try {
      await updateHighlightNote(uid, book.id, highlightId, note);
    } catch (err) {
      throw new Error(describeFirestoreError(err, "Não foi possível salvar a nota agora."));
    }
  }

  // "Exportar grifos": the button itself shows the progress.
  const [exportProgress, setExportProgress] = useState<number | null>(null);
  const [exportDone, setExportDone] = useState(false);
  async function handleExportHighlights() {
    if (exportProgress !== null || annotations.highlights.length === 0) return;
    setExportDone(false);
    setExportProgress(0);
    const started = performance.now();
    try {
      const md = await buildHighlightsMarkdown(
        { title: book.title, author: book.author, chapters: book.chapters },
        annotations.highlights,
        { onProgress: setExportProgress, chunk: 25 },
      );
      // Let the fill reach the end before the file appears.
      const wait = 450 - (performance.now() - started);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      const name = markdownFileName(book.title);
      const file = new File([md], name, { type: "text/markdown" });
      let shared = false;
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: `Grifos de ${book.title}` });
          shared = true;
        } catch (err) {
          if (err instanceof Error && err.name === "AbortError") shared = true;
        }
      }
      if (!shared) {
        const url = URL.createObjectURL(file);
        const a = document.createElement("a");
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      }
      setExportDone(true);
      setTimeout(() => {
        setExportDone(false);
        setExportProgress(null);
      }, 1800);
    } catch {
      setExportProgress(null);
      toast.error("Não foi possível exportar os grifos agora.");
    }
  }

  const bookmarkBusyRef = useRef(false);
  const bookmarkTolerance = settings.mode === "paginated" ? 0.5 / Math.max(1, pageCount - 1) : 0.03;
  /** The bookmark icon marks this page, or unmarks it when already marked. */
  async function handleAddBookmark() {
    if (bookmarkBusyRef.current) return; // a double tap must not save twice
    bookmarkBusyRef.current = true;
    try {
      const result = await toggleBookmark(
        uid,
        book.id,
        {
          chapterId: chapter.id,
          chapterIndex,
          scrollRatio,
          label: chapter.title,
          ...(settings.mode === "paginated" ? { page: chapterPageFrom } : {}),
        },
        bookmarkTolerance,
      );
      navigator.vibrate?.(result === "added" ? 8 : [4, 40, 4]);
      toast.success(result === "added" ? "Página marcada." : "Marcador removido.");
    } catch (err) {
      toast.error(describeFirestoreError(err, "Não foi possível salvar o marcador agora."));
    } finally {
      bookmarkBusyRef.current = false;
    }
  }

  async function handleRemoveBookmark(bookmarkId: string) {
    try {
      await removeBookmark(uid, book.id, bookmarkId);
    } catch (err) {
      toast.error(describeFirestoreError(err, "Não foi possível remover o marcador agora."));
    }
  }

  function jumpToBookmark(b: { chapterIndex: number; scrollRatio: number }) {
    jumpTo(b.chapterIndex, b.scrollRatio);
  }
  function jumpToHighlight(h: { chapterIndex: number; paragraphIndex?: number }) {
    const total = book.chapters[h.chapterIndex]?.paragraphs.length ?? 1;
    jumpTo(h.chapterIndex, (h.paragraphIndex ?? 0) / Math.max(1, total));
  }

  const readerFontFamily =
    READER_FONTS.find((f) => f.value === (settings.font ?? "serif"))?.family ?? "var(--font-book)";

  const isBookmarkedHere = annotations.bookmarks.some((b) =>
    bookmarkAt(b, chapterIndex, scrollRatio, bookmarkTolerance),
  );
  const bookmarkList = useMemo(
    () => uniqueBookmarks(annotations.bookmarks),
    [annotations.bookmarks],
  );

  const wide = pageWidthPx >= 1000 || (typeof window !== "undefined" && window.innerWidth >= 1024);
  // Two pages side by side on wide screens (tablet landscape, desktop).
  const twoPageOn =
    settings.mode === "paginated" && settings.twoPage !== false && pageWidthPx >= 900;
  const columnWidthPx = twoPageOn ? pageWidthPx / 2 : pageWidthPx;
  const contentStyle: React.CSSProperties =
    settings.mode === "paginated"
      ? {
          columnWidth: pageWidthPx > 0 ? `${columnWidthPx}px` : "100%",
          columnGap: "0px",
          columnFill: "auto",
          height: "100%",
          overflowY: "hidden",
          overflowX: "auto",
          scrollbarWidth: "none",
          touchAction: "pan-y",
          padding: PAGE_PADDING,
          boxSizing: "border-box",
        }
      : {
          overflowY: "auto",
          padding: `max(5rem, calc(var(--safe-top, 0px) + 3.5rem)) ${settings.margin}px calc(max(1.1rem, var(--safe-bottom, 0px)) + 4rem)`,
        };

  // The chapter's paragraphs only re-render when the text or its marks
  // change — not on every page turn (re-diffing thousands of <p> per turn
  // was a big part of the stutter on long chapters).
  const saveNoteRef = useRef(handleSaveNote);
  saveNoteRef.current = handleSaveNote;
  const chapterBody = useMemo(
    () =>
      (
        chapter.blocks ??
        chapter.paragraphs.map((_, i) => ({ type: "text" as const, paragraphIndex: i }))
      ).map((block, blockKey) => {
        if (block.type === "image") {
          return (
            <figure
              key={`img-${blockKey}`}
              className="my-8 flex flex-col items-center"
              style={{ breakInside: "avoid" }}
            >
              <img
                src={displaySrc(block.src)}
                alt={block.alt ?? ""}
                // Paginated: every picture of the chapter is loaded and
                // decoded up front, so turning onto it never flashes.
                loading={settings.mode === "paginated" ? "eager" : "lazy"}
                decoding="async"
                className="max-h-[calc(100vh-13rem)] w-auto max-w-full rounded-lg object-contain [box-shadow:0_8px_30px_rgba(0,0,0,0.25)]"
              />
            </figure>
          );
        }
        const i = block.paragraphIndex;
        const p = chapter.paragraphs[i];
        const paragraphHighlights = chapterHighlights.filter(
          (highlight) => highlight.paragraphIndex === i,
        );
        const editingHighlight =
          paragraphHighlights.find((highlight) => highlight.id === editingNoteFor) ?? null;
        return (
          // Paragraphs flow across pages like a printed book (no blank
          // page bottoms), never leaving a lone line behind.
          <div key={i} className="relative" style={{ orphans: 2, widows: 2 }}>
            <p
              data-paragraph-index={i}
              className={`rounded-sm px-2 -mx-2 py-0.5 ${
                settings.mode === "scroll" ? "[hyphens:auto]" : "[hyphens:manual]"
              } ${
                i === 0 && /^[A-Za-zÀ-ÿ]/.test(p ?? "")
                  ? "first-letter:float-left first-letter:pr-2 first-letter:pt-[0.08em] first-letter:font-semibold first-letter:text-[3.2em] first-letter:leading-[0.78] first-letter:text-[var(--reader-accent)]"
                  : ""
              }`}
              style={{
                marginBottom: 0,
                textAlign: settings.alignment,
                // Book-style paragraphs: indent instead of a blank line.
                textIndent: i > 0 && settings.paragraphSpacing < 0.3 ? "1.4em" : undefined,
              }}
            >
              <HighlightedParagraph
                readerTheme={settings.theme}
                text={p}
                highlights={paragraphHighlights}
                activeHighlightId={activeHighlightId}
                onHighlightClick={(highlight) => {
                  if (Date.now() < selectGuardRef.current) return;
                  window.getSelection()?.removeAllRanges();
                  setSelectedPassage(null);
                  setActiveHighlightId(highlight.id);
                }}
              />
            </p>

            {paragraphHighlights
              .filter((highlight) => highlight.note && highlight.id !== editingNoteFor)
              .map((highlight) => (
                <button
                  key={highlight.id}
                  data-reader-action="true"
                  onClick={() => {
                    setEditingNoteFor(highlight.id);
                  }}
                  className="mb-4 mt-1 flex items-start gap-2 rounded-lg border-l-2 py-1 pl-3 pr-2 text-left text-sm italic"
                  style={{ borderColor: theme.accent, color: theme.muted }}
                >
                  <StickyNote className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  {highlight.note}
                </button>
              ))}
            <div style={{ height: String(settings.paragraphSpacing) + "em" }} />

            {editingHighlight && (
              <HighlightNoteEditor
                key={editingHighlight.id}
                initialNote={editingHighlight.note ?? ""}
                excerpt={editingHighlight.excerpt.slice(0, 80)}
                floating={settings.mode === "paginated"}
                theme={theme}
                onSave={(note) => saveNoteRef.current(editingHighlight.id, note)}
                onClose={() => setEditingNoteFor(null)}
              />
            )}
          </div>
        );
      }),
    [
      chapter,
      chapterHighlights,
      editingNoteFor,
      activeHighlightId,
      settings.alignment,
      settings.paragraphSpacing,
      settings.mode,
      settings.theme,
      theme,
    ],
  );

  return (
    <div
      ref={readerRootRef}
      className="fixed inset-0 z-30 flex flex-col transition-colors duration-300"
      style={{ backgroundColor: theme.bg, color: theme.fg }}
      onPointerMove={(e) => {
        if (e.pointerType === "mouse") revealControls();
      }}
      onPointerUp={captureTextSelection}
    >
      {/* Quiet title while reading (mockup 08) */}
      {!settings.focusMode && (
        <p
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 z-20 truncate px-16 pb-3 pt-[calc(env(safe-area-inset-top)+0.6rem)] text-center text-xs font-semibold transition-opacity duration-300 lg:hidden"
          style={{
            color: theme.muted,
            opacity: controlsVisible ? 0 : 1,
            fontFamily: "var(--font-sans)",
            // Scrolling text passes under the title: fade it out there.
            background:
              settings.mode === "scroll"
                ? `linear-gradient(to bottom, ${theme.bg} 70%, transparent)`
                : undefined,
          }}
        >
          {book.title}
        </p>
      )}

      {/* Always-there way out while reading (controls hidden) */}
      <button
        type="button"
        data-reader-action="true"
        onClick={exitReader}
        aria-label="Sair do livro"
        className="absolute left-2 top-[calc(env(safe-area-inset-top)+0.1rem)] z-20 grid h-10 w-10 place-items-center rounded-full transition-opacity duration-300 active:scale-95 lg:hidden"
        style={{
          color: theme.muted,
          opacity: controlsVisible ? 0 : 0.9,
          pointerEvents: controlsVisible ? "none" : "auto",
        }}
      >
        <ChevronLeft className="h-[22px] w-[22px]" strokeWidth={2.2} />
      </button>

      {/* Top bar (mockup 09) */}
      <header
        className={`absolute inset-x-0 top-0 z-30 transition-[opacity,transform,translate] duration-[420ms] ease-[cubic-bezier(.16,1,.3,1)] lg:pointer-events-auto lg:translate-y-0 lg:opacity-100 ${
          controlsVisible
            ? "translate-y-0 opacity-100"
            : "pointer-events-none -translate-y-full opacity-0"
        }`}
        style={{
          background: wide ? "transparent" : chrome.bar,
          backdropFilter: wide ? "none" : "blur(16px)",
          WebkitBackdropFilter: wide ? "none" : "blur(16px)",
          boxShadow: wide ? "none" : `inset 0 -1px 0 ${chrome.line}`,
          fontFamily: "var(--font-sans)",
          color: wide ? theme.fg : chrome.ink,
        }}
      >
        <div className="mx-auto flex max-w-3xl items-center gap-1 px-3 pb-3 pt-[calc(env(safe-area-inset-top)+0.45rem)] lg:max-w-none lg:px-6 lg:pb-2 lg:pt-3">
          <button
            type="button"
            onClick={exitReader}
            className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-full transition hover:opacity-70"
            aria-label="Voltar"
          >
            <ChevronLeft className="h-6 w-6 lg:hidden" strokeWidth={2} />
            <ArrowLeft className="hidden h-[21px] w-[21px] lg:block" strokeWidth={2} />
          </button>
          <span className="hidden lg:block">
            <IconBtn
              theme={theme}
              onClick={() => {
                setTocTab("toc");
                setTocOpen(true);
              }}
              label="Sumário (T)"
            >
              <List className="h-[21px] w-[21px]" />
            </IconBtn>
          </span>
          <div className="min-w-0 flex-1 text-center">
            <p className="truncate text-[15px] font-bold leading-tight lg:hidden">{book.title}</p>
            <p className="mt-0.5 truncate text-xs lg:hidden" style={{ color: chrome.muted }}>
              Cap. {romanize(chapterIndex + 1)} · {chapter.title}
            </p>
            <p className="hidden truncate text-sm lg:block" style={{ color: theme.muted }}>
              <b style={{ color: theme.fg }}>{book.title}</b> · Cap. {romanize(chapterIndex + 1)} —{" "}
              {chapter.title}
            </p>
          </div>
          {!guest && (
            <IconBtn theme={theme} onClick={() => openConversation()} label="Conversa dos leitores">
              <MessagesSquare className="h-5 w-5" style={{ color: wide ? theme.fg : chrome.ink }} />
            </IconBtn>
          )}
          <IconBtn
            theme={theme}
            onClick={() => {
              setTocTab("search");
              setTocOpen(true);
            }}
            label="Buscar no livro (/)"
          >
            <SearchIcon className="h-5 w-5" style={{ color: wide ? theme.fg : chrome.ink }} />
          </IconBtn>
          <span className="hidden items-center lg:flex">
            <IconBtn theme={theme} onClick={() => setListenOpen(true)} label="Ouvir (O)">
              <Headphones className="h-5 w-5" />
            </IconBtn>
            <IconBtn
              theme={theme}
              onClick={() =>
                openLumiPanel({
                  bookTitle: book.title,
                  bookAuthor: book.author,
                  chapterTitle: chapter.title,
                  chapterExcerpt: chapter.paragraphs.slice(0, 3).join(" "),
                  positionLabel: `Capítulo ${chapterIndex + 1} de ${book.chapters.length}`,
                  topic: "question",
                })
              }
              label="Perguntar à Lumi"
            >
              <LumiFace size={24} />
            </IconBtn>
            <IconBtn theme={theme} onClick={() => setPanelOpen(true)} label="Aparência (A)">
              <ALargeSmall className="h-5 w-5" />
            </IconBtn>
          </span>
          <IconBtn
            theme={theme}
            onClick={handleAddBookmark}
            label={
              isBookmarkedHere ? "Remover marcador desta página (M)" : "Marcar esta página (M)"
            }
          >
            <BookmarkIcon
              className="h-5 w-5"
              style={
                isBookmarkedHere
                  ? { fill: ACCENT, color: ACCENT }
                  : { color: wide ? theme.fg : chrome.ink }
              }
            />
          </IconBtn>
        </div>
      </header>

      {guest && guestTipOpen && controlsVisible && (
        <div
          data-reader-action="true"
          role="status"
          className="absolute left-1/2 top-[calc(env(safe-area-inset-top)+4rem)] z-30 flex lg:bottom-16 lg:top-auto w-[min(92vw,32rem)] -translate-x-1/2 items-center gap-3 rounded-2xl px-4 py-2.5 text-xs shadow-lg"
          style={{
            // A card in the reader's own palette (dark pages get a dark card).
            background: chrome.card,
            color: chrome.ink,
            boxShadow: `0 16px 40px -18px rgba(0,0,0,.45), inset 0 0 0 1px ${chrome.line}`,
            fontFamily: "var(--font-sans)",
          }}
        >
          <span className="min-w-0 flex-1 leading-snug">
            Lendo como convidado: seu progresso fica salvo neste aparelho.
          </span>
          <Link
            to="/auth"
            search={{ redirect: `/reader/${book.id}`, modo: "criar" }}
            className="shrink-0 font-semibold underline underline-offset-2"
          >
            Criar conta grátis
          </Link>
          <button
            type="button"
            aria-label="Fechar aviso"
            onClick={() => setGuestTipOpen(false)}
            className="grid h-7 w-7 shrink-0 place-items-center rounded-full opacity-70 hover:opacity-100"
          >
            <XIcon className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Content — a tap anywhere that isn't a control shows/hides the
          chrome, like a Kindle. Side zones (paginated) turn pages. */}
      <div
        ref={touchAreaRef}
        className="relative flex-1 overflow-hidden"
        style={
          settings.mode === "paginated"
            ? { touchAction: "none", overscrollBehavior: "none" }
            : undefined
        }
        onTouchStart={settings.mode === "paginated" ? handlePaginatedTouchStart : undefined}
        onTouchMove={settings.mode === "paginated" ? handlePaginatedTouchMove : undefined}
        onTouchEnd={settings.mode === "paginated" ? handlePaginatedTouchEnd : undefined}
        onTouchCancel={settings.mode === "paginated" ? handlePaginatedTouchCancel : undefined}
        onClick={(e) => {
          const target = e.target as HTMLElement;
          // The press that just selected text isn't a tap.
          if (Date.now() < selectGuardRef.current) return;
          if (target.closest("[data-reader-action],button,a,input,textarea,mark,label")) return;
          const sel = window.getSelection();
          if (sel && !sel.isCollapsed) return;
          // A tap on the page puts an open selection/highlight bar away —
          // and does only that.
          if (Date.now() - dismissTapRef.current < 700 || selectedPassage || activeHighlightId) {
            dismissTapRef.current = 0;
            setSelectedPassage(null);
            setActiveHighlightId(null);
            return;
          }
          // Page zones work by where you tap, so the text underneath stays
          // the real target: a long press anywhere — edges included —
          // selects words instead of turning the page.
          if (
            settings.mode === "paginated" &&
            (settings.tapZones ?? "padrao") !== "deslizar" &&
            Date.now() > suppressPageNavigationUntilRef.current
          ) {
            const box = e.currentTarget.getBoundingClientRect();
            const x = (e.clientX - box.left) / Math.max(1, box.width);
            const lefty = settings.tapZones === "canhoto";
            // Same width on both sides; the middle third shows the controls.
            const isBack = lefty ? x > 1 - PAGE_ZONE : x < PAGE_ZONE;
            const isNext = lefty ? x < PAGE_ZONE : x > 1 - PAGE_ZONE;
            if (isBack) {
              if (!(pageIndex === 0 && chapterIndex === 0)) goToPage(pageIndex - 1);
              return;
            }
            if (isNext) {
              if (!(pageIndex === pageCount - 1 && chapterIndex === book.chapters.length - 1))
                goToPage(pageIndex + 1);
              return;
            }
          }
          if (controlsTimer.current) clearTimeout(controlsTimer.current);
          setControlsVisible((v) => !v);
        }}
      >
        <div
          ref={contentRef}
          onScroll={
            settings.mode === "scroll"
              ? onScroll
              : settings.mode === "paginated"
                ? onPaginatedScroll
                : undefined
          }
          style={contentStyle}
          className="reader-in relative h-full"
        >
          {settings.mode === "paginated" && (
            <span
              ref={scrollPadRef}
              aria-hidden
              className="pointer-events-none absolute left-0 top-0 h-px w-px"
            />
          )}
          <article
            ref={articleRef}
            data-selectable={touchSelect ? undefined : ""}
            className="mx-auto"
            style={{
              maxWidth: twoPageOn ? "none" : `${settings.maxWidth}ch`,
              paddingInline:
                settings.mode === "paginated"
                  ? `${twoPageOn ? Math.max(56, (columnWidthPx - settings.fontSize * 26) / 2) : settings.margin}px`
                  : undefined,
              fontFamily: readerFontFamily,
              ["--reader-accent" as string]: theme.accent,
              fontSize: `${settings.fontSize}px`,
              lineHeight: settings.lineHeight,
              color: theme.fg,
              ...(touchSelect
                ? {
                    userSelect: "none",
                    WebkitUserSelect: "none",
                    WebkitTouchCallout: "none",
                  }
                : {}),
              // The page steps back while the controls are up (mockup 09).
              transition: "opacity .3s ease",
            }}
          >
            <header className="mb-[22px] mt-2 text-center" style={{ breakInside: "avoid" }}>
              <p
                className="text-[10.5px] font-semibold uppercase tracking-[0.22em]"
                style={{ color: theme.muted, fontFamily: "var(--font-sans)" }}
              >
                Capítulo {romanize(chapterIndex + 1)}
              </p>
              <h1
                className="mt-2.5 text-[1.5em] italic leading-[1.15] tracking-[-0.01em]"
                style={{ color: theme.fg, fontFamily: "inherit", fontWeight: 400 }}
              >
                {chapter.title}
              </h1>
              <div
                className="mx-auto mt-4 h-0.5 w-7 rounded-full"
                style={{ background: ACCENT }}
                aria-hidden
              />
            </header>

            {chapterBody}

            {/* Chapter nav */}
            <nav
              className="mt-16 flex items-center justify-between border-t pt-6"
              style={{ borderColor: theme.rule, fontFamily: "var(--font-sans)" }}
            >
              <button
                onClick={() => goto(chapterIndex - 1)}
                disabled={chapterIndex === 0}
                className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm transition disabled:opacity-30"
                style={{ borderColor: theme.rule, color: theme.fg }}
              >
                <ChevronLeft className="h-4 w-4" /> Anterior
              </button>
              <button
                onClick={() => {
                  if (chapterIndex === book.chapters.length - 1) setChapterCompletionOpen(true);
                  else completeCurrentChapter();
                }}
                className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition disabled:opacity-30"
                style={{ backgroundColor: theme.accent, color: theme.bg }}
              >
                {chapterIndex === book.chapters.length - 1 ? "Concluir livro" : "Próximo capítulo"}{" "}
                <ChevronRight className="h-4 w-4" />
              </button>
            </nav>
          </article>
        </div>

        {/* Hush the page behind the controls. A veil of the page colour
            fades in its own layer; dimming the text itself snapped (and
            re-rasterized the whole page), which read as a flash. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 z-[5] transition-opacity duration-300 ease-out lg:hidden"
          style={{
            background: theme.bg,
            opacity: controlsVisible && !panelOpen ? 0.45 : 0,
          }}
        />

        {twoPageOn && (
          <div
            aria-hidden
            className="pointer-events-none absolute bottom-[4rem] left-1/2 top-[4.25rem] w-px"
            style={{ background: theme.rule }}
          />
        )}
        {settings.mode === "paginated" && pageWidthPx >= 900 && (
          <>
            <ChevronLeft
              aria-hidden
              className="pointer-events-none absolute left-5 top-1/2 z-[4] h-7 w-7 -translate-y-1/2 opacity-50"
              style={{ color: theme.muted }}
              strokeWidth={1.6}
            />
            <ChevronRight
              aria-hidden
              className="pointer-events-none absolute right-5 top-1/2 z-[4] h-7 w-7 -translate-y-1/2 opacity-50"
              style={{ color: theme.muted }}
              strokeWidth={1.6}
            />
          </>
        )}
        {settings.mode === "paginated" && turn && (
          <TurnStage
            ref={stageRef}
            key={`${turn.from}-${turn.to}-${turn.style}`}
            snapshot={turn.snapshot}
            pageWidth={pageWidthPx}
            columnWidth={columnWidthPx}
            from={turn.from - turn.base}
            to={turn.to - turn.base}
            style={turn.style}
            bg={theme.bg}
            fg={theme.fg}
            padding={PAGE_PADDING}
          />
        )}
        {einkFlash && (
          <div aria-hidden className="pointer-events-none absolute inset-0 z-[6] bg-black" />
        )}

        {settings.mode === "paginated" && (settings.tapZones ?? "padrao") !== "deslizar" && (
          <>
            {(() => {
              const lefty = settings.tapZones === "canhoto";
              const back = (
                <button
                  data-tap-zone="true"
                  onClick={() => goToPage(pageIndex - 1)}
                  disabled={pageIndex === 0 && chapterIndex === 0}
                  aria-label="Página anterior"
                  className={`pointer-events-none absolute inset-y-0 w-[34%] min-w-10 ${lefty ? "right-0" : "left-0"}`}
                />
              );
              const next = (
                <button
                  data-tap-zone="true"
                  onClick={() => goToPage(pageIndex + 1)}
                  disabled={
                    pageIndex === pageCount - 1 && chapterIndex === book.chapters.length - 1
                  }
                  aria-label="Próxima página"
                  className={`pointer-events-none absolute inset-y-0 w-[34%] min-w-10 ${lefty ? "left-0" : "right-0"}`}
                />
              );
              return (
                <>
                  {back}
                  {next}
                </>
              );
            })()}
          </>
        )}

        <ChapterToast
          data={chapterToast}
          onDone={closeChapterToast}
          chrome={chrome}
          accent={ACCENT}
        />

        {resumeCard && (
          <ResumeCard
            leaving={resumeCard === "out"}
            onTap={() => {
              setResumeCard("out");
              setSheetSignal((n) => n + 1);
            }}
            progress={overallProgress}
            chapterLabel={`Cap. ${romanize(chapterIndex + 1)}`}
            chapterTitle={chapter.title}
            detail={
              settings.mode === "paginated" && chapterPageTotal > 0
                ? `pág. ${chapterPageLabel} de ${chapterPageTotal}`
                : `${Math.round(overallProgress * 100)}% lido`
            }
            timeLeft={`${formatDuration(minutesLeftInBook)} para terminar`}
            chrome={chrome}
            accent={ACCENT}
          />
        )}

        {settings.mode === "paginated" &&
          showPageGestureHint &&
          !resumeCard &&
          !controlsVisible &&
          !panelOpen &&
          !tocOpen && (
            <button
              type="button"
              onClick={dismissPageGestureHint}
              className="fixed bottom-[max(5.25rem,calc(env(safe-area-inset-bottom)+5rem))] left-1/2 z-[38] max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-full border px-4 py-2 text-center text-xs shadow-lg backdrop-blur-md transition hover:opacity-80"
              style={{
                borderColor: theme.rule,
                color: theme.fg,
                backgroundColor: theme.bg + "EB",
                fontFamily: "var(--font-sans)",
              }}
            >
              Toque na borda ou deslize para virar a página
            </button>
          )}

        {chapterCompletionOpen && (
          <div
            data-reader-action="true"
            className="fixed bottom-[max(4.75rem,calc(env(safe-area-inset-bottom)+4.75rem))] left-1/2 z-[65] max-h-[calc(100dvh-6rem)] w-[min(92vw,27rem)] -translate-x-1/2 overflow-y-auto rounded-2xl border p-4 shadow-xl backdrop-blur-xl"
            style={{
              borderColor: theme.rule,
              backgroundColor: theme.bg + "FA",
              fontFamily: "var(--font-sans)",
            }}
          >
            <p className="text-sm font-semibold" style={{ color: theme.fg }}>
              Você chegou ao final do livro.
            </p>
            <p className="mt-1 text-xs leading-relaxed" style={{ color: theme.muted }}>
              Confirme apenas uma vez para marcar o livro como concluído e atualizar sua estante.
            </p>
            <div className="mt-3 flex justify-end gap-2">
              <button
                data-reader-action="true"
                onClick={() => setChapterCompletionOpen(false)}
                disabled={completingChapter}
                className="rounded-full px-3 py-1.5 text-xs"
                style={{ color: theme.muted }}
              >
                Ainda não
              </button>
              <button
                data-reader-action="true"
                onClick={completeCurrentChapter}
                disabled={completingChapter}
                className="rounded-full px-3 py-1.5 text-xs font-semibold disabled:opacity-60"
                style={{ backgroundColor: theme.accent, color: theme.bg }}
              >
                {completingChapter ? "Registrando…" : "Concluir livro"}
              </button>
            </div>
          </div>
        )}

        <AnimatePresence>
          {(selectedPassage || activeHighlight) &&
            !selAdjusting &&
            (() => {
              const r = selectedPassage?.rect;
              const vh = typeof window !== "undefined" ? window.innerHeight : 800;
              const tall = !activeHighlight;
              // Docked to the screen edge, never on top of the passage — and
              // never fighting the iPhone's own Copy/Translate menu, which
              // sits right next to the selection.
              const barH = 172;
              // Bottom unless the passage reaches into it and the top is free.
              const atTop = r ? r.bottom > vh - barH - 28 && r.top > barH + 70 : false;
              const close = () => {
                window.getSelection()?.removeAllRanges();
                setSelectedPassage(null);
                setActiveHighlightId(null);
              };
              const quoteText = (selectedPassage?.text ?? activeHighlight?.excerpt ?? "").trim();
              const words = quoteText ? quoteText.split(/\s+/).length : 0;
              const actions: { icon: typeof List; label: string; on: () => void }[] =
                activeHighlight
                  ? [
                      {
                        icon: NotebookPen,
                        label: "Nota",
                        on: () => {
                          setEditingNoteFor(activeHighlight.id);
                          // The menu would sit over the note being typed.
                          setActiveHighlightId(null);
                        },
                      },
                      {
                        icon: Copy,
                        label: "Copiar",
                        on: () =>
                          void navigator.clipboard
                            ?.writeText(activeHighlight.excerpt)
                            .then(() => toast.success("Copiado")),
                      },
                      {
                        icon: Share2,
                        label: "Citar",
                        on: () => void handleShareHighlight(activeHighlight),
                      },
                      ...(guest
                        ? []
                        : [
                            {
                              icon: MessagesSquare,
                              label: "Comentar",
                              on: () => openConversation(activeHighlight.excerpt),
                            },
                          ]),
                      {
                        icon: Trash2,
                        label: "Remover",
                        on: () => void removeHighlightWithUndo(activeHighlight),
                      },
                      {
                        icon: LumiIcon as unknown as typeof List,
                        label: "Lumi",
                        on: () => {
                          const i = activeHighlight.paragraphIndex;
                          askLumiAboutPassage("Explique em linguagem simples", "explanation", {
                            rect: { top: 0, bottom: 0, left: 0, right: 0 },
                            text: activeHighlight.excerpt,
                            context: chapter.paragraphs
                              .slice(Math.max(0, i - 1), i + 2)
                              .join(" ")
                              .slice(0, 1500),
                            startParagraphIndex: i,
                            endParagraphIndex: i,
                            startOffset: activeHighlight.startOffset ?? 0,
                            endOffset: activeHighlight.endOffset ?? 0,
                          });
                          setActiveHighlightId(null);
                        },
                      },
                    ]
                  : [
                      {
                        icon: NotebookPen,
                        label: "Nota",
                        on: () => void handleHighlightColor("gold", true),
                      },
                      {
                        icon: Copy,
                        label: "Copiar",
                        on: () => {
                          void navigator.clipboard
                            ?.writeText(selectedPassage!.text)
                            .then(() => toast.success("Copiado"));
                          close();
                        },
                      },
                      {
                        icon: BookA,
                        label: "Definir",
                        on: () =>
                          askLumiAboutPassage(
                            "Defina esta palavra ou expressão, em uma frase, no sentido usado no texto",
                            "explanation",
                          ),
                      },
                      {
                        icon: Languages,
                        label: "Traduzir",
                        on: () =>
                          askLumiAboutPassage("Traduza para português do Brasil", "translation"),
                      },
                      ...(guest
                        ? []
                        : [
                            {
                              icon: MessagesSquare,
                              label: "Comentar",
                              on: () => openConversation(selectedPassage!.text.trim()),
                            },
                          ]),
                      {
                        icon: Share2,
                        label: "Citar",
                        on: () => {
                          const quote = `“${selectedPassage!.text.trim()}” — ${book.author}, ${book.title}`;
                          const done = () => close();
                          if (navigator.share)
                            void navigator
                              .share({ text: quote })
                              .catch(() => {})
                              .finally(done);
                          else
                            void navigator.clipboard
                              ?.writeText(quote)
                              .then(() => toast.success("Citação copiada"))
                              .finally(done);
                        },
                      },
                    ];
              return (
                <motion.div
                  key={atTop ? "sel-top" : "sel-bottom"}
                  data-reader-action="true"
                  role="toolbar"
                  aria-label="Ações do trecho"
                  initial={{ opacity: 0, y: atTop ? -36 : 36, scale: 0.9 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{
                    opacity: 0,
                    y: atTop ? -24 : 24,
                    scale: 0.94,
                    transition: { duration: 0.2, ease: [0.4, 0, 1, 1] },
                  }}
                  transition={{ type: "spring", stiffness: 520, damping: 30, mass: 0.8 }}
                  className="fixed inset-x-3 z-[70] mx-auto max-w-[560px] origin-bottom rounded-[24px] px-3 pb-2.5 pt-2.5 text-white shadow-[0_24px_50px_-14px_rgba(0,0,0,.55)]"
                  style={{
                    ...(atTop
                      ? { top: "calc(env(safe-area-inset-top) + 10px)" }
                      : { bottom: "max(0.9rem, calc(env(safe-area-inset-bottom) + 0.5rem))" }),
                    background: "#1b1b1d",
                    fontFamily: "var(--font-sans)",
                  }}
                >
                  <div className="flex items-center gap-2 pl-1">
                    <p className="min-w-0 flex-1 truncate text-[12px] text-white/55">
                      <span className="font-display text-[14px] italic text-white/90">
                        “{quoteText.slice(0, 120)}”
                      </span>{" "}
                      ·{" "}
                      {activeHighlight
                        ? "destaque salvo"
                        : `${words} ${words === 1 ? "palavra" : "palavras"}`}
                    </p>
                    <button
                      data-reader-action="true"
                      aria-label="Fechar"
                      onClick={close}
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/10 text-white/80 active:scale-90"
                    >
                      <XIcon className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="mt-2 flex items-center gap-2 py-1 pl-1">
                    {HIGHLIGHT_COLORS.map((color, i) => (
                      <motion.button
                        key={color}
                        data-reader-action="true"
                        onClick={() => void handleHighlightColor(color)}
                        aria-label={
                          activeHighlight?.color === color
                            ? `Tirar destaque ${HIGHLIGHT_NAME[color]}`
                            : `Destacar em ${HIGHLIGHT_NAME[color]}`
                        }
                        aria-pressed={activeHighlight ? activeHighlight.color === color : undefined}
                        title={
                          activeHighlight?.color === color
                            ? "Toque de novo para tirar o destaque"
                            : undefined
                        }
                        initial={{ scale: 0.2, opacity: 0, y: 6 }}
                        animate={{ scale: 1, opacity: 1, y: 0 }}
                        transition={{
                          type: "spring",
                          stiffness: 620,
                          damping: 18,
                          delay: 0.06 + i * 0.04,
                        }}
                        whileTap={{ scale: 0.8 }}
                        className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full"
                      >
                        <span
                          className="block h-[28px] w-[28px] rounded-full"
                          style={{
                            backgroundColor: HIGHLIGHT_ACCENT[color],
                            boxShadow:
                              activeHighlight?.color === color
                                ? "0 0 0 2px #1b1b1d, 0 0 0 4px #fff"
                                : "inset 0 -2px 0 rgba(0,0,0,.12)",
                          }}
                        />
                      </motion.button>
                    ))}
                    <span className="flex-1" />
                    {tall && (
                      <motion.button
                        type="button"
                        data-reader-action="true"
                        onClick={() =>
                          askLumiAboutPassage("Explique em linguagem simples", "explanation")
                        }
                        initial={{ opacity: 0, x: 12 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: 0.2, type: "spring", stiffness: 420, damping: 26 }}
                        whileTap={{ scale: 0.94 }}
                        className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-lilac pl-1 pr-3 text-[13px] font-semibold text-[#131313] dark:text-foreground"
                      >
                        <LumiFace size={28} />
                        Explicar
                      </motion.button>
                    )}
                  </div>
                  <div className="mt-1.5 flex justify-between border-t border-white/[.12] px-0.5 pt-2">
                    {actions.map((a, i) => (
                      <motion.button
                        key={a.label}
                        data-reader-action="true"
                        onClick={a.on}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{
                          delay: 0.1 + i * 0.035,
                          duration: 0.32,
                          ease: [0.16, 1, 0.3, 1],
                        }}
                        whileTap={{ scale: 0.9 }}
                        className="flex min-w-0 max-w-[60px] flex-1 flex-col items-center gap-1 rounded-[14px] py-1 text-[11px] font-semibold active:bg-white/10"
                      >
                        <a.icon className="h-[19px] w-[19px]" strokeWidth={2} />
                        {a.label}
                      </motion.button>
                    ))}
                  </div>
                </motion.div>
              );
            })()}
        </AnimatePresence>
      </div>

      {/* Night light + dimmer, like a Kindle's warm light and brightness. */}
      {effectiveWarmth > 0 && (
        <div
          aria-hidden
          className="pointer-events-none fixed inset-0 z-[35] mix-blend-multiply"
          style={{ background: `rgba(255, 146, 40, ${(effectiveWarmth / 100) * 0.38})` }}
        />
      )}
      {(settings.dim ?? 0) > 0 && (
        <div
          aria-hidden
          className="pointer-events-none fixed inset-0 z-[36]"
          style={{ background: `rgba(0, 0, 0, ${(settings.dim ?? 0) / 100})` }}
        />
      )}

      {/* Quiet footer while reading — tap to cycle what it shows (mockup 08) */}
      {!settings.focusMode && (
        <button
          type="button"
          data-reader-action="true"
          onClick={() => {
            const order: NonNullable<ReaderSettings["footer"]>[] = [
              "capitulo",
              "livro",
              "pagina",
              "percent",
              "nada",
            ];
            const cur = settings.footer ?? "capitulo";
            setSettings((s) => ({
              ...s,
              footer: order[(order.indexOf(cur) + 1) % order.length],
              updatedAt: Date.now(),
            }));
          }}
          aria-label="Alternar informação do rodapé"
          className={`absolute inset-x-0 bottom-0 z-20 px-[30px] pb-[max(1.1rem,env(safe-area-inset-bottom))] ${settings.mode === "scroll" ? "pt-8" : "pt-2"} text-left transition-opacity duration-300 lg:pointer-events-auto lg:px-10 lg:pb-5 lg:opacity-100 ${
            controlsVisible ? "pointer-events-none opacity-0" : "opacity-100"
          }`}
          style={{
            fontFamily: "var(--font-sans)",
            color: theme.muted,
            // Same for the footer: the text scrolls away under a fade.
            background:
              settings.mode === "scroll"
                ? `linear-gradient(to top, ${theme.bg} 62%, transparent)`
                : undefined,
          }}
        >
          <span className="hidden items-center gap-6 text-[12.5px] font-semibold lg:flex">
            <span className="shrink-0">
              {settings.mode === "paginated"
                ? `Cap. ${romanize(chapterIndex + 1)} · pág. ${chapterPageLabel} de ${chapterPageTotal}`
                : `${Math.round(overallProgress * 100)}% lido`}
            </span>
            <span
              className="h-1 flex-1 overflow-hidden rounded-full"
              style={{ background: theme.rule }}
            >
              <span
                className="block h-full rounded-full"
                style={{ width: `${overallProgress * 100}%`, background: theme.fg }}
              />
            </span>
            <span className="shrink-0">
              {minutesLeftInChapter <= 1 ? "Menos de 1 min" : `${minutesLeftInChapter} min`}{" "}
              restantes no capítulo
            </span>
          </span>
          {(settings.footer ?? "capitulo") !== "nada" && (
            <span className="flex items-center justify-between text-xs font-semibold lg:hidden">
              <span>
                {(settings.footer ?? "capitulo") === "capitulo"
                  ? minutesLeftInChapter <= 1
                    ? "Menos de 1 min restante no capítulo"
                    : `${minutesLeftInChapter} min restantes no capítulo`
                  : settings.footer === "livro"
                    ? `${formatDuration(minutesLeftInBook)} restantes no livro`
                    : settings.footer === "pagina"
                      ? `Página ${chapterPageLabel} de ${chapterPageTotal} do capítulo`
                      : `${Math.round(overallProgress * 100)}% lido`}
              </span>
              <span className="tabular-nums">
                {settings.mode === "paginated"
                  ? `${chapterPageLabel} / ${chapterPageTotal}`
                  : `${Math.round(overallProgress * 100)}%`}
              </span>
            </span>
          )}
          <span
            className="mt-2 block h-[3px] overflow-hidden rounded-full lg:hidden"
            style={{ background: theme.rule }}
          >
            <span
              className="block h-full rounded-full"
              style={{ width: `${overallProgress * 100}%`, background: theme.fg }}
            />
          </span>
        </button>
      )}

      <TouchSelection
        enabled={touchSelect}
        areaRef={touchAreaRef}
        contentRef={contentRef}
        articleRef={articleRef}
        color={ACCENT}
        open={!!selectedPassage}
        busyRef={selectBusyRef}
        guardRef={selectGuardRef}
        onSelect={(range, box) => captureTextSelection(undefined, { range, box })}
        onAdjusting={setSelAdjusting}
      />

      {/* Pull handle → Lumi + quick reading settings */}
      <ReaderPullSheet
        hidden={controlsVisible || panelOpen || tocOpen || listenOpen || !!selectedPassage}
        hintBlocked={showPageGestureHint}
        chrome={chrome}
        pageMuted={theme.muted}
        accent={ACCENT}
        settings={settings}
        onChange={(patch) => setSettings((s) => ({ ...s, ...patch, updatedAt: Date.now() }))}
        onAsk={askLumiFromSheet}
        onToc={() => {
          setTocTab("toc");
          setTocOpen(true);
        }}
        onListen={() => setListenOpen(true)}
        onMore={() => setPanelOpen(true)}
        onNotes={() => {
          setTocTab("highlights");
          setTocOpen(true);
        }}
        openSignal={sheetSignal}
        where={{
          progress: overallProgress,
          chapterIndex,
          chapterCount: book.chapters.length,
          chapterLabel: (i) => `Cap. ${romanize(i + 1)}`,
          chapterTitle: chapter.title,
          pageLabel:
            settings.mode === "paginated" && chapterPageTotal > 0
              ? `pág. ${chapterPageLabel} de ${chapterPageTotal}`
              : `${Math.round(overallProgress * 100)}% lido`,
          timeLeft: `${formatDuration(minutesLeftInBook)} para terminar`,
          weights: bookMap.weights,
          starts: bookMap.starts,
          titles: chapterTitles,
          onSeek: (v) => {
            // Remember where you were, Kindle-style, until you go back.
            setJumpBack(
              (b) =>
                b ?? {
                  chapterIndex,
                  scrollRatio,
                  label: `Cap. ${romanize(chapterIndex + 1)}${
                    settings.mode === "paginated" ? ` · pág. ${chapterPageLabel}` : ""
                  }`,
                },
            );
            const { chapter: target, ratio } = bookMap.fromFraction(v);
            jumpTo(target, ratio);
          },
          backLabel: jumpBack?.label ?? null,
          onBack: () => {
            if (!jumpBack) return;
            jumpTo(jumpBack.chapterIndex, jumpBack.scrollRatio);
            setJumpBack(null);
          },
        }}
        pullOut={sheetPull}
      />

      {/* Controls card (mockup 09) */}
      <div
        data-reader-action="true"
        onPointerDownCapture={() => setControlsPoke((n) => n + 1)}
        className={`absolute inset-x-3 bottom-[max(1.6rem,calc(env(safe-area-inset-bottom)+0.6rem))] z-30 mx-auto max-w-[560px] origin-bottom rounded-[30px] lg:hidden px-[18px] pb-3.5 pt-[18px] transition-[opacity,transform,translate,scale] ${
          controlsVisible
            ? "translate-y-0 scale-100 opacity-100 duration-[520ms] ease-[cubic-bezier(.16,1,.3,1)]"
            : "pointer-events-none translate-y-[calc(100%+2rem)] scale-[.94] opacity-0 duration-[320ms] ease-[cubic-bezier(.5,0,.75,0)]"
        }`}
        style={{
          background: chrome.card,
          color: chrome.ink,
          fontFamily: "var(--font-sans)",
          boxShadow: `0 24px 60px -20px rgba(0,0,0,.35), inset 0 0 0 1px ${chrome.line}`,
        }}
      >
        {/* Grabber: tap it or pull it down to put the card away. */}
        <button
          type="button"
          aria-label="Fechar controles"
          tabIndex={controlsVisible ? 0 : -1}
          onClick={() => setControlsVisible(false)}
          onPointerDown={(e) => {
            const y0 = e.clientY;
            const el = e.currentTarget.parentElement;
            const move = (ev: PointerEvent) => {
              const dy = Math.max(0, ev.clientY - y0);
              if (!el) return;
              el.style.transitionDuration = "0ms";
              el.style.translate = `0 ${dy * 0.6}px`;
            };
            const up = (ev: PointerEvent) => {
              window.removeEventListener("pointermove", move);
              window.removeEventListener("pointerup", up);
              window.removeEventListener("pointercancel", up);
              if (el) {
                el.style.transitionDuration = "";
                el.style.translate = "";
              }
              if (ev.clientY - y0 > 28) setControlsVisible(false);
            };
            window.addEventListener("pointermove", move);
            window.addEventListener("pointerup", up);
            window.addEventListener("pointercancel", up);
          }}
          className="absolute inset-x-0 top-0 mx-auto flex h-[18px] w-24 touch-none items-start justify-center pt-[7px]"
        >
          <span className="h-[4px] w-9 rounded-full" style={{ background: chrome.line }} />
        </button>
        <button
          type="button"
          aria-label="Fechar"
          tabIndex={controlsVisible ? 0 : -1}
          onClick={() => setControlsVisible(false)}
          className="press absolute right-3 top-3 z-10 grid h-[30px] w-[30px] place-items-center rounded-full"
          style={{ background: chrome.surface2, color: chrome.muted }}
        >
          <XIcon className="h-[15px] w-[15px]" strokeWidth={2.4} />
        </button>
        {(() => {
          const n = book.chapters.length;
          const value = scrubValue ?? Math.round(overallProgress * 1000);
          const previewChapter = bookMap.fromFraction(value / 1000).chapter;
          const pct = value / 10;
          const commit = () => {
            if (scrubValue === null) return;
            const { chapter: target, ratio } = bookMap.fromFraction(scrubValue / 1000);
            jumpTo(target, ratio);
            setScrubValue(null);
          };
          return (
            <div className="relative h-14">
              <button
                type="button"
                onClick={() => settings.mode === "paginated" && setOverviewOpen(true)}
                title="Visão geral das páginas"
                className="absolute top-0 h-8 -translate-x-1/2 whitespace-nowrap rounded-[10px] px-3 text-xs font-semibold"
                style={{
                  // Stops short of the close button on the right.
                  left: `clamp(86px, ${pct}%, calc(100% - 112px))`,
                  background: chrome.ink,
                  color: chrome.card,
                }}
              >
                Cap. {romanize((scrubValue === null ? chapterIndex : previewChapter) + 1)}
                {scrubValue === null && settings.mode === "paginated"
                  ? ` · pág. ${bookPage}`
                  : ` · ${Math.round(pct)}%`}
              </button>
              <div
                className="absolute inset-x-0 top-[44px] h-1.5 overflow-hidden rounded-full"
                style={{ background: chrome.surface2 }}
              >
                <div
                  className="h-full rounded-full"
                  style={{ width: `${pct}%`, background: ACCENT }}
                />
              </div>
              {n > 1 &&
                n <= 60 &&
                Array.from({ length: n - 1 }, (_, i) => (
                  <i
                    key={i}
                    className="absolute top-[44px] h-1.5 w-0.5"
                    style={{
                      left: `${(bookMap.starts[i + 1] ?? (i + 1) / n) * 100}%`,
                      background: "rgba(0,0,0,.14)",
                    }}
                  />
                ))}
              <input
                type="range"
                min={0}
                max={1000}
                value={value}
                aria-label="Localização no livro"
                aria-valuetext={`${Math.round(pct)}%, capítulo ${previewChapter + 1}`}
                onChange={(e) => setScrubValue(Number(e.target.value))}
                onPointerUp={commit}
                onKeyUp={commit}
                onBlur={commit}
                className="scrub-range absolute inset-x-[-11px] top-[36px] w-[calc(100%+22px)]"
                style={{ ["--scrub-accent" as string]: ACCENT }}
              />
            </div>
          );
        })()}
        <div
          className="mt-1 flex items-center justify-between text-xs font-semibold"
          style={{ color: chrome.muted }}
        >
          <span>{Math.round(overallProgress * 100)}% lido</span>
          <span>{formatDuration(minutesLeftInBook)} para terminar</span>
        </div>
        <div className="mt-4 flex justify-between">
          {(
            [
              {
                icon: List,
                label: "Sumário",
                on: () => {
                  setTocTab("toc");
                  setTocOpen(true);
                },
              },
              { icon: Headphones, label: "Ouvir", on: () => setListenOpen(true) },
              {
                icon: NotebookPen,
                label: "Notas",
                on: () => {
                  setTocTab("highlights");
                  setTocOpen(true);
                },
              },
              {
                icon: LumiIcon as unknown as typeof List,
                label: "Lumi",
                lumi: true,
                on: () =>
                  openLumiPanel({
                    bookTitle: book.title,
                    bookAuthor: book.author,
                    chapterTitle: chapter.title,
                    chapterExcerpt: chapter.paragraphs.slice(0, 3).join(" "),
                    positionLabel: `Capítulo ${chapterIndex + 1} de ${book.chapters.length}`,
                    topic: "question",
                  }),
              },
              { icon: ALargeSmall, label: "Aparência", on: () => setPanelOpen(true) },
            ] as { icon: typeof List; label: string; lumi?: boolean; on: () => void }[]
          ).map((btn, i) => (
            <button
              key={btn.label}
              type="button"
              onClick={btn.on}
              className={`press flex w-[62px] flex-col items-center gap-1.5 transition-[opacity,translate] ${
                controlsVisible
                  ? "translate-y-0 opacity-100 duration-[520ms] ease-[cubic-bezier(.16,1,.3,1)]"
                  : "translate-y-4 opacity-0 duration-150"
              }`}
              style={{ transitionDelay: controlsVisible ? `${90 + i * 45}ms` : "0ms" }}
            >
              <span
                className="grid h-[50px] w-[50px] place-items-center rounded-[18px]"
                style={
                  btn.lumi
                    ? { background: chrome.lilac, color: "#4a3df0" }
                    : { background: chrome.surface2 }
                }
              >
                <btn.icon className="h-[21px] w-[21px]" strokeWidth={2} />
              </span>
              <span className="text-[11px] font-semibold" style={{ color: chrome.muted }}>
                {btn.label}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Keyboard shortcuts */}
      <AnimatePresence>
        {shortcutsOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[60] grid place-items-center bg-black/50 p-4 backdrop-blur-sm"
            {...backdropClose(() => setShortcutsOpen(false))}
          >
            <motion.div
              initial={{ scale: 0.95, y: 10 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.97 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-[1.75rem] p-6 shadow-2xl"
              style={{
                background: theme.bg,
                color: theme.fg,
                fontFamily: "var(--font-sans)",
                border: `1px solid ${theme.rule}`,
              }}
            >
              <p className="font-display text-3xl">Atalhos</p>
              <ul className="mt-4 space-y-2.5 text-sm">
                {[
                  ["→  Espaço  PgDn", "Próxima página"],
                  ["←  Shift+Espaço  PgUp", "Página anterior"],
                  ["T", "Sumário"],
                  ["/  F", "Buscar no livro"],
                  ["A", "Aparência"],
                  ["M", "Marcar página"],
                  ["Esc", "Fechar painéis"],
                ].map(([k, d]) => (
                  <li key={k} className="flex items-center justify-between gap-4">
                    <span style={{ color: theme.muted }}>{d}</span>
                    <kbd
                      className="rounded-md px-2 py-0.5 text-xs"
                      style={{ boxShadow: `inset 0 0 0 1px ${theme.rule}` }}
                    >
                      {k}
                    </kbd>
                  </li>
                ))}
              </ul>
              <p className="mt-5 text-xs" style={{ color: theme.muted }}>
                No celular: toque nas bordas para virar a página e no centro para mostrar os
                controles.
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Settings panel */}
      <ListenMode
        open={listenOpen}
        onClose={() => setListenOpen(false)}
        title={book.title}
        author={book.author}
        cover={book.cover}
        chapterLabel={`Cap. ${romanize(chapterIndex + 1)} · ${chapter.title}`}
        paragraphs={chapter.paragraphs}
        startParagraph={Math.floor(scrollRatio * Math.max(0, chapter.paragraphs.length - 1))}
        // Closing the player opens the page where the voice stopped.
        onPosition={(p) => jumpTo(chapterIndex, p / Math.max(1, chapter.paragraphs.length))}
        // Imported EPUB/PDF: the reader's own text, handled privately.
        privateText={isEpubReaderId(book.id) || isPdfReaderId(book.id)}
        bookKey={book.id}
        onChapterEnd={() => {
          if (chapterIndex < book.chapters.length - 1) {
            goto(chapterIndex + 1, 0);
            setTimeout(() => setListenOpen(true), 400);
          }
        }}
      />

      {settings.mode === "paginated" && overviewOpen && articleRef.current && (
        <PageOverview
          snapshot={articleRef.current.outerHTML}
          pageWidth={pageWidthPx}
          columnWidth={columnWidthPx}
          padding={PAGE_PADDING}
          pageCount={pageCount}
          current={pageIndex}
          bg={theme.bg}
          fg={theme.fg}
          label={`Cap. ${romanize(chapterIndex + 1)} · ${Math.round(overallProgress * 100)}%`}
          progress={overallProgress}
          onPick={(i) => {
            setOverviewOpen(false);
            if (i !== pageIndex) commitPage(i);
          }}
          onClose={() => setOverviewOpen(false)}
        />
      )}

      <ReaderSettingsPanel
        open={panelOpen}
        onClose={() => setPanelOpen(false)}
        settings={settings}
        onChange={(patch) => setSettings((s) => ({ ...s, ...patch, updatedAt: Date.now() }))}
        theme={theme}
        oldSpelling={oldSpelling}
      />

      {/* Table of contents / highlights / bookmarks */}
      <AnimatePresence>
        {tocOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[2px]"
              {...backdropClose(() => setTocOpen(false))}
            />
            <motion.aside
              role="dialog"
              aria-label="Sumário, destaques, marcadores e busca"
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", stiffness: 380, damping: 38 }}
              drag="x"
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={{ left: 0.6, right: 0 }}
              dragDirectionLock
              onDragEnd={(_, info) => {
                if (info.offset.x < -90 || info.velocity.x < -500) setTocOpen(false);
              }}
              className="fixed left-0 top-0 z-50 flex h-full w-full max-w-[400px] flex-col shadow-2xl sm:w-[88vw]"
              style={{
                backgroundColor: theme.bg,
                color: theme.fg,
                boxShadow: `1px 0 0 ${theme.rule}, 0 20px 60px -10px rgba(0,0,0,.35)`,
                fontFamily: "var(--font-sans)",
              }}
            >
              <div
                className="shrink-0 px-5 pb-3.5 pt-[calc(env(safe-area-inset-top)+0.6rem)]"
                style={{ boxShadow: `inset 0 -1px 0 ${theme.rule}` }}
              >
                <div className="flex items-center justify-between gap-3">
                  <p
                    className="text-[11.5px] font-bold uppercase tracking-[0.12em]"
                    style={{ color: theme.muted }}
                  >
                    Neste livro
                  </p>
                  <button
                    type="button"
                    onClick={() => setTocOpen(false)}
                    aria-label="Fechar"
                    className="-mr-2 grid h-10 w-10 shrink-0 place-items-center rounded-full transition active:scale-95"
                    style={{ background: theme.rule }}
                  >
                    <X className="h-[18px] w-[18px]" strokeWidth={2.2} />
                  </button>
                </div>
                <h3 className="mt-1 line-clamp-2 font-display text-[22px] leading-[1.15] tracking-[-0.01em]">
                  {book.title}
                </h3>
                <p className="mt-1 truncate text-[12.5px]" style={{ color: theme.muted }}>
                  {book.author}
                </p>
                <div className="mt-2.5 flex items-center gap-2.5 text-[11.5px] font-semibold tabular-nums">
                  <span
                    className="h-1 flex-1 overflow-hidden rounded-full"
                    style={{ background: theme.rule }}
                  >
                    <span
                      className="block h-full rounded-full"
                      style={{ width: `${overallProgress * 100}%`, background: theme.accent }}
                    />
                  </span>
                  <span style={{ color: theme.muted }}>
                    {Math.round(overallProgress * 100)}% · {formatDuration(minutesLeftInBook)}{" "}
                    restantes
                  </span>
                </div>
                <div
                  role="tablist"
                  className="no-scrollbar mt-3.5 flex gap-1 overflow-x-auto rounded-full p-1"
                  style={{ backgroundColor: theme.rule }}
                >
                  {(
                    [
                      { key: "toc", label: "Sumário" },
                      { key: "highlights", label: "Grifos" },
                      { key: "bookmarks", label: "Marcadores" },
                      { key: "search", label: "Buscar" },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.key}
                      role="tab"
                      aria-selected={tocTab === t.key}
                      onClick={() => setTocTab(t.key)}
                      className="h-9 flex-1 shrink-0 whitespace-nowrap rounded-full px-2 text-[12px] font-semibold transition-colors min-[360px]:px-2.5 min-[360px]:text-[12.5px]"
                      style={{
                        backgroundColor: tocTab === t.key ? theme.accent : "transparent",
                        color: tocTab === t.key ? "#fff" : theme.fg,
                      }}
                    >
                      {t.key === "bookmarks" ? (
                        <>
                          <span className="min-[360px]:hidden">Marcas</span>
                          <span className="hidden min-[360px]:inline">{t.label}</span>
                        </>
                      ) : (
                        t.label
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {tocTab === "toc" && (
                <ul
                  ref={(el) => {
                    // Open on the chapter being read, not at the top of a long list.
                    const cur = el?.querySelector<HTMLElement>("[data-current='true']");
                    if (el && cur && el.scrollTop === 0) {
                      const y = cur.getBoundingClientRect().top - el.getBoundingClientRect().top;
                      if (y > el.clientHeight * 0.6) el.scrollTop = y - el.clientHeight / 3;
                    }
                  }}
                  className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2.5 pb-[calc(env(safe-area-inset-bottom)+1rem)] pt-2"
                >
                  {book.chapters.map((c: (typeof book.chapters)[number], i: number) => {
                    const active = i === chapterIndex;
                    return (
                      <li key={c.id} data-current={active ? "true" : undefined}>
                        <button
                          onClick={() => goto(i)}
                          aria-current={active ? "true" : undefined}
                          className="flex w-full items-baseline gap-3 rounded-[14px] px-3 py-2.5 text-left transition-colors"
                          style={{
                            backgroundColor: active ? theme.accent + "1f" : "transparent",
                            color: active ? theme.accent : theme.fg,
                          }}
                        >
                          <span
                            className="w-6 shrink-0 text-[11px] font-semibold tabular-nums"
                            style={{ color: active ? theme.accent : theme.muted }}
                          >
                            {String(i + 1).padStart(2, "0")}
                          </span>
                          <span className="min-w-0 flex-1 text-[15px] font-semibold leading-snug [overflow-wrap:anywhere]">
                            {c.title}
                          </span>
                          {active && (
                            <span className="shrink-0 text-[10.5px] font-bold uppercase tracking-wide">
                              Lendo
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {tocTab === "highlights" &&
                (annotations.highlights.length === 0 ? (
                  <div className="flex-1 p-6 text-center text-sm" style={{ color: theme.muted }}>
                    <Highlighter className="mx-auto h-5 w-5" />
                    <p className="mt-3">Selecione um trecho durante a leitura para destacá-lo.</p>
                  </div>
                ) : (
                  <>
                    <div className="flex shrink-0 items-center gap-3 px-4 pt-3">
                      <p className="min-w-0 flex-1 text-[12.5px]" style={{ color: theme.muted }}>
                        {annotations.highlights.length}{" "}
                        {annotations.highlights.length === 1 ? "grifo" : "grifos"} neste livro
                      </p>
                      <ProgressButton
                        progress={exportProgress}
                        done={exportDone}
                        label="Exportar"
                        busyLabel="Exportando"
                        doneLabel="Arquivo pronto"
                        icon={<Download className="h-4 w-4" strokeWidth={2.2} />}
                        onClick={() => void handleExportHighlights()}
                        fill={theme.accent}
                        className="shrink-0"
                        style={{ background: theme.rule, color: theme.fg }}
                      />
                    </div>
                    <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-3 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
                      {[...annotations.highlights]
                        .sort(
                          (a, b) =>
                            a.chapterIndex - b.chapterIndex || a.paragraphIndex - b.paragraphIndex,
                        )
                        .map((h) => (
                          <li
                            key={h.id}
                            className="rounded-xl border p-3"
                            style={{ borderColor: theme.rule }}
                          >
                            <button
                              onClick={() => jumpToHighlight(h)}
                              className="block w-full text-left"
                            >
                              <p
                                className="text-sm"
                                style={{
                                  boxShadow: `inset 3px 0 0 0 ${HIGHLIGHT_ACCENT[h.color]}`,
                                  paddingLeft: 8,
                                }}
                              >
                                {h.excerpt}
                                {h.excerpt.length >= 140 ? "…" : ""}
                              </p>
                              {h.note && (
                                <p className="mt-2 text-xs italic" style={{ color: theme.muted }}>
                                  {h.note}
                                </p>
                              )}
                            </button>
                            <button
                              onClick={() => void removeHighlightWithUndo(h)}
                              className="mt-2 inline-flex items-center gap-1 text-[11px]"
                              style={{ color: theme.muted }}
                            >
                              <Trash2 className="h-3 w-3" /> Remover
                            </button>
                          </li>
                        ))}
                    </ul>
                  </>
                ))}

              {tocTab === "bookmarks" &&
                (bookmarkList.length === 0 ? (
                  <div className="flex-1 p-6 text-center text-sm" style={{ color: theme.muted }}>
                    <BookmarkIcon className="mx-auto h-5 w-5" />
                    <p className="mt-3">
                      Use o ícone de marcador no topo para salvar a página atual.
                    </p>
                  </div>
                ) : (
                  <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-3 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
                    {bookmarkList.map((b) => (
                      <li key={b.id} className="flex items-center gap-2">
                        <button
                          onClick={() => jumpToBookmark(b)}
                          className="flex-1 rounded-xl border px-4 py-3 text-left"
                          style={{ borderColor: theme.rule }}
                        >
                          <span className="text-[10px] tabular-nums" style={{ color: theme.muted }}>
                            Cap. {romanize(b.chapterIndex + 1)}
                            {b.page
                              ? ` · pág. ${b.page}`
                              : ` · ${Math.round(b.scrollRatio * 100)}%`}
                          </span>
                          <span className="ml-3 font-display">{humanize(b.label)}</span>
                        </button>
                        <button
                          onClick={() => void handleRemoveBookmark(b.id)}
                          aria-label="Remover marcador"
                          className="rounded-full p-2 hover:opacity-70"
                          style={{ color: theme.muted }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                ))}
              {tocTab === "search" && (
                <div className="flex min-h-0 flex-1 flex-col">
                  <div className="p-3">
                    <label
                      className="flex items-center gap-2 rounded-2xl px-3 py-2.5"
                      style={{ boxShadow: `inset 0 0 0 1px ${theme.rule}` }}
                    >
                      <SearchIcon className="h-4 w-4 shrink-0" style={{ color: theme.muted }} />
                      <input
                        autoFocus
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Buscar palavras neste livro"
                        className="min-w-0 flex-1 bg-transparent text-[16px] outline-none"
                        style={{ color: theme.fg }}
                        aria-label="Buscar no livro"
                      />
                    </label>
                    <p className="mt-2 px-1 text-[11px]" style={{ color: theme.muted }}>
                      {searchQuery.trim().length < 2
                        ? "Digite pelo menos 2 letras. Acentos são ignorados."
                        : searchResults.length === 0
                          ? "Nada encontrado."
                          : `${searchResults.length}${searchResults.length >= 80 ? "+" : ""} trechos encontrados`}
                    </p>
                  </div>
                  <ul className="min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain px-3 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
                    {searchResults.map((r) => (
                      <li key={`${r.chapterIndex}-${r.paragraphIndex}`}>
                        <button
                          onClick={() =>
                            jumpTo(
                              r.chapterIndex,
                              r.paragraphIndex /
                                Math.max(1, book.chapters[r.chapterIndex]?.paragraphs.length ?? 1),
                            )
                          }
                          className="w-full rounded-xl px-3 py-2.5 text-left text-sm transition hover:opacity-80"
                          style={{ boxShadow: `inset 0 0 0 1px ${theme.rule}` }}
                        >
                          <span
                            className="block truncate text-[10px] uppercase tracking-wider"
                            style={{ color: theme.muted }}
                          >
                            Cap. {r.chapterIndex + 1} · {book.chapters[r.chapterIndex]?.title}
                          </span>
                          <span
                            className="mt-0.5 block leading-relaxed"
                            style={{ fontFamily: readerFontFamily }}
                          >
                            {r.before}
                            <mark
                              className="rounded-sm px-0.5"
                              style={{ background: theme.accent + "40", color: "inherit" }}
                            >
                              {r.match}
                            </mark>
                            {r.after}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

function HighlightedParagraph({
  readerTheme,
  text,
  highlights,
  activeHighlightId,
  onHighlightClick,
}: {
  readerTheme: keyof typeof THEME_STYLES;
  text: string;
  highlights: Highlight[];
  activeHighlightId: string | null;
  onHighlightClick: (highlight: Highlight) => void;
}) {
  const ranges = highlights
    .map((highlight) => ({
      highlight,
      start: Math.max(0, Math.min(text.length, highlight.startOffset ?? 0)),
      end: Math.max(0, Math.min(text.length, highlight.endOffset ?? text.length)),
    }))
    .filter((range) => range.end > range.start)
    .sort((a, b) => a.start - b.start || a.end - b.end);

  const parts: React.ReactNode[] = [];
  let cursor = 0;
  for (const range of ranges) {
    // Do not nest marks when a legacy full-paragraph highlight overlaps a
    // newer selection. The newer range is still stored; rendering remains
    // readable until the legacy mark is removed.
    if (range.start < cursor) continue;
    if (range.start > cursor) {
      parts.push(text.slice(cursor, range.start));
    }
    const selected = range.highlight.id === activeHighlightId;
    parts.push(
      <mark
        key={range.highlight.id}
        data-reader-action="true"
        onClick={() => {
          if (window.getSelection()?.isCollapsed) onHighlightClick(range.highlight);
        }}
        className="cursor-pointer rounded-[0.18em] px-[0.04em] transition-shadow"
        style={{
          // Tint chosen per theme so the text keeps AA contrast on it.
          backgroundColor: highlightBackground(readerTheme, range.highlight.color),
          boxShadow: selected
            ? `inset 0 -2px 0 ${highlightUnderline(readerTheme, range.highlight.color)}, 0 0 0 1px ${HIGHLIGHT_ACCENT[range.highlight.color]}`
            : `inset 0 -2px 0 ${highlightUnderline(readerTheme, range.highlight.color)}`,
          color: "inherit",
        }}
      >
        {text.slice(range.start, range.end)}
      </mark>,
    );
    cursor = range.end;
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return <>{parts}</>;
}

function IconBtn({
  children,
  onClick,
  theme,
  label,
}: {
  children: React.ReactNode;
  onClick: () => void;
  theme: (typeof THEME_STYLES)[keyof typeof THEME_STYLES];
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className="grid h-11 w-11 shrink-0 place-items-center rounded-full transition hover:opacity-70 active:scale-95"
      style={{ color: theme.fg }}
    >
      {children}
    </button>
  );
}

function formatDuration(minutes: number): string {
  if (minutes < 60) return `${Math.max(1, minutes)} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h}h ${m}min` : `${h}h`;
}

/** "Where you are" card shown when a book opens: it springs up with the
 * progress ring filling in, waits a moment and slides away. CSS keyframes
 * (transform/opacity) so it stays smooth while the book lays itself out. */
function ResumeCard({
  leaving,
  onTap,
  progress,
  chapterLabel,
  chapterTitle,
  detail,
  timeLeft,
  chrome,
  accent,
}: {
  leaving: boolean;
  onTap: () => void;
  progress: number;
  chapterLabel: string;
  chapterTitle: string;
  detail: string;
  timeLeft: string;
  chrome: { card: string; ink: string; muted: string; line: string; surface2: string };
  accent: string;
}) {
  const fresh = progress < 0.005;
  const pct = Math.round(progress * 100);
  const R = 17;
  const C = 2 * Math.PI * R;
  return (
    <button
      type="button"
      data-reader-action="true"
      onClick={onTap}
      aria-label={`${chapterLabel}, ${detail}. Toque para ver onde você está e mais opções.`}
      className={`resume-card fixed inset-x-0 bottom-[max(3.5rem,calc(env(safe-area-inset-bottom)+2.75rem))] z-[38] mx-auto flex w-max max-w-[calc(100vw-2rem)] items-center gap-3 rounded-full py-2 pl-2 pr-5 text-left ${
        leaving ? "is-leaving" : ""
      }`}
      style={{
        background: chrome.card,
        color: chrome.ink,
        fontFamily: "var(--font-sans)",
        boxShadow: `0 18px 44px -16px rgba(0,0,0,.38), inset 0 0 0 1px ${chrome.line}`,
      }}
    >
      <span className="relative grid h-11 w-11 shrink-0 place-items-center">
        <svg width="44" height="44" viewBox="0 0 44 44" className="absolute inset-0 -rotate-90">
          <circle cx="22" cy="22" r={R} fill="none" stroke={chrome.surface2} strokeWidth="4" />
          <circle
            cx="22"
            cy="22"
            r={R}
            fill="none"
            stroke={accent}
            strokeWidth="4"
            strokeLinecap="round"
            className="resume-ring"
            style={
              {
                strokeDasharray: C,
                "--ring-from": C,
                "--ring-to": C * (1 - Math.max(0.03, progress)),
              } as React.CSSProperties
            }
          />
        </svg>
        <span className="relative text-[11px] font-bold tabular-nums">
          {fresh ? "✦" : `${pct}%`}
        </span>
      </span>
      <span className="min-w-0">
        <span className="resume-line block truncate text-[14px] font-bold leading-tight">
          {fresh ? "Boa leitura!" : `${chapterLabel} · ${chapterTitle}`}
        </span>
        <span
          className="resume-line block truncate text-[12px] font-semibold"
          style={{ color: chrome.muted, animationDelay: "560ms" }}
        >
          {fresh ? `${chapterLabel} · ${timeLeft}` : `${detail} · ${timeLeft}`}
        </span>
      </span>
    </button>
  );
}
