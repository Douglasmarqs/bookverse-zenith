/**
 * Sumário, destaques, marcadores e busca for a PDF on its original pages —
 * the same four things the EPUB reader's panel offers.
 */
import { AnimatePresence, motion } from "motion/react";
import { Bookmark, Highlighter, List, Search, StickyNote, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import type { HighlightColor } from "@/lib/annotations";
import { HIGHLIGHT_ACCENT } from "@/components/reader/highlight-palette";
import { backdropClose } from "@/lib/backdrop";

export type PdfContentsTab = "toc" | "highlights" | "bookmarks" | "search";

export interface PdfOutlineItem {
  title: string;
  page: number;
  depth: number;
}

export interface PdfMarkItem {
  id: string;
  page: number;
  color: HighlightColor;
  text: string;
  note?: string;
  area: boolean;
}

export interface PdfSearchResult {
  key: string;
  page: number;
  before: string;
  match: string;
  after: string;
  onOpen: () => void;
}

const TABS: { value: PdfContentsTab; label: string; icon: typeof List }[] = [
  { value: "toc", label: "Sumário", icon: List },
  { value: "highlights", label: "Destaques", icon: Highlighter },
  { value: "bookmarks", label: "Marcadores", icon: Bookmark },
  { value: "search", label: "Buscar", icon: Search },
];

export function PdfContentsSheet({
  open,
  tab,
  onTab,
  onClose,
  page,
  pageCount,
  outline,
  marks,
  bookmarks,
  canSearch,
  search,
  onGoTo,
  onOpenMark,
  onRemoveBookmark,
}: {
  open: boolean;
  tab: PdfContentsTab;
  onTab: (tab: PdfContentsTab) => void;
  onClose: () => void;
  page: number;
  pageCount: number;
  /** null while loading; empty when the PDF has no outline. */
  outline: PdfOutlineItem[] | null;
  marks: PdfMarkItem[];
  bookmarks: { id: string; page: number; label: string }[];
  canSearch: boolean;
  search: (query: string) => PdfSearchResult[];
  onGoTo: (page: number) => void;
  onOpenMark: (mark: PdfMarkItem) => void;
  onRemoveBookmark: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), 220);
    return () => clearTimeout(t);
  }, [query]);
  useEffect(() => {
    if (open && tab === "search") setTimeout(() => inputRef.current?.focus(), 250);
  }, [open, tab]);
  const results = useMemo(
    () => (canSearch && debounced.trim().length >= 2 ? search(debounced) : []),
    [canSearch, debounced, search],
  );
  const sortedMarks = useMemo(() => [...marks].sort((a, b) => a.page - b.page), [marks]);
  const sortedBookmarks = useMemo(
    () => [...bookmarks].sort((a, b) => a.page - b.page),
    [bookmarks],
  );

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="scrim"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[60] bg-black/40"
            {...backdropClose(onClose)}
          />
          <motion.aside
            key="sheet"
            role="dialog"
            aria-label="Sumário, destaques, marcadores e busca"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 380, damping: 40 }}
            className="fixed inset-x-0 bottom-0 z-[61] mx-auto flex max-h-[84dvh] w-full max-w-[560px] flex-col rounded-t-[30px] bg-card text-foreground shadow-[0_-20px_60px_-20px_rgba(0,0,0,.35)] sm:bottom-4 sm:rounded-[30px]"
          >
            <div className="mx-auto mt-2.5 h-[5px] w-10 shrink-0 rounded-full bg-border" />
            <div className="flex shrink-0 items-center justify-between px-5 pt-3">
              <h2 className="font-display text-[22px]">
                {TABS.find((t) => t.value === tab)?.label}
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar"
                className="grid h-10 w-10 place-items-center rounded-full hover:bg-surface-2"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div role="tablist" className="mx-5 mt-3 flex shrink-0 rounded-[14px] bg-surface-2 p-1">
              {TABS.map((t) => {
                const on = t.value === tab;
                return (
                  <button
                    key={t.value}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    onClick={() => onTab(t.value)}
                    className="relative flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[11px] text-[12.5px] font-semibold"
                  >
                    {on && (
                      <motion.span
                        layoutId="pdf-contents-tab"
                        className="absolute inset-0 rounded-[11px] bg-card shadow-sm"
                        transition={{ type: "spring", stiffness: 500, damping: 38 }}
                      />
                    )}
                    <t.icon className="relative h-3.5 w-3.5 min-[360px]:max-[519px]:hidden" />
                    <span className="relative hidden min-[360px]:inline">{t.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="mt-3 min-h-[40dvh] flex-1 overflow-y-auto overscroll-contain px-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)]">
              {tab === "toc" &&
                (outline === null ? (
                  <p className="py-6 text-sm text-muted-foreground">Lendo o sumário…</p>
                ) : outline.length ? (
                  <ul>
                    {outline.map((item, i) => (
                      <li key={`${item.page}-${i}`}>
                        <button
                          type="button"
                          onClick={() => onGoTo(item.page)}
                          className={`flex w-full items-baseline gap-3 border-b border-border py-3 text-left ${item.page === page ? "text-gold" : ""}`}
                          style={{ paddingLeft: Math.min(item.depth, 3) * 14 }}
                        >
                          <span className="min-w-0 flex-1 text-[14.5px] leading-snug">
                            {item.title}
                          </span>
                          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                            {item.page}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <Empty
                    title="Este PDF não tem sumário"
                    text={`Use a barra de páginas ou a busca para ir direto ao ponto. São ${pageCount} páginas.`}
                  />
                ))}

              {tab === "highlights" &&
                (sortedMarks.length ? (
                  <ul>
                    {sortedMarks.map((m) => (
                      <li key={m.id}>
                        <button
                          type="button"
                          onClick={() => onOpenMark(m)}
                          className="flex w-full gap-3 border-b border-border py-3 text-left"
                        >
                          <span
                            aria-hidden
                            className="mt-1 w-1 shrink-0 self-stretch rounded-full"
                            style={{ background: HIGHLIGHT_ACCENT[m.color] }}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                              Pág. {m.page}
                              {m.area ? " · área da página" : ""}
                            </span>
                            <span className="mt-1 line-clamp-3 block font-display text-[15px] leading-snug">
                              {m.area ? "Trecho marcado na página" : `“${m.text}”`}
                            </span>
                            {m.note && (
                              <span className="mt-1.5 flex gap-1.5 text-[13px] leading-snug text-muted-foreground">
                                <StickyNote className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                <span className="line-clamp-3">{m.note}</span>
                              </span>
                            )}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <Empty
                    title="Nenhum destaque ainda"
                    text="Segure sobre uma palavra e arraste para marcar um trecho. No computador, é só selecionar com o mouse."
                  />
                ))}

              {tab === "bookmarks" &&
                (sortedBookmarks.length ? (
                  <ul>
                    {sortedBookmarks.map((b) => (
                      <li key={b.id} className="flex items-center gap-2 border-b border-border">
                        <button
                          type="button"
                          onClick={() => onGoTo(b.page)}
                          className="flex min-w-0 flex-1 items-center gap-3 py-3 text-left"
                        >
                          <Bookmark className="h-4 w-4 shrink-0 fill-gold text-gold" />
                          <span className="truncate text-[14.5px]">{b.label}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveBookmark(b.id)}
                          aria-label={`Remover marcador da ${b.label.toLowerCase()}`}
                          className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-surface-2"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <Empty
                    title="Nenhum marcador"
                    text="Toque no marcador no alto da tela para guardar a página em que está."
                  />
                ))}

              {tab === "search" &&
                (canSearch ? (
                  <>
                    <label className="sticky top-0 z-[1] flex items-center gap-2 rounded-2xl bg-surface-2 px-3">
                      <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <input
                        ref={inputRef}
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Buscar no PDF"
                        aria-label="Buscar no PDF"
                        enterKeyHint="search"
                        className="h-11 min-w-0 flex-1 bg-transparent text-[16px] outline-none"
                      />
                    </label>
                    {debounced.trim().length >= 2 && (
                      <p className="mt-3 text-xs text-muted-foreground">
                        {results.length
                          ? `${results.length >= 200 ? "200+" : results.length} resultado${results.length === 1 ? "" : "s"}`
                          : "Nada encontrado"}
                      </p>
                    )}
                    <ul className="mt-1">
                      {results.map((r) => (
                        <li key={r.key}>
                          <button
                            type="button"
                            onClick={r.onOpen}
                            className="w-full border-b border-border py-3 text-left"
                          >
                            <span className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                              Pág. {r.page}
                            </span>
                            <span className="mt-1 line-clamp-2 block text-[14px] leading-snug text-muted-foreground">
                              …{r.before}
                              <mark className="rounded bg-[#FFE066] px-0.5 text-[#131313]">
                                {r.match}
                              </mark>
                              {r.after}…
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <Empty
                    title="Busca indisponível"
                    text="Este PDF é feito de imagens (digitalizado), então não há texto para buscar."
                  />
                ))}
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="py-8 text-center">
      <p className="font-display text-lg">{title}</p>
      <p className="mx-auto mt-1.5 max-w-xs text-sm leading-relaxed text-muted-foreground">
        {text}
      </p>
    </div>
  );
}
