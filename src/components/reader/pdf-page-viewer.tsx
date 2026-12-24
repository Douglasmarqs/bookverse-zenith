import { Link, useRouter } from "@tanstack/react-router";
import { AnimatePresence } from "motion/react";
import {
  ArrowLeft,
  Bookmark,
  BookA,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileImage,
  Headphones,
  Highlighter,
  Languages,
  List,
  Loader2,
  MessagesSquare,
  NotebookPen,
  Settings2,
  Share2,
  Trash2,
  Type,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { useEdgeSwipeGuard } from "@/hooks/use-edge-swipe-guard";
import { useLockDocumentScroll } from "@/hooks/use-lock-document-scroll";
import { LumiFace } from "@/components/brand/lumi";
import type { PdfBook } from "@/lib/pdf-store";
import { markAsReading } from "@/lib/library";
import {
  addBookmark,
  addHighlight,
  addPdfRegionHighlight,
  removeBookmark,
  removeHighlight,
  removePdfRegionHighlight,
  restoreHighlight,
  restorePdfRegion,
  subscribeAnnotations,
  updateHighlightColor,
  updateHighlightNote,
  updatePdfRegion,
  type BookAnnotations,
  type Highlight,
  type HighlightColor,
  type PdfRegionHighlight,
} from "@/lib/annotations";
import { communityBook } from "@/lib/community";
import { openLumiPanel, type LumiContext } from "@/lib/lumi-panel-store";
import { setPdfMode } from "@/lib/pdf-mode";
import { PdfDisplaySettingsPanel } from "@/components/reader/pdf-display-settings";
import { PdfPullSheet } from "@/components/reader/pdf-pull-sheet";
import {
  PdfContentsSheet,
  type PdfContentsTab,
  type PdfMarkItem,
  type PdfOutlineItem,
  type PdfSearchResult,
} from "@/components/reader/pdf-contents-sheet";
import { PassageActionBar, type PassageAction } from "@/components/reader/passage-action-bar";
import { passageBarAtTop } from "@/components/reader/passage-bar-position";
import { TouchSelection } from "@/components/reader/touch-selection";
import { HighlightNoteEditor } from "@/components/reader/highlight-note-editor";
import { highlightBackground, type HighlightTheme } from "@/components/reader/highlight-palette";
import { ListenMode } from "@/components/reader/listen-mode";
import {
  pageOffsetsToRects,
  rangeToPageOffsets,
  renderPdfTextLayer,
  type PdfTextPage,
} from "@/components/reader/pdf-text-layer";
import { languageOfBook, rememberBookLanguage } from "@/lib/book-language";
import { PAGE_ZONE } from "@/components/reader/page-turn";
import {
  loadPdfDisplaySettings,
  pdfPageFilter,
  savePdfDisplaySettings,
  type PdfDisplaySettings,
} from "@/lib/pdf-display-settings";
import {
  chapterIndexForPage,
  pageFromProgress,
  pageSelectionToParagraphs,
  paragraphRangeToPage,
  pdfPageOfChapter,
  searchChapters,
} from "@/lib/pdf-text-map";
import {
  loadProgressRemote,
  loadSettings,
  saveProgress,
  saveSettings,
  saveSettingsRemote,
  type ReadingProgress,
} from "@/lib/reader-store";

const PDF_PAGE_TURN_DURATION_MS = 680;
const EMPTY_ANNOTATIONS: BookAnnotations = { highlights: [], bookmarks: [], pdfRegions: [] };
const ACCENT = "#FF4D1A";

type PdfPageTurn = {
  direction: "next" | "previous";
  width: number;
  height: number;
};

type RegionDraft = { startX: number; startY: number; x: number; y: number };
type Box = { x: number; y: number; w: number; h: number };

/** A mark drawn on the current page (a text highlight or a page area). */
type PageMark =
  | {
      kind: "text";
      id: string;
      color: HighlightColor;
      note?: string;
      rects: Box[];
      item: Highlight;
    }
  | {
      kind: "area";
      id: string;
      color: HighlightColor;
      note?: string;
      rects: Box[];
      item: PdfRegionHighlight;
    };

type Selected = {
  start: number;
  end: number;
  text: string;
  rect: { top: number; bottom: number; left: number; right: number };
};

type Active = { kind: "text"; item: Highlight } | { kind: "area"; item: PdfRegionHighlight };

type Flash = { page: number; paragraphIndex: number; startOffset: number; endOffset: number };

type PdfPage = {
  getViewport: (options: { scale: number }) => { width: number; height: number; scale: number };
  render: (options: {
    canvasContext: CanvasRenderingContext2D;
    canvas: HTMLCanvasElement;
    viewport: { width: number; height: number };
    transform?: number[];
  }) => { promise: Promise<void>; cancel: () => void };
  getTextContent: () => Promise<unknown>;
};

type OutlineNode = { title: string; dest: unknown; items?: OutlineNode[] };

type PdfDocument = {
  numPages: number;
  getPage: (pageNumber: number) => Promise<PdfPage>;
  getOutline: () => Promise<OutlineNode[] | null>;
  getDestination: (id: string) => Promise<unknown[] | null>;
  getPageIndex: (ref: unknown) => Promise<number>;
};

/** The PDF on its original pages: the page as printed, with the same
 * reading tools as an EPUB — select text to highlight it (five colours),
 * add notes, ask Lumi, copy or quote it; bookmarks; table of contents,
 * highlights and search; reading aloud; paper tints. Highlights are saved
 * in the same place as in Modo leitura, so they show up in both. Scanned
 * PDFs (pictures, no text) keep the area marker. */
export function PdfPageViewer({ uid, book }: { uid: string; book: PdfBook }) {
  const router = useRouter();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pageTurnCanvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLElement>(null);
  const pageBoxRef = useRef<HTMLDivElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const pdfRef = useRef<PdfDocument | null>(null);
  const pdfjsRef = useRef<{ TextLayer: unknown } | null>(null);
  const destroyPdfRef = useRef<(() => Promise<void>) | null>(null);
  const renderCancelRef = useRef<(() => void) | null>(null);
  const touchStartRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const lastTouchAtRef = useRef(0);
  const pageTurnTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isPageTurningRef = useRef(false);
  const selectBusyRef = useRef(false);
  const selectGuardRef = useRef(0);
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(Math.max(1, book.pageCount));
  const [pdfReady, setPdfReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [pageTurn, setPageTurn] = useState<PdfPageTurn | null>(null);
  const [pageTurnEnabled, setPageTurnEnabled] = useState(() => loadSettings().pageTurn !== false);
  const [url, setUrl] = useState<string | null>(null);
  const [annotations, setAnnotations] = useState<BookAnnotations>(EMPTY_ANNOTATIONS);
  const [marking, setMarking] = useState(false);
  const [regionDraft, setRegionDraft] = useState<RegionDraft | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [displaySettings, setDisplaySettings] = useState<PdfDisplaySettings>(() =>
    loadPdfDisplaySettings(),
  );
  const [textPage, setTextPage] = useState<PdfTextPage | null>(null);
  const [marks, setMarks] = useState<PageMark[]>([]);
  const [flashRects, setFlashRects] = useState<Box[]>([]);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [selected, setSelected] = useState<Selected | null>(null);
  const [selAdjusting, setSelAdjusting] = useState(false);
  const [active, setActive] = useState<Active | null>(null);
  const [editingNote, setEditingNote] = useState<Active | null>(null);
  const [contentsOpen, setContentsOpen] = useState(false);
  const [contentsTab, setContentsTab] = useState<PdfContentsTab>("toc");
  const [outline, setOutline] = useState<PdfOutlineItem[] | null>(null);
  const [listenOpen, setListenOpen] = useState(false);
  const [coarse, setCoarse] = useState(false);

  const chapters = book.readerBook?.chapters ?? null;
  const chapterIds = useMemo(() => chapters?.map((c) => c.id) ?? null, [chapters]);
  const pageChapterIndex = useMemo(
    () => (chapters ? chapters.findIndex((c) => c.id === `pagina-${page}`) : -1),
    [chapters, page],
  );
  const pageParagraphs = pageChapterIndex >= 0 ? chapters![pageChapterIndex]!.paragraphs : null;
  const pageHasText = (textPage?.spans.length ?? 0) > 0;
  const highlightTheme: HighlightTheme =
    displaySettings.paper === "noite"
      ? "dark"
      : displaySettings.paper === "sepia"
        ? "sepia"
        : "light";
  const pageFilter = pdfPageFilter(displaySettings);
  // Warm paper: a tint multiplied over the page (white turns cream, ink stays dark).
  const paperTint = displaySettings.paper === "sepia" ? "#f3e4c4" : null;

  useEffect(() => {
    const mq = window.matchMedia("(pointer: coarse)");
    const update = () => setCoarse(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // No iOS "back" swipe sliding the previous screen over the page.
  useEdgeSwipeGuard();
  useLockDocumentScroll();

  /* ── Lumi ─────────────────────────────────────────────────────────── */

  const pageImageForLumi = useCallback(() => {
    const source = canvasRef.current;
    if (!source || !source.width || !source.height) return null;
    const maxLongSide = 1400;
    const scale = Math.min(1, maxLongSide / Math.max(source.width, source.height));
    const output = document.createElement("canvas");
    output.width = Math.max(1, Math.round(source.width * scale));
    output.height = Math.max(1, Math.round(source.height * scale));
    const context = output.getContext("2d", { alpha: false });
    if (!context) return null;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, output.width, output.height);
    context.drawImage(source, 0, 0, output.width, output.height);
    return output.toDataURL("image/jpeg", 0.78);
  }, []);

  const openPageWithLumi = useCallback(
    (topic: "question" | "translation" | "summary", initialPrompt?: string) => {
      const pageImageDataUrl = pageImageForLumi();
      if (!pageImageDataUrl) {
        toast.error("A página ainda está sendo preparada. Tente novamente em instantes.");
        return;
      }
      openLumiPanel({
        bookTitle: book.title,
        bookAuthor: book.author,
        chapterTitle: `Página ${page}`,
        positionLabel: `Página ${page} de ${pageCount}`,
        pageImageDataUrl,
        topic,
        initialPrompt,
      });
    },
    [book.author, book.title, page, pageCount, pageImageForLumi],
  );

  function askLumiAboutText(
    text: string,
    action: string,
    topic: NonNullable<LumiContext["topic"]>,
  ) {
    openLumiPanel({
      bookTitle: book.title,
      bookAuthor: book.author,
      chapterTitle: `Página ${page}`,
      chapterExcerpt: (pageParagraphs?.join(" ") ?? textPage?.text ?? "").slice(0, 1500),
      selectedText: text,
      topic,
      positionLabel: `Página ${page} de ${pageCount}`,
      initialPrompt: `${action} o trecho selecionado, considerando o contexto da leitura.`,
    });
    clearSelection();
  }

  /* ── Selection and marks ──────────────────────────────────────────── */

  const clearSelection = useCallback(() => {
    window.getSelection()?.removeAllRanges();
    setSelected(null);
  }, []);

  const captureRange = useCallback(
    (range: Range, box?: Selected["rect"]) => {
      const layer = textLayerRef.current;
      if (!textPage || !layer || !layer.contains(range.commonAncestorContainer)) return;
      const offsets = rangeToPageOffsets(textPage, range);
      if (!offsets) return;
      const text = textPage.text
        .slice(offsets[0], offsets[1])
        .replace(/-\n/g, "")
        .replace(/\s+/g, " ")
        .trim();
      if (!text) return;
      const r = box ?? range.getBoundingClientRect();
      setActive(null);
      setSelected({
        start: offsets[0],
        end: offsets[1],
        text,
        rect: { top: r.top, bottom: r.bottom, left: r.left, right: r.right },
      });
    },
    [textPage],
  );

  // Desktop: the browser's own selection, read when the mouse lets go.
  useEffect(() => {
    const layer = textLayerRef.current;
    if (!layer || coarse) return;
    const onUp = () =>
      setTimeout(() => {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed || !sel.rangeCount) return;
        captureRange(sel.getRangeAt(0));
      }, 0);
    layer.addEventListener("mouseup", onUp);
    return () => layer.removeEventListener("mouseup", onUp);
  }, [captureRange, coarse]);

  // Where the saved marks sit on this page (recomputed after each render).
  useEffect(() => {
    const box = pageBoxRef.current;
    if (!box || loading) {
      setMarks([]);
      return;
    }
    const raf = requestAnimationFrame(() => {
      const bounds = box.getBoundingClientRect();
      const next: PageMark[] = [];
      const chapterId = `pagina-${page}`;
      if (textPage && pageParagraphs) {
        for (const h of annotations.highlights) {
          if (h.chapterId !== chapterId) continue;
          const para = pageParagraphs[h.paragraphIndex];
          if (para === undefined) continue;
          const at = paragraphRangeToPage(pageParagraphs, textPage.text, {
            paragraphIndex: h.paragraphIndex,
            startOffset: h.startOffset ?? 0,
            endOffset: h.endOffset ?? para.length,
          });
          if (!at) continue;
          const rects = pageOffsetsToRects(textPage, at[0], at[1], bounds);
          if (rects.length)
            next.push({ kind: "text", id: h.id, color: h.color, note: h.note, rects, item: h });
        }
      }
      for (const r of annotations.pdfRegions) {
        if (r.page !== page) continue;
        next.push({
          kind: "area",
          id: r.id,
          color: r.color ?? "gold",
          note: r.note,
          rects: [{ x: r.x, y: r.y, w: r.width, h: r.height }],
          item: r,
        });
      }
      setMarks(next);

      if (flash && flash.page === page && textPage && pageParagraphs) {
        const at = paragraphRangeToPage(pageParagraphs, textPage.text, flash);
        setFlashRects(at ? pageOffsetsToRects(textPage, at[0], at[1], bounds) : []);
      } else setFlashRects([]);
    });
    return () => cancelAnimationFrame(raf);
  }, [annotations, flash, loading, page, pageParagraphs, textPage]);

  // A search hit glows for a moment, then the page is just the page.
  useEffect(() => {
    if (!flashRects.length) return;
    const t = setTimeout(() => setFlash(null), 3400);
    return () => clearTimeout(t);
  }, [flashRects]);

  // Turning the page drops whatever was selected on the previous one.
  useEffect(() => {
    clearSelection();
    setActive(null);
  }, [page, clearSelection]);

  function markAt(clientX: number, clientY: number): PageMark | null {
    const box = pageBoxRef.current?.getBoundingClientRect();
    if (!box || !box.width) return null;
    const x = (clientX - box.left) / box.width;
    const y = (clientY - box.top) / box.height;
    for (let i = marks.length - 1; i >= 0; i--) {
      const m = marks[i]!;
      if (m.rects.some((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h)) return m;
    }
    return null;
  }

  function openMark(m: PageMark) {
    clearSelection();
    setActive(m.kind === "text" ? { kind: "text", item: m.item } : { kind: "area", item: m.item });
  }

  async function highlightSelection(color: HighlightColor, openNote = false) {
    const sel = selected;
    if (!sel || !textPage) return;
    clearSelection();
    try {
      const ranges = pageParagraphs
        ? pageSelectionToParagraphs(pageParagraphs, textPage.text, sel.start, sel.end)
        : [];
      if (ranges.length && pageParagraphs) {
        let first: Highlight | null = null;
        for (const r of ranges) {
          const para = pageParagraphs[r.paragraphIndex]!;
          // The same passage marked again just takes the new colour.
          const same = annotations.highlights.find(
            (h) =>
              h.chapterId === `pagina-${page}` &&
              h.paragraphIndex === r.paragraphIndex &&
              (h.startOffset ?? 0) === r.startOffset &&
              (h.endOffset ?? para.length) === r.endOffset,
          );
          if (same) {
            if (same.color !== color) await updateHighlightColor(uid, book.id, same.id, color);
            first ??= same;
            continue;
          }
          const h = await addHighlight(uid, book.id, {
            chapterId: `pagina-${page}`,
            chapterIndex: pageChapterIndex,
            paragraphIndex: r.paragraphIndex,
            startOffset: r.startOffset,
            endOffset: r.endOffset,
            color,
            excerpt: para.slice(r.startOffset, Math.min(r.endOffset, r.startOffset + 140)),
          });
          first ??= h;
        }
        if (openNote && first) setEditingNote({ kind: "text", item: first });
        return;
      }
      // Text the reading mode doesn't have: mark the area it covers instead.
      const box = pageBoxRef.current?.getBoundingClientRect();
      if (!box) return;
      const rects = pageOffsetsToRects(textPage, sel.start, sel.end, box);
      if (!rects.length) return;
      const x = Math.min(...rects.map((r) => r.x));
      const y = Math.min(...rects.map((r) => r.y));
      const region = await addPdfRegionHighlight(uid, book.id, {
        page,
        x,
        y,
        width: Math.max(...rects.map((r) => r.x + r.w)) - x,
        height: Math.max(...rects.map((r) => r.y + r.h)) - y,
        color,
      });
      if (openNote) setEditingNote({ kind: "area", item: region });
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Não foi possível salvar o destaque.");
    }
  }

  async function removeActive(target: Active) {
    setActive(null);
    try {
      if (target.kind === "text") {
        await removeHighlight(uid, book.id, target.item.id);
        toast.success("Destaque removido.", {
          action: {
            label: "Desfazer",
            onClick: () => void restoreHighlight(uid, book.id, target.item),
          },
        });
      } else {
        await removePdfRegionHighlight(uid, book.id, target.item.id);
        toast.success("Marcação removida.", {
          action: {
            label: "Desfazer",
            onClick: () => void restorePdfRegion(uid, book.id, target.item),
          },
        });
      }
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Não foi possível remover agora.");
    }
  }

  async function recolorActive(target: Active, color: HighlightColor) {
    // The same colour again takes the highlight off, as in the EPUB reader.
    if ((target.item.color ?? "gold") === color) return removeActive(target);
    setActive(null);
    try {
      if (target.kind === "text") await updateHighlightColor(uid, book.id, target.item.id, color);
      else await updatePdfRegion(uid, book.id, target.item.id, { color });
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Não foi possível mudar a cor agora.");
    }
  }

  function quote(text: string) {
    const q = `“${text.trim()}” (${book.author}, ${book.title})`;
    if (navigator.share) void navigator.share({ text: q }).catch(() => {});
    else void navigator.clipboard?.writeText(q).then(() => toast.success("Citação copiada"));
  }

  function openConversation(passage: string) {
    const b = communityBook({ title: book.title, author: book.author, cover: book.cover });
    clearSelection();
    setActive(null);
    void router.navigate({
      to: "/comunidade/$key",
      params: { key: b.key },
      search: {
        title: b.title,
        ...(b.author ? { author: b.author } : {}),
        ...(b.cover ? { cover: b.cover } : {}),
        escrever: "trecho" as const,
        texto: passage.slice(0, 1500),
        cap: `Pág. ${page}`,
      },
    });
  }

  /* ── Area marker (scanned pages) ─────────────────────────────────── */

  const normalizedPoint = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)),
      y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)),
    };
  }, []);

  async function saveRegion(draft: RegionDraft) {
    const x = Math.min(draft.startX, draft.x);
    const y = Math.min(draft.startY, draft.y);
    const width = Math.abs(draft.x - draft.startX);
    const height = Math.abs(draft.y - draft.startY);
    // Taps and quick swipes aren't marks.
    if (width < 0.05 || height < 0.015) return;
    // One mark per tap on the marker: a page swipe afterwards must never
    // paint over the page by accident.
    setMarking(false);
    try {
      const region = await addPdfRegionHighlight(uid, book.id, {
        page,
        x,
        y,
        width,
        height,
        color: "gold",
      });
      toast.success("Trecho marcado.", {
        action: {
          label: "Desfazer",
          onClick: () => void removePdfRegionHighlight(uid, book.id, region.id),
        },
      });
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Não foi possível salvar a marcação.");
    }
  }

  /* ── Pages ───────────────────────────────────────────────────────── */

  const goTo = useCallback(
    (next: number) => {
      const target = Math.max(1, Math.min(pageCount, next));
      if (target === page || isPageTurningRef.current) return;

      const canvas = canvasRef.current;
      const turnCanvas = pageTurnCanvasRef.current;
      const turnsOneLeaf = pageTurnEnabled && Math.abs(target - page) === 1 && canvas?.width;
      if (!turnsOneLeaf || !canvas || !turnCanvas) {
        setPage(target);
        return;
      }

      const bounds = canvas.getBoundingClientRect();
      try {
        // Copy pixels directly into a second canvas. This avoids the costly
        // PNG/JPEG encoding pause caused by canvas.toDataURL() on phones.
        turnCanvas.width = canvas.width;
        turnCanvas.height = canvas.height;
        turnCanvas.getContext("2d", { alpha: false })?.drawImage(canvas, 0, 0);
        isPageTurningRef.current = true;
        setPageTurn({
          direction: target > page ? "next" : "previous",
          width: bounds.width,
          height: bounds.height,
        });
        requestAnimationFrame(() => setPage(target));
        if (pageTurnTimerRef.current) clearTimeout(pageTurnTimerRef.current);
        pageTurnTimerRef.current = setTimeout(() => {
          isPageTurningRef.current = false;
          setPageTurn(null);
        }, PDF_PAGE_TURN_DURATION_MS);
      } catch {
        isPageTurningRef.current = false;
        setPage(target);
      }
    },
    [page, pageCount, pageTurnEnabled],
  );

  const togglePageTurn = useCallback(() => {
    const enabled = !pageTurnEnabled;
    const updated = { ...loadSettings(), pageTurn: enabled, updatedAt: Date.now() };
    saveSettings(updated);
    void saveSettingsRemote(uid, updated);
    setPageTurnEnabled(enabled);
  }, [pageTurnEnabled, uid]);

  const updateDisplaySettings = useCallback((patch: Partial<PdfDisplaySettings>) => {
    setDisplaySettings((current) => {
      const next = { ...current, ...patch };
      savePdfDisplaySettings(next);
      return next;
    });
  }, []);

  useEffect(() => {
    const objectUrl = URL.createObjectURL(book.source);
    setUrl(objectUrl);
    const language = book.readerBook ? languageOfBook(book.readerBook) : null;
    if (language) rememberBookLanguage(book.id, language);
    void markAsReading(
      uid,
      { title: book.title, author: book.author, cover: book.cover ?? null },
      book.id,
      { language },
    );
    const ids = book.readerBook?.chapters.map((c) => c.id) ?? null;
    void loadProgressRemote(book.id).then((progress) => {
      const at = pageFromProgress(ids, progress);
      if (at) setPage(Math.max(1, at));
    });
    return () => URL.revokeObjectURL(objectUrl);
  }, [book, uid]);

  useEffect(() => subscribeAnnotations(uid, book.id, setAnnotations), [book.id, uid]);

  useEffect(
    () => () => {
      if (pageTurnTimerRef.current) clearTimeout(pageTurnTimerRef.current);
      isPageTurningRef.current = false;
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;
    async function open() {
      try {
        const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
        if (!pdfjs.GlobalWorkerOptions.workerSrc) {
          pdfjs.GlobalWorkerOptions.workerSrc = new URL(
            "pdfjs-dist/legacy/build/pdf.worker.min.mjs",
            import.meta.url,
          ).toString();
        }
        pdfjsRef.current = pdfjs as unknown as { TextLayer: unknown };
        const task = pdfjs.getDocument({
          data: new Uint8Array(await book.source.arrayBuffer()),
        });
        destroyPdfRef.current = () => task.destroy();
        const pdf = (await task.promise) as unknown as PdfDocument;
        if (cancelled) {
          await task.destroy();
          return;
        }
        pdfRef.current = pdf;
        setPageCount(pdf.numPages);
        setPage((current) => Math.min(current, pdf.numPages));
        setPdfReady(true);
        void readOutline(pdf).then((items) => {
          if (!cancelled) setOutline(items);
        });
      } catch (cause) {
        console.error("[pdf-reader] failed to open", cause);
        if (!cancelled) setError("Não foi possível preparar as páginas deste PDF.");
      }
    }
    void open();
    return () => {
      cancelled = true;
      renderCancelRef.current?.();
      pdfRef.current = null;
      const destroy = destroyPdfRef.current;
      destroyPdfRef.current = null;
      if (destroy) void destroy();
    };
  }, [book.source]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const update = () => setSize({ width: stage.clientWidth, height: stage.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const pdf = pdfRef.current;
    const canvas = canvasRef.current;
    if (!pdf || !canvas || size.width < 80 || size.height < 80) return;
    let cancelled = false;
    async function renderPage() {
      setLoading(true);
      setTextPage(null);
      renderCancelRef.current?.();
      const pdfPage = await pdf!.getPage(page);
      const initial = pdfPage.getViewport({ scale: 1 });
      const availableWidth = Math.max(80, size.width - displaySettings.pagePadding * 2);
      const availableHeight = Math.max(80, size.height - displaySettings.pagePadding * 2);
      const fitScale = Math.min(availableWidth / initial.width, availableHeight / initial.height);
      const cssScale = fitScale * displaySettings.zoom;
      const viewport = pdfPage.getViewport({ scale: cssScale });
      const outputScale = Math.min(window.devicePixelRatio || 1, 2);
      const context = canvas!.getContext("2d", { alpha: false });
      if (!context || cancelled) return;
      canvas!.width = Math.floor(viewport.width * outputScale);
      canvas!.height = Math.floor(viewport.height * outputScale);
      canvas!.style.width = `${Math.floor(viewport.width)}px`;
      canvas!.style.height = `${Math.floor(viewport.height)}px`;
      const task = pdfPage.render({
        canvasContext: context,
        canvas: canvas!,
        viewport,
        transform: outputScale === 1 ? undefined : [outputScale, 0, 0, outputScale, 0, 0],
      });
      renderCancelRef.current = () => task.cancel();
      try {
        await task.promise;
        if (cancelled) return;
        const layer = textLayerRef.current;
        const pdfjs = pdfjsRef.current;
        let text: PdfTextPage | null = null;
        if (layer && pdfjs) {
          text = await renderPdfTextLayer(pdfjs, pdfPage, viewport, layer, () => cancelled).catch(
            (cause) => {
              console.warn("[pdf-reader] text layer unavailable", cause);
              return null;
            },
          );
        }
        if (cancelled) return;
        setTextPage(text);
        setLoading(false);
      } catch (cause) {
        if ((cause as { name?: string })?.name !== "RenderingCancelledException") throw cause;
      }
    }
    void renderPage().catch((cause) => {
      console.error("[pdf-reader] page render failed", cause);
      if (!cancelled) setError("Não foi possível mostrar esta página.");
    });
    // One saved position for both views: reading mode reads the chapter,
    // this view also keeps the exact page (pages that are only a picture).
    const progress: ReadingProgress = chapterIds?.length
      ? {
          chapterIndex: chapterIndexForPage(chapterIds, page),
          chapterCount: chapterIds.length,
          pageIndex: 0,
          scrollRatio: 0,
          pdfPage: page,
          overallRatio: pageCount > 1 ? (page - 1) / (pageCount - 1) : 0,
          updatedAt: Date.now(),
        }
      : {
          chapterIndex: page - 1,
          chapterCount: pageCount,
          pageIndex: page - 1,
          pageCount,
          scrollRatio: 0,
          pdfPage: page,
          overallRatio: pageCount > 1 ? (page - 1) / (pageCount - 1) : 0,
          updatedAt: Date.now(),
        };
    saveProgress(book.id, progress);
    return () => {
      cancelled = true;
      renderCancelRef.current?.();
    };
  }, [
    book.id,
    chapterIds,
    displaySettings.pagePadding,
    displaySettings.zoom,
    page,
    pageCount,
    pdfReady,
    size,
  ]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const tag = (document.activeElement?.tagName ?? "").toLowerCase();
      if (tag === "input" || tag === "textarea") return;
      if (event.key === "Escape") {
        clearSelection();
        setActive(null);
      }
      if (event.key === "ArrowRight") goTo(page + 1);
      if (event.key === "ArrowLeft") goTo(page - 1);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [clearSelection, goTo, page]);

  /* ── Bookmarks, contents, search, listening ──────────────────────── */

  const pageOfBookmark = useCallback(
    (b: { chapterId: string; chapterIndex: number }) =>
      pdfPageOfChapter(b.chapterId) ??
      (chapters ? pdfPageOfChapter(chapters[b.chapterIndex]?.id ?? "") : null) ??
      b.chapterIndex + 1,
    [chapters],
  );
  const pageBookmarks = annotations.bookmarks.filter((b) => pageOfBookmark(b) === page);
  const bookmarked = pageBookmarks.length > 0;

  async function toggleBookmark() {
    try {
      if (bookmarked) {
        for (const b of pageBookmarks) await removeBookmark(uid, book.id, b.id);
        toast.success("Marcador removido.");
      } else {
        await addBookmark(uid, book.id, {
          chapterId: `pagina-${page}`,
          chapterIndex: chapterIds?.length ? chapterIndexForPage(chapterIds, page) : page - 1,
          scrollRatio: 0,
          label: `Página ${page}`,
        });
        toast.success(`Página ${page} marcada.`);
      }
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Não foi possível salvar o marcador.");
    }
  }

  const bookmarkItems = useMemo(() => {
    const seen = new Set<number>();
    const out: { id: string; page: number; label: string }[] = [];
    for (const b of annotations.bookmarks) {
      const p = pageOfBookmark(b);
      if (seen.has(p)) continue;
      seen.add(p);
      out.push({ id: b.id, page: p, label: `Página ${p}` });
    }
    return out;
  }, [annotations.bookmarks, pageOfBookmark]);

  const markItems = useMemo<PdfMarkItem[]>(() => {
    const items: PdfMarkItem[] = annotations.highlights.map((h) => ({
      id: h.id,
      page:
        pdfPageOfChapter(h.chapterId) ??
        (chapters ? pdfPageOfChapter(chapters[h.chapterIndex]?.id ?? "") : null) ??
        h.chapterIndex + 1,
      color: h.color,
      text: h.excerpt,
      note: h.note,
      area: false,
    }));
    for (const r of annotations.pdfRegions) {
      items.push({
        id: r.id,
        page: r.page,
        color: r.color ?? "gold",
        text: "",
        note: r.note,
        area: true,
      });
    }
    return items;
  }, [annotations, chapters]);

  const search = useCallback(
    (query: string): PdfSearchResult[] => {
      if (!chapters) return [];
      return searchChapters(chapters, query).map((hit, i) => {
        const p = pdfPageOfChapter(chapters[hit.chapterIndex]!.id) ?? hit.chapterIndex + 1;
        return {
          key: `${hit.chapterIndex}-${hit.paragraphIndex}-${hit.startOffset}-${i}`,
          page: p,
          before: hit.before,
          match: hit.match,
          after: hit.after,
          onOpen: () => {
            setContentsOpen(false);
            setFlash({
              page: p,
              paragraphIndex: hit.paragraphIndex,
              startOffset: hit.startOffset,
              endOffset: hit.endOffset,
            });
            setPage(p);
          },
        };
      });
    },
    [chapters],
  );

  // Reading aloud: this page's text (or the next page that has text).
  const listenChapter = useMemo(() => {
    if (!chapterIds?.length) return -1;
    const i = chapterIndexForPage(chapterIds, page);
    return (pdfPageOfChapter(chapterIds[i]!) ?? 0) < page && i < chapterIds.length - 1 ? i + 1 : i;
  }, [chapterIds, page]);
  const listenParagraphs = listenChapter >= 0 ? chapters![listenChapter]!.paragraphs : [];

  const noteTheme = useMemo(() => {
    if (typeof window === "undefined")
      return { fg: "#131313", muted: "#5c5b56", rule: "#e4e2dc", accent: ACCENT, bg: "#ffffff" };
    const css = getComputedStyle(document.documentElement);
    const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
    return {
      fg: v("--foreground", "#131313"),
      muted: v("--muted-foreground", "#5c5b56"),
      rule: v("--border", "#e4e2dc"),
      accent: ACCENT,
      bg: v("--card", "#ffffff"),
    };
    // Re-read when a note opens (the app theme may have changed).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingNote]);

  /* ── Action bar ───────────────────────────────────────────────────── */

  const barOpen = (!!selected || !!active) && !selAdjusting;
  const quoteText = selected?.text ?? (active?.kind === "text" ? active.item.excerpt : "");
  const barActions: PassageAction[] = selected
    ? [
        {
          icon: NotebookPen,
          label: "Nota",
          on: () => void highlightSelection("gold", true),
        },
        {
          icon: Copy,
          label: "Copiar",
          on: () => {
            void navigator.clipboard?.writeText(selected.text).then(() => toast.success("Copiado"));
            clearSelection();
          },
        },
        {
          icon: BookA,
          label: "Definir",
          on: () =>
            askLumiAboutText(
              selected.text,
              "Defina esta palavra ou expressão, em uma frase, no sentido usado no texto",
              "explanation",
            ),
        },
        {
          icon: Languages,
          label: "Traduzir",
          on: () =>
            askLumiAboutText(selected.text, "Traduza para português do Brasil", "translation"),
        },
        {
          icon: MessagesSquare,
          label: "Comentar",
          on: () => openConversation(selected.text),
        },
        {
          icon: Share2,
          label: "Citar",
          on: () => {
            quote(selected.text);
            clearSelection();
          },
        },
      ]
    : active
      ? [
          {
            icon: NotebookPen,
            label: "Nota",
            on: () => {
              setEditingNote(active);
              setActive(null);
            },
          },
          ...(active.kind === "text"
            ? [
                {
                  icon: Copy,
                  label: "Copiar",
                  on: () =>
                    void navigator.clipboard
                      ?.writeText(active.item.excerpt)
                      .then(() => toast.success("Copiado")),
                },
                {
                  icon: Share2,
                  label: "Citar",
                  on: () => quote(active.item.excerpt),
                },
              ]
            : []),
          {
            icon: Trash2,
            label: "Remover",
            on: () => void removeActive(active),
          },
          {
            icon: ({ className }: { className?: string }) => (
              <LumiFace size={22} className={`${className ?? ""} !h-[22px] !w-[22px]`} />
            ),
            label: "Lumi",
            on: () => {
              const target = active;
              setActive(null);
              if (target.kind === "text")
                askLumiAboutText(
                  target.item.excerpt,
                  "Explique em linguagem simples",
                  "explanation",
                );
              else openPageWithLumi("question", "Explique o trecho que marquei nesta página");
            },
          },
        ]
      : [];

  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  const activeRect = (() => {
    if (!active) return null;
    const m = marks.find((x) => x.id === active.item.id);
    const box = pageBoxRef.current?.getBoundingClientRect();
    if (!m || !box) return null;
    const top = Math.min(...m.rects.map((r) => r.y)) * box.height + box.top;
    const bottom = Math.max(...m.rects.map((r) => r.y + r.h)) * box.height + box.top;
    return { top, bottom };
  })();
  const atTop = passageBarAtTop(selected?.rect ?? activeRect, vh);

  const overlaysOpen = marking || settingsOpen || contentsOpen || listenOpen;

  return (
    <div className="fixed inset-0 z-30 flex min-h-0 flex-col overflow-hidden bg-background text-foreground">
      <header className="z-20 flex shrink-0 items-center justify-between gap-1.5 border-b border-border bg-background/95 px-2 pb-2 pt-[calc(env(safe-area-inset-top)+0.4rem)] shadow-sm backdrop-blur sm:px-5">
        <div className="flex min-w-0 items-center gap-1 sm:gap-2">
          <Link
            to="/biblioteca"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full transition hover:bg-surface-2"
            aria-label="Voltar à biblioteca"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <p className="truncate font-display text-sm font-medium">{book.title}</p>
            <p className="truncate text-[11px] text-muted-foreground">
              <span className="hidden sm:inline">Páginas originais · </span>
              Pág. {page} de {pageCount}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {pdfReady && !loading && !pageHasText && (
            <HeaderButton
              onClick={() => {
                setMarking((value) => !value);
                setRegionDraft(null);
              }}
              pressed={marking}
              label={marking ? "Sair do modo marcação" : "Marcar área da página"}
              highlight={marking}
            >
              <Highlighter className="h-4 w-4" />
            </HeaderButton>
          )}
          <HeaderButton
            onClick={() => void toggleBookmark()}
            pressed={bookmarked}
            label={bookmarked ? "Remover marcador desta página" : "Marcar esta página"}
          >
            <Bookmark className={`h-4 w-4 ${bookmarked ? "fill-gold text-gold" : ""}`} />
          </HeaderButton>
          <HeaderButton
            onClick={() => {
              setContentsTab(outline?.length ? "toc" : "highlights");
              setContentsOpen(true);
            }}
            label="Sumário, destaques, marcadores e busca"
          >
            <List className="h-4 w-4" />
          </HeaderButton>
          {listenChapter >= 0 && (
            <HeaderButton
              onClick={() => setListenOpen(true)}
              label="Ouvir a partir desta página"
              className="hidden min-[360px]:grid"
            >
              <Headphones className="h-4 w-4" />
            </HeaderButton>
          )}
          {book.readerBook && (
            <button
              type="button"
              onClick={() => setPdfMode("leitura")}
              aria-label="Abrir em modo leitura"
              title="Modo leitura: texto ajustável"
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-accent-soft px-2.5 text-xs font-semibold text-gold sm:px-3"
            >
              <Type className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Modo leitura</span>
            </button>
          )}
          <HeaderButton onClick={() => setSettingsOpen(true)} label="Ajustes do PDF">
            <Settings2 className="h-4 w-4" />
          </HeaderButton>
        </div>
      </header>

      <main
        ref={stageRef}
        className={`relative min-h-0 flex-1 touch-pan-y overflow-hidden ${displaySettings.paper === "noite" ? "bg-[#0f0f11]" : "bg-surface-2"}`}
        onTouchStart={(event) => {
          lastTouchAtRef.current = Date.now();
          if (overlaysOpen) {
            touchStartRef.current = null;
            return;
          }
          const touch = event.touches[0];
          touchStartRef.current =
            touch && event.touches.length === 1
              ? { x: touch.clientX, y: touch.clientY, t: performance.now() }
              : null;
        }}
        onTouchEnd={(event) => {
          lastTouchAtRef.current = Date.now();
          const start = touchStartRef.current;
          touchStartRef.current = null;
          if (overlaysOpen || selectBusyRef.current || Date.now() < selectGuardRef.current) return;
          const touch = event.changedTouches[0];
          if (!start || !touch) return;
          const dx = touch.clientX - start.x;
          const dy = touch.clientY - start.y;
          if (Math.hypot(dx, dy) < 10 && performance.now() - start.t < 400) {
            const el = event.target as Element | null;
            if (el?.closest?.("button, a, input, [role=dialog], [role=toolbar]")) return;
            // A tap while the bar is up just puts it away (like the EPUB).
            if (selected || active) {
              event.preventDefault();
              clearSelection();
              setActive(null);
              return;
            }
            const hit = markAt(touch.clientX, touch.clientY);
            if (hit) {
              event.preventDefault();
              openMark(hit);
              return;
            }
            // A quick tap on either side turns the page, with the same zones
            // as the EPUB reader (buttons and marks keep their own taps).
            const box = event.currentTarget.getBoundingClientRect();
            const x = (touch.clientX - box.left) / Math.max(1, box.width);
            if (x < PAGE_ZONE || x > 1 - PAGE_ZONE) {
              event.preventDefault(); // no ghost click on what lies beneath
              goTo(page + (x < PAGE_ZONE ? -1 : 1));
            }
            return;
          }
          if (Math.abs(dx) >= 44 && Math.abs(dx) > Math.abs(dy) * 1.2) {
            // Like a paper page (and the EPUB reader): drag it to the left
            // for the next one, to the right to go back.
            goTo(page + (dx < 0 ? 1 : -1));
          }
        }}
      >
        <div
          className="absolute inset-0 overflow-auto"
          style={{ padding: `${displaySettings.pagePadding}px` }}
        >
          <div className="reader-in grid min-h-full min-w-full place-items-center">
            <div
              ref={pageBoxRef}
              className="relative shrink-0 shadow-2xl ring-1 ring-black/10"
              onClick={(event) => {
                // Mouse clicks only (touch is handled above).
                if (Date.now() - lastTouchAtRef.current < 700 || marking) return;
                const sel = window.getSelection();
                if (sel && !sel.isCollapsed) return;
                const hit = markAt(event.clientX, event.clientY);
                if (hit) openMark(hit);
                else if (active) setActive(null);
              }}
            >
              <canvas ref={canvasRef} className="block bg-white" style={{ filter: pageFilter }} />
              {paperTint && (
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-0"
                  style={{ background: paperTint, mixBlendMode: "multiply" }}
                />
              )}
              {/* Saved marks sit between the page and its (invisible) text. */}
              <div aria-hidden className="pointer-events-none absolute inset-0 z-[1]">
                {marks.map((m) =>
                  m.rects.map((r, i) => (
                    <span
                      key={`${m.id}-${i}`}
                      className={`absolute rounded-[2px] ${active?.item.id === m.id ? "ring-2 ring-gold/70" : ""}`}
                      style={{
                        left: `${r.x * 100}%`,
                        top: `${r.y * 100}%`,
                        width: `${r.w * 100}%`,
                        height: `${r.h * 100}%`,
                        background: highlightBackground(highlightTheme, m.color),
                        mixBlendMode: highlightTheme === "dark" ? "screen" : "multiply",
                      }}
                    />
                  )),
                )}
                {marks
                  .filter((m) => m.note)
                  .map((m) => {
                    const r = m.rects[0]!;
                    return (
                      <span
                        key={`note-${m.id}`}
                        className="absolute grid h-4 w-4 -translate-x-[calc(100%+3px)] -translate-y-1/2 place-items-center rounded-full bg-gold text-white shadow"
                        style={{ left: `${r.x * 100}%`, top: `${(r.y + r.h / 2) * 100}%` }}
                      >
                        <NotebookPen className="h-2.5 w-2.5" />
                      </span>
                    );
                  })}
                {flashRects.map((r, i) => (
                  <span
                    key={`flash-${i}`}
                    className="pdf-search-flash absolute rounded-[3px]"
                    style={{
                      left: `${r.x * 100}%`,
                      top: `${r.y * 100}%`,
                      width: `${r.w * 100}%`,
                      height: `${r.h * 100}%`,
                    }}
                  />
                ))}
              </div>
              <div
                ref={textLayerRef}
                className={`pdf-text-layer ${marking ? "pointer-events-none" : ""}`}
              />
              <div
                className={`absolute inset-0 z-[3] ${marking ? "cursor-crosshair touch-none" : "pointer-events-none"}`}
                onPointerDown={(event) => {
                  if (!marking) return;
                  event.currentTarget.setPointerCapture(event.pointerId);
                  const point = normalizedPoint(event);
                  setRegionDraft({ startX: point.x, startY: point.y, ...point });
                }}
                onPointerMove={(event) => {
                  if (!marking || !regionDraft) return;
                  const point = normalizedPoint(event);
                  setRegionDraft((draft) => (draft ? { ...draft, ...point } : null));
                }}
                onPointerUp={(event) => {
                  if (!marking || !regionDraft) return;
                  const point = normalizedPoint(event);
                  const completed = { ...regionDraft, ...point };
                  setRegionDraft(null);
                  void saveRegion(completed);
                }}
              >
                {regionDraft && (
                  <div
                    className="absolute border-l-4 border-amber-500 bg-amber-300/35"
                    style={{
                      left: `${Math.min(regionDraft.startX, regionDraft.x) * 100}%`,
                      top: `${Math.min(regionDraft.startY, regionDraft.y) * 100}%`,
                      width: `${Math.abs(regionDraft.x - regionDraft.startX) * 100}%`,
                      height: `${Math.abs(regionDraft.y - regionDraft.startY) * 100}%`,
                    }}
                  />
                )}
              </div>
            </div>
          </div>
        </div>
        <div
          aria-hidden="true"
          className={
            pageTurn
              ? `pdf-page-turn reader-page-turn--${pageTurn.direction}`
              : "pointer-events-none absolute hidden"
          }
        >
          <div
            className="pdf-page-turn__sheet"
            style={
              pageTurn
                ? { width: pageTurn.width, height: pageTurn.height, filter: pageFilter }
                : undefined
            }
          >
            <canvas ref={pageTurnCanvasRef} className="block h-full w-full select-none bg-white" />
            {paperTint && (
              <div
                className="absolute inset-0"
                style={{ background: paperTint, mixBlendMode: "multiply" }}
              />
            )}
          </div>
        </div>
        {(loading || !pdfReady) && !error && (
          <div className="pointer-events-none absolute inset-0 z-[5] grid place-items-center bg-background/70">
            <div className="rounded-full bg-card px-4 py-2 text-xs text-muted-foreground shadow-lg">
              <Loader2 className="mr-2 inline h-3.5 w-3.5 animate-spin" /> Preparando página…
            </div>
          </div>
        )}
        {error && (
          <div className="absolute inset-0 grid place-items-center p-6 text-center">
            <div className="max-w-sm rounded-2xl bg-card p-6 shadow-xl">
              <FileImage className="mx-auto h-6 w-6 text-gold" />
              <p className="mt-3 font-medium">{error}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                O arquivo original continua disponível para download nos ajustes.
              </p>
            </div>
          </div>
        )}
        {marking && !error && (
          <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex justify-center">
            <p className="rounded-full bg-foreground/90 px-4 py-2 text-xs font-medium text-background shadow-lg">
              Arraste sobre o trecho; o marcador desliga depois
            </p>
          </div>
        )}
        <button
          onClick={() => goTo(page - 1)}
          disabled={page <= 1 || overlaysOpen}
          aria-label="Página anterior"
          className="absolute inset-y-0 left-0 z-[4] hidden w-14 place-items-center text-foreground opacity-0 transition hover:bg-white/20 hover:opacity-100 disabled:pointer-events-none sm:grid sm:w-20"
        >
          <ChevronLeft className="h-7 w-7 rounded-full bg-white/90 p-1 shadow" />
        </button>
        <button
          onClick={() => goTo(page + 1)}
          disabled={page >= pageCount || overlaysOpen}
          aria-label="Próxima página"
          className="absolute inset-y-0 right-0 z-[4] hidden w-14 place-items-center text-foreground opacity-0 transition hover:bg-white/20 hover:opacity-100 disabled:pointer-events-none sm:grid sm:w-20"
        >
          <ChevronRight className="h-7 w-7 rounded-full bg-white/90 p-1 shadow" />
        </button>
        <PdfPullSheet
          hidden={overlaysOpen || barOpen}
          hasReadingMode={!!book.readerBook}
          pageTurnEnabled={pageTurnEnabled}
          onTogglePageTurn={togglePageTurn}
          onReadingMode={() => setPdfMode("leitura")}
          onAsk={openPageWithLumi}
          onDisplaySettings={() => setSettingsOpen(true)}
          onListen={listenChapter >= 0 ? () => setListenOpen(true) : undefined}
        />
      </main>

      <footer className="z-20 shrink-0 border-t border-border bg-background/95 px-3 pb-[max(0.65rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur sm:px-6">
        <div className="mx-auto flex max-w-4xl items-center gap-3 text-[11px] text-muted-foreground">
          <span className="tabular-nums">{Math.round((page / pageCount) * 100)}%</span>
          <input
            aria-label="Ir para página"
            type="range"
            min={1}
            max={pageCount}
            value={page}
            onChange={(event) => goTo(Number(event.target.value))}
            className="h-1 flex-1 accent-gold"
          />
          <span className="shrink-0 tabular-nums">
            Pág. {page}/{pageCount}
          </span>
        </div>
      </footer>

      <TouchSelection
        enabled={coarse && pageHasText && !marking}
        areaRef={stageRef}
        contentRef={pageBoxRef}
        articleRef={textLayerRef}
        color={ACCENT}
        open={!!selected}
        busyRef={selectBusyRef}
        guardRef={selectGuardRef}
        onSelect={(range, box) => captureRange(range, box)}
        onAdjusting={setSelAdjusting}
      />

      <AnimatePresence>
        {barOpen && (
          <PassageActionBar
            key={atTop ? "sel-top" : "sel-bottom"}
            atTop={atTop}
            quoteText={quoteText || "Área marcada na página"}
            savedColor={active ? (active.item.color ?? "gold") : undefined}
            onColor={(color) =>
              active ? void recolorActive(active, color) : void highlightSelection(color)
            }
            onClose={() => {
              clearSelection();
              setActive(null);
            }}
            onExplain={
              selected
                ? () =>
                    askLumiAboutText(selected.text, "Explique em linguagem simples", "explanation")
                : undefined
            }
            actions={barActions}
          />
        )}
      </AnimatePresence>

      {editingNote && (
        <HighlightNoteEditor
          floating
          initialNote={editingNote.item.note ?? ""}
          excerpt={editingNote.kind === "text" ? editingNote.item.excerpt : undefined}
          theme={noteTheme}
          onSave={(note) =>
            editingNote.kind === "text"
              ? updateHighlightNote(uid, book.id, editingNote.item.id, note)
              : updatePdfRegion(uid, book.id, editingNote.item.id, { note })
          }
          onClose={() => setEditingNote(null)}
        />
      )}

      <PdfContentsSheet
        open={contentsOpen}
        tab={contentsTab}
        onTab={setContentsTab}
        onClose={() => setContentsOpen(false)}
        page={page}
        pageCount={pageCount}
        outline={outline}
        marks={markItems}
        bookmarks={bookmarkItems}
        canSearch={!!chapters?.length}
        search={search}
        onGoTo={(p) => {
          setContentsOpen(false);
          setPage(Math.max(1, Math.min(pageCount, p)));
        }}
        onOpenMark={(m) => {
          setContentsOpen(false);
          setPage(m.page);
        }}
        onRemoveBookmark={(id) => void removeBookmark(uid, book.id, id)}
      />

      {listenChapter >= 0 && (
        <ListenMode
          open={listenOpen}
          onClose={() => setListenOpen(false)}
          title={book.title}
          author={book.author}
          cover={book.cover ?? null}
          chapterLabel={`Página ${pdfPageOfChapter(chapterIds![listenChapter]!) ?? page}`}
          paragraphs={listenParagraphs}
          startParagraph={0}
          privateText
          bookKey={book.id}
          onChapterEnd={() => {
            const next = chapterIds![listenChapter + 1];
            const nextPage = next ? pdfPageOfChapter(next) : null;
            if (nextPage) {
              setPage(nextPage);
              setTimeout(() => setListenOpen(true), 400);
            }
          }}
        />
      )}

      <PdfDisplaySettingsPanel
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={displaySettings}
        onChange={updateDisplaySettings}
        pageTurnEnabled={pageTurnEnabled}
        onTogglePageTurn={togglePageTurn}
        hasText={!!book.readerBook}
        downloadUrl={url}
        downloadName={book.sourceName}
      />
    </div>
  );
}

function HeaderButton({
  onClick,
  label,
  pressed,
  highlight,
  className = "grid",
  children,
}: {
  onClick: () => void;
  label: string;
  pressed?: boolean;
  highlight?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      aria-label={label}
      title={label}
      className={`${className} h-9 w-9 place-items-center rounded-full border transition ${
        highlight
          ? "border-amber-300 bg-amber-100 text-amber-800"
          : "border-border text-foreground hover:bg-surface-2"
      }`}
    >
      {children}
    </button>
  );
}

/** The PDF's own table of contents, flattened, with page numbers. */
async function readOutline(pdf: PdfDocument): Promise<PdfOutlineItem[]> {
  try {
    const nodes = await pdf.getOutline();
    if (!nodes?.length) return [];
    const out: PdfOutlineItem[] = [];
    const walk = async (list: OutlineNode[], depth: number) => {
      for (const node of list) {
        if (out.length >= 400) return;
        let dest = node.dest;
        if (typeof dest === "string") dest = await pdf.getDestination(dest);
        const ref = Array.isArray(dest) ? dest[0] : null;
        let index: number | null = null;
        if (typeof ref === "number") index = ref;
        else if (ref && typeof ref === "object")
          index = await pdf.getPageIndex(ref).catch(() => null);
        if (index !== null && node.title?.trim())
          out.push({ title: node.title.trim(), page: index + 1, depth });
        if (node.items?.length) await walk(node.items, depth + 1);
      }
    };
    await walk(nodes, 0);
    return out;
  } catch (cause) {
    console.warn("[pdf-reader] outline unavailable", cause);
    return [];
  }
}
