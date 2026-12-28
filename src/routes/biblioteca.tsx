import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowDownUp,
  BookOpen,
  Compass,
  FileUp,
  Check,
  ChevronDown,
  ChevronLeft,
  Download,
  FileText,
  Heart,
  LayoutGrid,
  LibraryBig,
  List as ListIcon,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Search,
  Star,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { BookArt } from "@/components/book-art";
import { Bookshelf } from "@/components/library/bookshelf";
import { LargeTitle } from "@/components/shell/large-title";
import { LiquidHeart } from "@/components/library/liquid-heart";
import { StatusPicker } from "@/components/library/status-picker";
import { HoldButton } from "@/components/ui/hold-button";
import { Segmented } from "@/components/ui/segmented";
import { bookFormat } from "@/lib/book-format";
import { bookLanguage } from "@/lib/book-language";
import { LUMI_PICKS } from "@/lib/editorial";
import { Lumi } from "@/components/brand/lumi";
import { useAccount } from "@/hooks/use-auth-user";
import { describeFirestoreError } from "@/lib/async-utils";
import { forgetDownloadedReaderId } from "@/lib/catalog";
import { forgetDeviceBook, useDeviceBooks, type DeviceBook } from "@/lib/device-books";
import { deleteEpubBook, deleteEpubBookFromCloud, isEpubReaderId } from "@/lib/epub-store";
import {
  removeFromLibrary,
  restoreLibraryEntry,
  setFavorite,
  setLibraryStatus,
  setRating,
  slugFor,
  subscribeLibrary,
  updateLibraryCover,
  type LibraryEntry,
  type LibraryStatus,
} from "@/lib/library";
import {
  deletePdfBook,
  deletePdfBookFromCloud,
  getPdfCoverFromCloud,
  isPdfReaderId,
} from "@/lib/pdf-store";
import {
  loadProgressLocal,
  subscribeReadingProgress,
  type ReadingProgress,
} from "@/lib/reader-store";
import { afterPaint, coverIn, playBookOpen } from "@/lib/book-motion";
import { backdropClose } from "@/lib/backdrop";
import { pageHead } from "@/lib/seo";
import {
  addPatch,
  applyPatches,
  libraryRemovals,
  settlePatch,
  usePendingRemovals,
  type PatchMap,
} from "@/lib/library-optimistic";
import { groupSeries } from "@/lib/library-series";

/* Filters live in the URL, so coming back from a book (or reloading)
   lands on the same shelf, list, order and search. */
const TAB_IDS = ["lendo", "quero-ler", "lidos", "listas"] as const;
const LIST_IDS = ["favoritos", "relendo", "abandonados", "offline", "arquivos"] as const;
const SORT_IDS = ["lidos", "adicionados", "titulo", "autor", "nota"] as const;

interface LibrarySearch {
  aba?: Tab;
  lista?: ListId;
  ordem?: SortKey;
  q?: string;
}

const pickFrom = <T extends string>(ids: readonly T[], v: unknown): T | undefined =>
  ids.includes(v as T) ? (v as T) : undefined;

export const Route = createFileRoute("/biblioteca")({
  head: () =>
    pageHead({
      name: "Biblioteca",
      description: "Seus livros: lendo, quero ler, lidos e listas.",
      path: "/biblioteca",
      noindex: true,
    }),
  validateSearch: (search: Record<string, unknown>): LibrarySearch => ({
    aba: pickFrom(TAB_IDS, search.aba),
    lista: pickFrom(LIST_IDS, search.lista),
    ordem: pickFrom(SORT_IDS, search.ordem),
    q: typeof search.q === "string" && search.q.trim() ? search.q.slice(0, 80) : undefined,
  }),
  component: BibliotecaPage,
});

/* --------------------------------- model -------------------------------- */

type Tab = (typeof TAB_IDS)[number];
type ListId = (typeof LIST_IDS)[number];
type SortKey = (typeof SORT_IDS)[number];
type View = "estante" | "grade" | "lista";

/** One shelf item, from the account library or (for guests) this device. */
interface ShelfBook {
  id: string;
  title: string;
  author: string;
  cover?: string | null;
  readerId?: string | null;
  status: LibraryStatus;
  favorite?: boolean;
  rating?: number;
  progress: number;
  lastRead: number;
  addedAt: number;
  language?: string | null;
  /** Present when the file lives on this device. */
  device?: DeviceBook;
  entry?: LibraryEntry;
  /** Lifting off the shelf on its way out (removal just started). */
  leaving?: boolean;
  /** Stands for the volumes of one work. */
  series?: { key: string; count: number; done: number; expanded: boolean };
  /** Volume number when shown inside an opened series. */
  volume?: number;
}

const TABS: { id: Tab; label: string }[] = [
  { id: "lendo", label: "Lendo" },
  { id: "quero-ler", label: "Quero ler" },
  { id: "lidos", label: "Lidos" },
  { id: "listas", label: "Listas" },
];

const LISTS: { id: ListId; label: string; hint: string; icon: typeof Heart; tint: string }[] = [
  {
    id: "favoritos",
    label: "Favoritos",
    hint: "os que você guardou no coração",
    icon: Heart,
    tint: "var(--rose)",
  },
  { id: "relendo", label: "Relendo", hint: "voltando a eles", icon: RotateCcw, tint: "var(--sky)" },
  {
    id: "offline",
    label: "Baixados no aparelho",
    hint: "abrem sem internet",
    icon: Download,
    tint: "var(--mint)",
  },
  {
    id: "arquivos",
    label: "Meus arquivos",
    hint: "EPUB, PDF e outros que você importou",
    icon: FileText,
    tint: "var(--butter)",
  },
  {
    id: "abandonados",
    label: "Deixados de lado",
    hint: "sem culpa",
    icon: XCircle,
    tint: "var(--lilac)",
  },
];

const SORT_LABEL: Record<SortKey, string> = {
  lidos: "Lidos recentemente",
  adicionados: "Adicionados recentemente",
  titulo: "Título (A–Z)",
  autor: "Autor (A–Z)",
  nota: "Melhor avaliados",
};

const STATUS_LABEL: Record<LibraryStatus, string> = {
  lendo: "Lendo",
  "quero-ler": "Quero ler",
  concluido: "Lido",
  relendo: "Relendo",
  abandonado: "Deixado de lado",
};

const VIEW_KEY = "bookverse:library-view";
/** How long "Desfazer" stays on screen; the delete runs a bit after. */
const UNDO_MS = 6000;
const DELETE_AFTER_MS = UNDO_MS + 400;
const LEAVE_MS = 360;
const SHEET_OUT_MS = 220;
/** The shelf's drop-in plays once per session, not on every filter. */
let introPlayed = false;

function ratio(p?: ReadingProgress | null): number {
  if (!p) return 0;
  const r =
    p.overallRatio ??
    ((p.chapterIndex ?? 0) + (p.scrollRatio ?? 0)) / Math.max(1, p.chapterCount ?? 1);
  return Math.max(0, Math.min(1, r));
}

/** A book kept on this device, shown on the shelf (guests, and personal
 * files the account's shelf doesn't list yet). */
function deviceShelfBook(d: DeviceBook): ShelfBook {
  const p = loadProgressLocal(d.id);
  const r = ratio(p);
  return {
    id: d.id,
    title: d.title,
    author: d.author,
    readerId: d.id,
    status: r >= 0.99 ? "concluido" : p ? "lendo" : "quero-ler",
    progress: r,
    lastRead: p?.updatedAt ?? 0,
    addedAt: d.addedAt,
    device: d,
    language: bookLanguage(d.id),
  };
}

function millis(v: unknown): number {
  if (!v) return 0;
  if (typeof v === "number") return v;
  const t = v as { toMillis?: () => number; seconds?: number };
  return t.toMillis?.() ?? (t.seconds ? t.seconds * 1000 : 0);
}

/** Gutenberg books from Lumi's picks know their edition's language. */
const pickLanguage = (readerId?: string | null) => {
  const m = /^gutenberg-(\d+)$/.exec(readerId ?? "");
  return m ? (LUMI_PICKS.find((p) => p.gutenbergId === Number(m[1]))?.lang ?? null) : null;
};

const isPersonalFile = (id?: string | null) => !!id && (isEpubReaderId(id) || isPdfReaderId(id));

/* --------------------------------- page --------------------------------- */

function BibliotecaPage() {
  const { state: account, user } = useAccount();
  const member = account === "member";
  const uid = member && user ? user.uid : null;
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const device = useDeviceBooks();
  const search = Route.useSearch();

  const [entries, setEntries] = useState<LibraryEntry[] | null>(null);
  const [progress, setProgress] = useState<Map<string, ReadingProgress & { bookId: string }>>(
    () => new Map(),
  );
  const tab: Tab = search.aba ?? "lendo";
  const list: ListId | null = search.lista ?? null;
  const sort: SortKey = search.ordem ?? "lidos";
  const [sortOpen, setSortOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(() => !!search.q);
  const [query, setQuery] = useState(search.q ?? "");
  const [view, setView] = useState<View>("estante");
  const [sheet, setSheet] = useState<ShelfBook | null>(null);
  const [patches, setPatches] = useState<PatchMap<Partial<LibraryEntry>>>(() => new Map());
  const patchSeq = useRef(0);
  /** Books on their way out: false = still shown while the sheet slides
   * away, true = folding/fading out. */
  const [leaving, setLeaving] = useState<ReadonlyMap<string, boolean>>(() => new Map());
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const [settled, setSettled] = useState(() => introPlayed);
  const removing = usePendingRemovals();
  const coverRecovery = useRef(new Set<string>());

  const searchRef = useRef(search);
  searchRef.current = search;
  const setSearch = useCallback(
    (patch: Partial<LibrarySearch>) =>
      void navigate({
        to: "/biblioteca",
        search: { ...searchRef.current, ...patch },
        replace: true,
        resetScroll: false,
      }),
    [navigate],
  );

  // The search box writes to the URL a moment after typing stops.
  useEffect(() => {
    const q = query.trim() || undefined;
    if (q === search.q) return;
    const t = setTimeout(() => setSearch({ q }), 300);
    return () => clearTimeout(t);
  }, [query, search.q, setSearch]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(VIEW_KEY);
      if (saved === "lista" || saved === "grade" || saved === "estante") setView(saved);
    } catch {
      // ignore
    }
  }, []);
  function changeView(v: View) {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    if (!uid) {
      setEntries(null);
      return;
    }
    const unsubs = [
      subscribeLibrary(uid, setEntries),
      subscribeReadingProgress(uid, (items) =>
        setProgress(new Map(items.map((p) => [p.bookId, p]))),
      ),
    ];
    const t = setTimeout(() => setEntries((e) => e ?? []), 10000);
    return () => {
      unsubs.forEach((u) => u());
      clearTimeout(t);
    };
  }, [uid]);

  // PDFs imported before covers existed get one from their cloud copy.
  useEffect(() => {
    if (!uid || !entries) return;
    for (const e of entries) {
      if (e.cover || !e.readerId || !isPdfReaderId(e.readerId)) continue;
      if (coverRecovery.current.has(e.readerId)) continue;
      coverRecovery.current.add(e.readerId);
      void getPdfCoverFromCloud(uid, e.readerId).then((c) => {
        if (c) void updateLibraryCover(uid, e.id, c);
      });
    }
  }, [entries, uid]);

  const allBooks: ShelfBook[] | null = useMemo(() => {
    const byReader = new Map(device.map((d) => [d.id, d]));
    if (account === "loading") return null;
    if (uid) {
      if (!entries) return null;
      // Changes made here show at once (patches), before Firestore answers.
      const shelf = applyPatches(entries, patches).map((e): ShelfBook => {
        const p = e.readerId ? (progress.get(e.readerId) ?? loadProgressLocal(e.readerId)) : null;
        return {
          id: e.id,
          title: e.title,
          author: e.author,
          cover: e.cover,
          readerId: e.readerId,
          status: e.status,
          favorite: e.favorite,
          rating: e.rating,
          progress: e.status === "concluido" ? 1 : ratio(p),
          lastRead: p?.updatedAt ?? 0,
          addedAt: millis(e.addedAt),
          device: e.readerId ? byReader.get(e.readerId) : undefined,
          language: e.language ?? bookLanguage(e.readerId) ?? pickLanguage(e.readerId),
          entry: e,
        };
      });
      // Personal files on this device that the account's shelf doesn't
      // list yet (still being sent, or imported before signing in): shown
      // too, so nothing disappears while the background sync catches up.
      const listed = new Set(entries.map((e) => e.readerId).filter(Boolean));
      const pending = device
        .filter((d) => d.origin === "arquivo" && !listed.has(d.id))
        .map((d) => deviceShelfBook(d));
      return pending.length ? [...shelf, ...pending] : shelf;
    }
    // Guests: the books kept on this device.
    return device.map((d) => deviceShelfBook(d));
  }, [account, uid, entries, patches, progress, device]);

  // A book being removed stays (fading out) for a moment, then is hidden
  // until its delete runs or "Desfazer" brings it back.
  const books = useMemo(
    () =>
      allBooks
        ?.filter((b) => !removing.has(b.id) || leaving.has(b.id))
        .map((b) => (leaving.get(b.id) ? { ...b, leaving: true } : b)) ?? null,
    [allBooks, removing, leaving],
  );

  useEffect(() => {
    if (settled || !books) return;
    const t = setTimeout(() => {
      introPlayed = true;
      setSettled(true);
    }, 1500);
    return () => clearTimeout(t);
  }, [settled, books]);

  const inTab = (b: ShelfBook, t: Tab) =>
    t === "lendo"
      ? b.status === "lendo" || b.status === "relendo"
      : t === "quero-ler"
        ? b.status === "quero-ler"
        : t === "lidos"
          ? b.status === "concluido"
          : false;

  const inList = (b: ShelfBook, l: ListId) =>
    l === "favoritos"
      ? !!b.favorite
      : l === "relendo"
        ? b.status === "relendo"
        : l === "abandonados"
          ? b.status === "abandonado"
          : l === "offline"
            ? !!b.device
            : isPersonalFile(b.readerId);

  const counts = useMemo(() => {
    const c = { lendo: 0, "quero-ler": 0, lidos: 0, listas: LISTS.length } as Record<Tab, number>;
    for (const b of books ?? [])
      if (!b.leaving)
        for (const t of ["lendo", "quero-ler", "lidos"] as Tab[]) if (inTab(b, t)) c[t] += 1;
    return c;
  }, [books]);

  const q = (search.q ?? "").trim().toLowerCase();

  const visible = useMemo(() => {
    let out = (books ?? []).filter((b) => (list ? inList(b, list) : inTab(b, tab)));
    if (q) {
      out = (books ?? []).filter(
        (b) => b.title.toLowerCase().includes(q) || b.author.toLowerCase().includes(q),
      );
    }
    const s = [...out];
    if (sort === "titulo") s.sort((a, b) => a.title.localeCompare(b.title, "pt-BR"));
    else if (sort === "autor") s.sort((a, b) => a.author.localeCompare(b.author, "pt-BR"));
    else if (sort === "nota") s.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    else if (sort === "adicionados") s.sort((a, b) => b.addedAt - a.addedAt);
    else s.sort((a, b) => b.lastRead - a.lastRead || b.addedAt - a.addedAt);
    // "Lendo" continues with what's next in the queue, marked "Novo".
    if (!list && !q && tab === "lendo") {
      const next = (books ?? [])
        .filter((b) => b.status === "quero-ler")
        .sort((a, b) => b.addedAt - a.addedAt)
        .slice(0, 9);
      s.push(...next);
    }
    return s;
  }, [books, tab, list, sort, q]);

  // Volumes of one work share a line; opening it shows them right after.
  const display = useMemo(() => {
    const out: ShelfBook[] = [];
    for (const e of groupSeries(visible)) {
      if (e.kind === "book") {
        out.push(e.book);
        continue;
      }
      const open = expanded.has(e.key);
      const vols = e.volumes.map((v) => v.book);
      out.push({
        id: `serie:${e.key}`,
        title: e.title,
        author: e.author,
        cover: vols.find((b) => b.cover)?.cover ?? null,
        readerId: null,
        status: e.done === vols.length ? "concluido" : e.progress > 0 ? "lendo" : "quero-ler",
        progress: e.progress,
        lastRead: Math.max(...vols.map((b) => b.lastRead)),
        addedAt: Math.max(...vols.map((b) => b.addedAt)),
        leaving: vols.every((b) => b.leaving),
        series: { key: e.key, count: vols.length, done: e.done, expanded: open },
      });
      if (open) for (const v of e.volumes) out.push({ ...v.book, volume: v.number });
    }
    return out;
  }, [visible, expanded]);

  const toggleSeries = (key: string) =>
    setExpanded((s) => {
      const n = new Set(s);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });

  function open(b: ShelfBook) {
    if (b.series) return toggleSeries(b.series.key);
    if (b.readerId) void navigate({ to: "/reader/$bookId", params: { bookId: b.readerId } });
    else
      void navigate({
        to: "/livro/$slug",
        params: { slug: slugFor(b.title, b.author) || "livro" },
        search: { title: b.title, author: b.author, ...(b.cover ? { cover: b.cover } : {}) },
      });
  }

  function more(b: ShelfBook) {
    if (b.series) return toggleSeries(b.series.key);
    setSheet(b);
  }

  /** Shows `patch` at once, writes behind; a failure puts the old value back. */
  function mutate(
    b: ShelfBook,
    patch: Partial<LibraryEntry>,
    write: () => Promise<void>,
    fail: string,
  ) {
    const id = b.entry?.id;
    if (!id) return;
    const seq = ++patchSeq.current;
    setPatches((m) => addPatch(m, id, patch, seq));
    write()
      .catch((err) =>
        toast.error(describeFirestoreError(err, fail), {
          description: "Nada mudou: voltamos como estava.",
        }),
      )
      .finally(() => setPatches((m) => settlePatch(m, id, seq)));
  }

  /** Keeps the book in place while the sheet slides away, then folds it
   * out where the person can see it. */
  function leave(id: string) {
    const set = (v: boolean | null) =>
      setLeaving((m) => {
        const n = new Map(m);
        if (v === null) n.delete(id);
        else n.set(id, v);
        return n;
      });
    if (reduce) return;
    set(false);
    setTimeout(() => set(true), SHEET_OUT_MS);
    setTimeout(() => set(null), SHEET_OUT_MS + LEAVE_MS);
  }

  /** Catalogue books: hidden now, deleted after the "Desfazer" window. */
  function removeWithUndo(b: ShelfBook) {
    const entry = b.entry;
    const rid = b.readerId;
    const signedIn = uid;
    setSheet(null);
    leave(b.id);
    libraryRemovals.schedule(
      b.id,
      async () => {
        if (signedIn && entry) await removeFromLibrary(signedIn, entry.id);
        else if (rid) {
          if (isPdfReaderId(rid)) await deletePdfBook(rid);
          else await deleteEpubBook(rid);
        }
        if (rid) {
          forgetDeviceBook(rid);
          forgetDownloadedReaderId(rid);
        }
      },
      {
        delayMs: DELETE_AFTER_MS,
        onError: (err) =>
          toast.error(describeFirestoreError(err, "Não foi possível remover este livro."), {
            description: "Ele continua na sua biblioteca.",
          }),
      },
    );
    toast(signedIn ? "Livro removido" : "Livro removido do aparelho", {
      description: b.title,
      duration: UNDO_MS,
      action: {
        label: "Desfazer",
        onClick: () => {
          if (libraryRemovals.undo(b.id)) return;
          // The delete already ran (the toast was paused): put it back
          // exactly as it was.
          if (signedIn && entry)
            void restoreLibraryEntry(signedIn, entry).catch((err) =>
              toast.error(describeFirestoreError(err, "Não foi possível devolver o livro.")),
            );
          else toast.error("O livro já saiu deste aparelho. Baixe de novo em Explorar.");
        },
      },
    });
  }

  /** Personal files (EPUB/PDF imported): confirmed by holding; no undo. */
  function deleteFile(b: ShelfBook) {
    const entry = b.entry;
    const rid = b.readerId;
    const signedIn = uid;
    setSheet(null);
    leave(b.id);
    libraryRemovals.schedule(
      b.id,
      async () => {
        if (signedIn && entry) {
          if (rid && isEpubReaderId(rid)) {
            await deleteEpubBookFromCloud(signedIn, rid);
            await deleteEpubBook(rid).catch(() => {});
          } else if (rid && isPdfReaderId(rid)) {
            await deletePdfBookFromCloud(signedIn, rid);
            await deletePdfBook(rid).catch(() => {});
          }
          await removeFromLibrary(signedIn, entry.id);
        } else if (rid) {
          if (isPdfReaderId(rid)) await deletePdfBook(rid);
          else await deleteEpubBook(rid);
        }
        if (rid) {
          forgetDeviceBook(rid);
          forgetDownloadedReaderId(rid);
        }
        toast.success("Arquivo apagado.", { description: b.title });
      },
      {
        // Just long enough for it to leave the shelf.
        delayMs: reduce ? 0 : SHEET_OUT_MS + LEAVE_MS + 20,
        onError: (err) =>
          toast.error(describeFirestoreError(err, "Não foi possível apagar o arquivo."), {
            description: "Ele continua na sua biblioteca.",
          }),
      },
    );
  }

  const showingLists = tab === "listas" && !list && !q;
  const sheetBook = sheet ? (allBooks?.find((b) => b.id === sheet.id) ?? sheet) : null;
  const nextReading = useMemo(
    () =>
      (books ?? [])
        .filter((b) => b.status === "lendo" || b.status === "relendo")
        .sort((a, b) => b.lastRead - a.lastRead)[0] ?? null,
    [books],
  );

  return (
    <div className="mx-auto max-w-5xl pb-10 pt-[calc(env(safe-area-inset-top)+0.875rem)] lg:px-6 lg:pt-10">
      <header className="flex items-center justify-between gap-3 px-[22px] pt-2 lg:px-4">
        <LargeTitle
          compact="Biblioteca"
          className="min-w-0 font-display text-[clamp(30px,9vw,44px)] leading-none tracking-[-0.035em] lg:text-[56px]"
        >
          Biblioteca
        </LargeTitle>
        <div className="flex items-center gap-2.5">
          <Link
            to="/adicionar"
            search={{}}
            aria-label="Adicionar livros: importar arquivos ou baixar grátis"
            className="press inline-flex h-[44px] items-center gap-1.5 rounded-full bg-foreground shrink-0 pl-3 pr-4 max-[339px]:pr-3 text-[14.5px] font-semibold text-background"
          >
            <Plus className="h-[20px] w-[20px]" strokeWidth={2.4} />
            <span className="max-[339px]:hidden">Adicionar</span>
          </Link>
        </div>
      </header>

      <AnimatePresence initial={false}>
        {searchOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden px-4 lg:px-4"
          >
            <label className="mt-4 flex h-12 items-center gap-2.5 rounded-[16px] bg-card px-3.5 shadow-[inset_0_0_0_1px_var(--border)]">
              <Search className="h-[18px] w-[18px] text-faint" />
              <input
                autoFocus={!query}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Título ou autor na sua biblioteca"
                aria-label="Buscar na biblioteca"
                className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-faint"
              />
            </label>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Tabs */}
      <Segmented
        role="tablist"
        label="Estantes"
        value={q ? null : tab}
        onChange={(t) => {
          setQuery("");
          setSearch({ aba: t === "lendo" ? undefined : t, lista: undefined, q: undefined });
        }}
        className="mx-4 mt-5 rounded-[20px] bg-surface-2 p-1 lg:max-w-xl"
        pillClassName="rounded-[16px] bg-card shadow-[0_2px_8px_rgba(0,0,0,.07)]"
        optionClassName="rounded-[16px] py-2 text-center text-muted-foreground data-[on=true]:text-foreground"
        options={TABS.map((t) => ({
          value: t.id,
          label: <span className="block text-[14.5px] font-semibold">{t.label}</span>,
          sub: (
            <span className="num block text-[13.5px] text-faint">{books ? counts[t.id] : "–"}</span>
          ),
          ariaLabel: books ? `${t.label}, ${counts[t.id]}` : t.label,
        }))}
      />

      {account === "guest" && (
        <div className="mx-4 mt-3 flex items-center gap-3 rounded-[18px] bg-accent-soft px-3.5 py-3">
          <p className="min-w-0 flex-1 text-[12.5px] leading-snug text-[#7a2c12]">
            Mostrando os livros deste aparelho. Entre para guardar sua estante e ler em qualquer
            lugar.
          </p>
          <Link
            to="/auth"
            search={{ redirect: "/biblioteca" }}
            className="press shrink-0 rounded-full bg-foreground px-3.5 py-2 text-[12.5px] font-semibold text-background"
          >
            Entrar
          </Link>
        </div>
      )}

      {showingLists ? (
        <ListsView
          books={books ?? []}
          inList={inList}
          onOpen={(l) => setSearch({ lista: l })}
          settled={settled}
        />
      ) : (
        <>
          {/* Sort + view */}
          <div className="mt-5 flex items-center justify-between px-[22px] lg:px-4">
            {list ? (
              <button
                type="button"
                onClick={() => setSearch({ lista: undefined })}
                className="press -ml-1 flex min-h-11 items-center gap-1 text-[15px] font-semibold"
              >
                <ChevronLeft className="h-5 w-5" />
                {LISTS.find((l) => l.id === list)?.label}
              </button>
            ) : (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setSortOpen((o) => !o)}
                  aria-expanded={sortOpen}
                  className="press flex min-h-11 min-w-0 items-center gap-2 whitespace-nowrap text-[15px] font-semibold text-muted-foreground max-[359px]:text-[13.5px]"
                >
                  <ArrowDownUp className="h-[17px] w-[17px]" strokeWidth={2.1} />
                  {q ? "Resultados" : SORT_LABEL[sort]}
                </button>
                <AnimatePresence>
                  {sortOpen && (
                    <>
                      <button
                        type="button"
                        aria-label="Fechar"
                        className="fixed inset-0 z-30 cursor-default"
                        {...backdropClose(() => setSortOpen(false))}
                      />
                      <motion.ul
                        initial={{ opacity: 0, y: -6, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -6, scale: 0.98 }}
                        className="absolute left-0 top-11 z-40 w-60 rounded-[18px] bg-popover p-1.5 shadow-xl ring-1 ring-border"
                      >
                        {(Object.keys(SORT_LABEL) as SortKey[]).map((k) => (
                          <li key={k}>
                            <button
                              type="button"
                              onClick={() => {
                                setSearch({ ordem: k === "lidos" ? undefined : k });
                                setSortOpen(false);
                              }}
                              className="flex w-full items-center justify-between rounded-[12px] px-3 py-2.5 text-left text-[14px] font-medium hover:bg-surface-2"
                            >
                              {SORT_LABEL[k]}
                              {sort === k && <Check className="h-4 w-4 text-gold" />}
                            </button>
                          </li>
                        ))}
                      </motion.ul>
                    </>
                  )}
                </AnimatePresence>
              </div>
            )}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setSearchOpen((o) => !o);
                  if (searchOpen) {
                    setQuery("");
                    setSearch({ q: undefined });
                  }
                }}
                aria-label={searchOpen ? "Fechar busca" : "Buscar na biblioteca"}
                aria-pressed={searchOpen}
                className={`press grid h-11 w-11 place-items-center rounded-full transition ${
                  searchOpen ? "bg-card shadow-[inset_0_0_0_1px_var(--border)]" : "text-faint"
                }`}
              >
                {searchOpen ? (
                  <X className="h-5 w-5" />
                ) : (
                  <Search className="h-5 w-5" strokeWidth={2} />
                )}
              </button>
              {(
                [
                  ["estante", LibraryBig, "Estante"],
                  ["grade", LayoutGrid, "Grade"],
                  ["lista", ListIcon, "Lista"],
                ] as const
              ).map(([v, Icon, label]) => (
                <button
                  key={v}
                  type="button"
                  aria-label={`Ver em ${label.toLowerCase()}`}
                  aria-pressed={view === v}
                  onClick={() => changeView(v)}
                  className={`press grid h-11 w-11 place-items-center rounded-full transition max-[359px]:w-10 ${
                    view === v ? "bg-card shadow-[inset_0_0_0_1px_var(--border)]" : "text-faint"
                  }`}
                >
                  <Icon className="h-5 w-5" strokeWidth={2} />
                </button>
              ))}
            </div>
          </div>

          {books === null ? (
            <GridSkeleton />
          ) : display.length === 0 ? (
            <EmptyShelf
              tab={tab}
              list={list}
              query={search.q ?? ""}
              total={books.length}
              counts={counts}
              next={nextReading}
              onTab={(t) => setSearch({ aba: t === "lendo" ? undefined : t, lista: undefined })}
              onOpen={open}
            />
          ) : view === "estante" ? (
            <Bookshelf
              books={display}
              settled={settled}
              label={
                q
                  ? "Resultados"
                  : list
                    ? (LISTS.find((l) => l.id === list)?.label ?? "Estante")
                    : `${TABS.find((t) => t.id === tab)?.label ?? "Estante"} · ${visible.filter((b) => !b.leaving).length}`
              }
              onOpen={(b) => open(b as ShelfBook)}
              onMore={(b) => more(b as ShelfBook)}
            />
          ) : view === "grade" ? (
            <ul className="mt-4 grid grid-cols-3 gap-x-4 gap-y-7 px-[22px] sm:grid-cols-4 lg:grid-cols-6 lg:px-4">
              <AnimatePresence initial={false}>
                {display.map((b, i) => (
                  <GridItem
                    key={b.id}
                    book={b}
                    index={i}
                    settled={settled}
                    onOpen={() => open(b)}
                    onMore={() => more(b)}
                  />
                ))}
              </AnimatePresence>
            </ul>
          ) : (
            <ul className="surface-card mx-4 mt-4 px-3.5 lg:mx-4">
              {display.map((b, i) => (
                <RowItem
                  key={b.id}
                  book={b}
                  last={i === display.length - 1}
                  onOpen={() => open(b)}
                  onMore={() => more(b)}
                />
              ))}
            </ul>
          )}
        </>
      )}

      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {sheetBook && (
              <BookSheet
                key={sheetBook.id}
                book={sheetBook}
                uid={uid}
                onOpen={() => {
                  open(sheetBook);
                  setSheet(null);
                }}
                onClose={() => setSheet(null)}
                onStatus={(s) =>
                  mutate(
                    sheetBook,
                    { status: s },
                    () => setLibraryStatus(uid!, sheetBook.entry!.id, s, sheetBook.entry),
                    "Não foi possível mudar a estante.",
                  )
                }
                onFavorite={(v) =>
                  mutate(
                    sheetBook,
                    { favorite: v },
                    () => setFavorite(uid!, sheetBook.entry!.id, v),
                    "Não foi possível favoritar.",
                  )
                }
                onRating={(v) =>
                  mutate(
                    sheetBook,
                    { rating: v },
                    () => setRating(uid!, sheetBook.entry!.id, v),
                    "Não foi possível salvar a nota.",
                  )
                }
                onRemove={() => removeWithUndo(sheetBook)}
                onDeleteFile={() => deleteFile(sheetBook)}
              />
            )}
          </AnimatePresence>,
          document.body,
        )}
    </div>
  );
}

/* ------------------------------- shelf items ---------------------------- */

function useLongPress(cb: () => void) {
  const timer = useRef<number | null>(null);
  const fired = useRef(false);
  const clear = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
  };
  return {
    fired,
    handlers: {
      onPointerDown: () => {
        fired.current = false;
        clear();
        timer.current = window.setTimeout(() => {
          fired.current = true;
          navigator.vibrate?.(8);
          cb();
        }, 480);
      },
      onPointerUp: clear,
      onPointerLeave: clear,
      onPointerCancel: clear,
      onContextMenu: (e: React.MouseEvent) => {
        e.preventDefault();
        clear();
        fired.current = true;
        cb();
      },
    },
  };
}

function ProgressLine({ book }: { book: ShelfBook }) {
  if (book.series) {
    const pct = Math.round(book.progress * 100);
    return (
      <div>
        <p className="text-[12.5px] font-semibold text-muted-foreground">
          {book.series.count} volumes
          {book.series.done ? ` · ${book.series.done} lido${book.series.done > 1 ? "s" : ""}` : ""}
        </p>
        <div className="mt-1.5 flex items-center gap-2.5">
          <div className="h-[5px] flex-1 overflow-hidden rounded-full bg-accent-soft">
            <div
              className="h-full rounded-full bg-gold"
              style={{ width: `${Math.max(pct ? 4 : 0, pct)}%` }}
            />
          </div>
          <span className="num text-[13.5px] font-semibold">{pct}%</span>
        </div>
      </div>
    );
  }
  if (book.status === "concluido") {
    return book.rating ? (
      <span className="flex items-center gap-0.5 text-gold" aria-label={`${book.rating} estrelas`}>
        {Array.from({ length: 5 }, (_, i) => (
          <Star
            key={i}
            className={`h-[13px] w-[13px] ${i < book.rating! ? "fill-current" : "text-border"}`}
            strokeWidth={2}
          />
        ))}
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 rounded-full bg-mint px-2.5 py-1 text-[12px] font-semibold text-[#1f6b46]">
        <Check className="h-3 w-3" strokeWidth={3} /> Lido
      </span>
    );
  }
  if (book.progress <= 0.005) {
    return (
      <span className="rounded-full bg-surface-2 px-3 py-1 text-[13px] font-semibold text-muted-foreground">
        Novo
      </span>
    );
  }
  const pct = Math.round(book.progress * 100);
  return (
    <div className="flex items-center gap-2.5">
      <div className="h-[5px] flex-1 overflow-hidden rounded-full bg-accent-soft">
        <div className="h-full rounded-full bg-gold" style={{ width: `${Math.max(4, pct)}%` }} />
      </div>
      <span className="num text-[13.5px] font-semibold">{pct}%</span>
    </div>
  );
}

function GridItem({
  book,
  index,
  settled,
  onOpen,
  onMore,
}: {
  book: ShelfBook;
  index: number;
  /** The entrance already played this session. */
  settled: boolean;
  onOpen: () => void;
  onMore: () => void;
}) {
  const { fired, handlers } = useLongPress(onMore);
  const series = book.series;
  return (
    <motion.li
      // Reflow animation only for the cards on screen: measuring every
      // card of a big library on each change was a visible hitch.
      layout={index < 24}
      initial={settled ? false : { opacity: 0.55, y: 12 }}
      animate={
        book.leaving
          ? {
              opacity: 0,
              y: -10,
              scale: 0.9,
              transition: { duration: 0.3, ease: [0.16, 1, 0.3, 1] },
            }
          : {
              opacity: 1,
              y: 0,
              scale: 1,
              transition: { delay: settled ? 0 : Math.min(index, 12) * 0.025 },
            }
      }
      exit={{ opacity: 0, scale: 0.94 }}
      className="group relative list-none"
    >
      <button
        type="button"
        {...handlers}
        onClick={(e) => {
          if (fired.current) return;
          if (!series && book.readerId && playBookOpen(coverIn(e.currentTarget)))
            afterPaint(onOpen);
          else onOpen();
        }}
        aria-expanded={series ? series.expanded : undefined}
        className="press block w-full select-none text-left [-webkit-touch-callout:none]"
        aria-label={
          series
            ? `${book.title}, ${book.author}, ${series.count} volumes. ${series.expanded ? "Recolher volumes" : "Ver volumes"}`
            : `${book.title}${book.volume ? `, volume ${book.volume}` : ""}, ${book.author}`
        }
      >
        <span className="relative block">
          {series ? (
            <span className="series-stack">
              <BookArt title={book.title} author={book.author} cover={book.cover} />
            </span>
          ) : (
            <BookArt title={book.title} author={book.author} cover={book.cover} live />
          )}
          {series ? (
            <span className="shelf-label" style={{ "--tone": "#7a5a2a" } as React.CSSProperties}>
              {series.count} vol.
            </span>
          ) : book.volume ? (
            <span className="shelf-label" style={{ "--tone": "#7a5a2a" } as React.CSSProperties}>
              Vol. {book.volume}
            </span>
          ) : (
            <FormatTag book={book} />
          )}
        </span>
      </button>
      <button
        type="button"
        onClick={onMore}
        aria-label={`Opções de ${book.title}`}
        className="absolute right-1.5 top-1.5 grid h-8 w-8 place-items-center rounded-full bg-black/45 text-white opacity-0 backdrop-blur transition group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:hidden"
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
      <div className="mt-2.5 min-h-[26px]">
        <ProgressLine book={book} />
      </div>
    </motion.li>
  );
}

/** EPUB · PDF · Online… so every book says what it is. */
function FormatTag({ book, inline = false }: { book: ShelfBook; inline?: boolean }) {
  const f = bookFormat(book);
  const text = f.label === "ONLINE" ? "Online" : f.label === "SALVO" ? "Lista" : f.label;
  return (
    <span
      title={`${f.label} · ${f.origin}`}
      className={
        inline
          ? "shrink-0 rounded-[4px] px-1.5 py-px text-[9.5px] font-extrabold uppercase tracking-[0.06em] text-white"
          : "shelf-label"
      }
      style={{ "--tone": f.tone, background: inline ? f.tone : undefined } as React.CSSProperties}
    >
      {text}
    </span>
  );
}

function RowItem({
  book,
  last,
  onOpen,
  onMore,
}: {
  book: ShelfBook;
  last: boolean;
  onOpen: () => void;
  onMore: () => void;
}) {
  const series = book.series;
  return (
    // Removing: the row folds its height to zero (grid 1fr → 0fr) while it
    // fades, so the rows below close up smoothly instead of jumping.
    <li className="lib-leave" data-leaving={book.leaving || undefined}>
      <div>
        <div
          className={`flex items-center gap-3 py-3 ${book.volume ? "pl-5" : ""} ${last ? "" : "border-b border-border"}`}
        >
          <button
            type="button"
            onClick={onOpen}
            aria-expanded={series ? series.expanded : undefined}
            aria-label={
              book.volume
                ? `${book.title}, ${book.author}${book.progress > 0.005 ? `, ${Math.round(book.progress * 100)}% lido` : ""}`
                : undefined
            }
            className="press flex min-w-0 flex-1 items-center gap-3 text-left"
          >
            <div className={`w-[46px] shrink-0 ${series ? "series-stack" : ""}`}>
              <BookArt
                title={book.title}
                author={book.author}
                cover={book.cover}
                showText={false}
              />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-semibold">
                {book.volume ? `Volume ${book.volume}` : book.title}
              </p>
              <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[12.5px] text-muted-foreground">
                {!series && <FormatTag book={book} inline />}
                <span className="truncate">{book.author}</span>
              </p>
              <div className="mt-2 max-w-[220px]">
                <ProgressLine book={book} />
              </div>
            </div>
            {series && (
              <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center text-faint">
                <ChevronDown
                  className={`h-5 w-5 transition-transform duration-300 ${series.expanded ? "rotate-180" : ""}`}
                />
              </span>
            )}
          </button>
          {!series && (
            <button
              type="button"
              onClick={onMore}
              aria-label={`Opções de ${book.title}`}
              className="press grid h-11 w-11 shrink-0 place-items-center rounded-full text-faint"
            >
              <MoreHorizontal className="h-5 w-5" />
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

/* --------------------------------- lists -------------------------------- */

function ListsView({
  books,
  inList,
  onOpen,
  settled,
}: {
  books: ShelfBook[];
  inList: (b: ShelfBook, l: ListId) => boolean;
  onOpen: (l: ListId) => void;
  settled: boolean;
}) {
  return (
    <ul className="mt-5 grid grid-cols-1 gap-2.5 px-4 sm:grid-cols-2">
      {LISTS.map((l, i) => {
        const items = books.filter((b) => inList(b, l.id));
        const Icon = l.icon;
        return (
          <motion.li
            key={l.id}
            initial={settled ? false : { opacity: 0.55, transform: "translateY(10px)" }}
            animate={{
              opacity: 1,
              transform: "none",
              transition: { delay: settled ? 0 : i * 0.04 },
            }}
            className="list-none"
          >
            <button
              type="button"
              onClick={() => onOpen(l.id)}
              className="surface-card press flex w-full items-center gap-3.5 rounded-[22px] p-3.5 text-left"
            >
              <span
                className="grid h-[52px] w-[52px] shrink-0 place-items-center rounded-[16px] text-[#131313] dark:text-foreground"
                style={{ background: l.tint }}
              >
                <Icon className="h-[22px] w-[22px]" strokeWidth={2} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[15.5px] font-semibold">{l.label}</p>
                <p className="mt-0.5 truncate text-[12.5px] text-muted-foreground">{l.hint}</p>
              </div>
              <div className="flex shrink-0 items-center">
                {items.slice(0, 3).map((b, k) => (
                  <div
                    key={b.id}
                    className="w-[26px]"
                    style={{ marginLeft: k ? -10 : 0, transform: `rotate(${(k - 1) * 6}deg)` }}
                  >
                    <BookArt title={b.title} author={b.author} cover={b.cover} showText={false} />
                  </div>
                ))}
                <span className="num ml-2.5 min-w-[18px] text-right text-[14px] font-semibold text-faint">
                  {items.length}
                </span>
              </div>
            </button>
          </motion.li>
        );
      })}
    </ul>
  );
}

/* ------------------------------ empty states ---------------------------- */

function EmptyShelf({
  tab,
  list,
  query,
  total,
  counts,
  next,
  onTab,
  onOpen,
}: {
  tab: Tab;
  list: ListId | null;
  query: string;
  total: number;
  counts: Record<Tab, number>;
  /** The book being read most recently, if any. */
  next: ShelfBook | null;
  onTab: (t: Tab) => void;
  onOpen: (b: ShelfBook) => void;
}) {
  const q = query.trim();
  // M5 · "Estado vazio": nothing on the shelf at all yet.
  if (!q && !list && total === 0) {
    return (
      <div className="flex flex-col items-center px-6 pb-6 pt-6 text-center">
        <Lumi pose="reading" size={200} bob />
        <p className="mt-2 font-display text-[30px] leading-[1.02] tracking-[-0.03em]">
          Sua estante está esperando
        </p>
        <p className="mt-2.5 max-w-[300px] text-[15.5px] leading-relaxed text-muted-foreground">
          Salve um livro ou importe seus EPUBs e PDFs. A Lumi guarda tudo aqui.
        </p>
        <div className="mt-6 w-full max-w-sm space-y-2.5">
          <Link
            to="/descobrir"
            search={{}}
            className="press flex h-[54px] items-center justify-center gap-2 rounded-full bg-foreground text-[16px] font-semibold text-background"
          >
            <Compass className="h-5 w-5" /> Explorar livros grátis
          </Link>
          <Link
            to="/adicionar"
            search={{}}
            className="press flex h-[54px] items-center justify-center gap-2 rounded-full bg-card text-[16px] font-semibold shadow-[inset_0_0_0_1.5px_var(--border)]"
          >
            <FileUp className="h-5 w-5" /> Importar arquivo
          </Link>
        </div>
      </div>
    );
  }

  const primary =
    "press inline-flex h-11 items-center gap-2 rounded-full bg-foreground px-5 text-[14px] font-semibold text-background";
  const secondary =
    "press inline-flex h-11 items-center gap-2 rounded-full bg-surface-2 px-5 text-[14px] font-semibold";
  const explore = (label = "Explorar grátis", search: { q?: string } = {}) => (
    <Link to="/descobrir" search={search} className={primary}>
      <Compass className="h-[18px] w-[18px]" /> {label}
    </Link>
  );

  // Each filter says what it's for and offers the next useful step.
  let copy: {
    pose: React.ComponentProps<typeof Lumi>["pose"];
    title: string;
    body: string;
    action: React.ReactNode;
  };
  if (q) {
    copy = {
      pose: "thinking",
      title: "Nada com esse nome aqui",
      body: `Nenhum livro seu tem “${q}” no título ou no autor. Procure no catálogo grátis.`,
      action: explore(`Procurar “${q.length > 18 ? `${q.slice(0, 18)}…` : q}”`, { q }),
    };
  } else if (list === "favoritos") {
    copy = {
      pose: "hello",
      title: "Nenhum favorito ainda",
      body: "Toque e segure um livro, depois no coração da ficha. Ele aparece aqui.",
      action: (
        <button type="button" onClick={() => onTab("lendo")} className={primary}>
          <BookOpen className="h-[18px] w-[18px]" /> Ver meus livros
        </button>
      ),
    };
  } else if (list === "relendo") {
    copy = {
      pose: "reading",
      title: "Nenhuma releitura",
      body: "Quando voltar a um livro que já leu, marque Relendo na ficha dele.",
      action: counts.lidos ? (
        <button type="button" onClick={() => onTab("lidos")} className={primary}>
          <Check className="h-[18px] w-[18px]" /> Ver os lidos ({counts.lidos})
        </button>
      ) : (
        explore()
      ),
    };
  } else if (list === "offline") {
    copy = {
      pose: "idle",
      title: "Nada baixado neste aparelho",
      body: "Livros baixados abrem mesmo sem internet. Os clássicos grátis baixam com um toque.",
      action: explore("Baixar um clássico"),
    };
  } else if (list === "arquivos") {
    copy = {
      pose: "idle",
      title: "Nenhum arquivo seu ainda",
      body: "Importe EPUB, PDF, MOBI e outros. Eles ficam na sua conta e abrem em qualquer aparelho.",
      action: (
        <Link to="/adicionar" search={{}} className={primary}>
          <FileUp className="h-[18px] w-[18px]" /> Importar arquivo
        </Link>
      ),
    };
  } else if (list === "abandonados") {
    copy = {
      pose: "hello",
      title: "Nada deixado de lado",
      body: "Se um livro não estiver funcionando para você, marque Deixado de lado na ficha. Sem culpa.",
      action: (
        <button type="button" onClick={() => onTab("listas")} className={secondary}>
          <ChevronLeft className="h-[18px] w-[18px]" /> Voltar às listas
        </button>
      ),
    };
  } else if (tab === "lendo") {
    copy = {
      pose: "reading",
      title: "Nenhum livro aberto",
      body: counts["quero-ler"]
        ? "Sua fila tem livros esperando. Escolha um e comece hoje."
        : "Escolha um clássico grátis e comece hoje.",
      action: counts["quero-ler"] ? (
        <button type="button" onClick={() => onTab("quero-ler")} className={primary}>
          <BookOpen className="h-[18px] w-[18px]" /> Ver Quero ler ({counts["quero-ler"]})
        </button>
      ) : (
        explore()
      ),
    };
  } else if (tab === "quero-ler") {
    copy = {
      pose: "hello",
      title: "Sua fila está vazia",
      body: "Toque no marcador de um livro em Explorar para guardar e ler depois.",
      action: explore("Explorar clássicos"),
    };
  } else {
    copy = {
      pose: "celebrating",
      title: "Nada em Lidos ainda",
      body: next
        ? `Termine “${next.title}” ou marque como Lido na ficha de um livro.`
        : "Termine um livro e ele ganha um lugar nesta estante.",
      action: next ? (
        <button type="button" onClick={() => onOpen(next)} className={primary}>
          <BookOpen className="h-[18px] w-[18px]" /> Continuar lendo
        </button>
      ) : (
        explore()
      ),
    };
  }
  return (
    <div className="flex flex-col items-center px-8 pb-6 pt-8 text-center">
      <Lumi pose={copy.pose} size={128} bob />
      <p className="mt-3 font-display text-[22px] leading-tight">{copy.title}</p>
      <p className="mt-1.5 max-w-[280px] text-[14px] leading-relaxed text-muted-foreground">
        {copy.body}
      </p>
      <div className="mt-5 flex max-w-full flex-wrap justify-center gap-2">{copy.action}</div>
    </div>
  );
}

function GridSkeleton() {
  return (
    <div className="mt-4 grid grid-cols-3 gap-x-4 gap-y-7 px-[22px] sm:grid-cols-4 lg:grid-cols-6 lg:px-4">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i}>
          <div className="aspect-[2/3] animate-pulse rounded-[4px_8px_8px_4px] bg-surface-2" />
          <div className="mt-3 h-[5px] w-3/4 animate-pulse rounded-full bg-surface-2" />
        </div>
      ))}
    </div>
  );
}

/* ------------------------------- book sheet ----------------------------- */

function BookSheet({
  book,
  uid,
  onOpen,
  onClose,
  onStatus,
  onFavorite,
  onRating,
  onRemove,
  onDeleteFile,
}: {
  /** Live (already patched) book: every change shows here at once. */
  book: ShelfBook;
  uid: string | null;
  onOpen: () => void;
  onClose: () => void;
  onStatus: (s: LibraryStatus) => void;
  onFavorite: (v: boolean) => void;
  onRating: (v: number) => void;
  /** Catalogue book: leaves with "Desfazer". */
  onRemove: () => void;
  /** Personal file: erased after holding the button. */
  onDeleteFile: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const member = !!uid && !!book.entry;
  const fav = !!book.favorite;
  const stars = book.rating ?? 0;
  const personal = isPersonalFile(book.readerId);

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center lg:items-center">
      <motion.button
        type="button"
        aria-label="Fechar"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
      />
      <motion.div
        role="dialog"
        aria-label={book.title}
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", stiffness: 380, damping: 38 }}
        drag="y"
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.6 }}
        onDragEnd={(_, i) => (i.offset.y > 90 || i.velocity.y > 600) && onClose()}
        className="relative max-h-[calc(100dvh-env(safe-area-inset-top)-12px)] w-full max-w-lg overflow-y-auto rounded-t-[30px] bg-card px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-3 shadow-2xl lg:rounded-[30px]"
      >
        <div className="mx-auto h-[5px] w-10 rounded-full bg-border lg:hidden" />
        <div className="mt-4 flex items-center gap-3.5">
          <div className="w-[62px] shrink-0">
            <BookArt title={book.title} author={book.author} cover={book.cover} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="line-clamp-2 font-display text-[21px] leading-tight">{book.title}</p>
            <p className="mt-1 truncate text-[13px] text-muted-foreground">{book.author}</p>
            {book.progress > 0 && book.status !== "concluido" && (
              <p className="num mt-1 text-[12.5px] font-semibold text-gold">
                {Math.round(book.progress * 100)}% lido
              </p>
            )}
          </div>
          {member && (
            <button
              type="button"
              aria-pressed={fav}
              aria-label={fav ? "Tirar dos favoritos" : "Favoritar"}
              onClick={() => {
                if (!fav) navigator.vibrate?.(8);
                onFavorite(!fav);
              }}
              className={`press grid h-11 w-11 shrink-0 place-items-center rounded-full transition-colors duration-300 ${fav ? "bg-rose text-[#c0264f]" : "bg-surface-2 text-foreground"}`}
            >
              <LiquidHeart full={fav} className="h-5 w-5" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onOpen}
          className="press mt-5 flex h-[52px] w-full items-center justify-center gap-2 rounded-full bg-foreground text-[15px] font-semibold text-background"
        >
          <BookOpen className="h-[18px] w-[18px]" />
          {book.readerId ? (book.progress > 0 ? "Continuar lendo" : "Ler agora") : "Ver detalhes"}
        </button>

        {member && (
          <>
            <p className="eyebrow mt-5">Estante</p>
            <StatusPicker value={book.status} onChange={onStatus} className="mt-2" />
            <p className="eyebrow mt-5">Sua nota</p>
            <div className="mt-1.5 flex gap-1">
              {Array.from({ length: 5 }, (_, i) => (
                <button
                  key={i}
                  type="button"
                  aria-label={`${i + 1} estrela${i ? "s" : ""}`}
                  aria-pressed={i < stars}
                  onClick={() => onRating(stars === i + 1 ? 0 : i + 1)}
                  className="press grid h-11 w-11 place-items-center text-gold"
                >
                  <Star
                    className={`h-7 w-7 transition-colors ${i < stars ? "fill-current" : "text-border"}`}
                    strokeWidth={1.8}
                  />
                </button>
              ))}
            </div>
          </>
        )}

        <div className="mt-4 border-t border-border pt-4">
          {personal ? (
            <HoldButton
              onConfirm={onDeleteFile}
              hint={
                member
                  ? "Segure até a barra encher. O arquivo é apagado da sua conta e deste aparelho e não dá para desfazer."
                  : "Segure até a barra encher. O arquivo é apagado deste aparelho e não dá para desfazer."
              }
            >
              <Trash2 className="h-[18px] w-[18px]" /> Segure para apagar o arquivo
            </HoldButton>
          ) : (
            <button
              type="button"
              onClick={onRemove}
              className="press flex h-11 items-center gap-2 text-[14px] font-semibold text-destructive"
            >
              <Trash2 className="h-[17px] w-[17px]" />
              {member ? "Remover da biblioteca" : "Remover deste aparelho"}
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
}
