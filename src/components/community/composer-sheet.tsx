import { AnimatePresence, motion } from "motion/react";
import { ChevronLeft, Eye, EyeOff, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";

import { BookArt } from "@/components/book-art";
import { describeFirestoreError } from "@/lib/async-utils";
import { backdropClose } from "@/lib/backdrop";
import { bookFormat } from "@/lib/book-format";
import {
  createPost,
  KIND_LABEL,
  POST_MAX,
  communityBook,
  type Me,
  type PostKind,
} from "@/lib/community";
import { subscribeLibrary, type LibraryEntry } from "@/lib/library";
import { subscribeReadingProgress, type StoredReadingProgress } from "@/lib/reader-store";
import { workKey } from "@/lib/works";
import { SaveStatus } from "@/components/save-status";
import { useAutosave } from "@/hooks/use-autosave";
import { useKeepFocusedVisible, useKeyboardInset } from "@/hooks/use-keyboard-inset";
import { useSheetDrag } from "@/hooks/use-sheet-drag";
import type { SaveState } from "@/lib/save-status";
import { KIND_ICON, KIND_TINT } from "./kinds";

const DRAFT_PREFIX = "bookverse:community-draft:";

interface Draft {
  kind: PostKind;
  text: string;
  chapter: string;
}

function readDraft(key: string): Draft | null {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_PREFIX + key) ?? "null") as Draft | null;
    return d && typeof d.text === "string" && d.text.trim() ? d : null;
  } catch {
    return null;
  }
}

function writeDraft(key: string, d: Draft) {
  try {
    if (d.text.trim()) localStorage.setItem(DRAFT_PREFIX + key, JSON.stringify(d));
    else localStorage.removeItem(DRAFT_PREFIX + key);
  } catch {
    throw new Error("Não foi possível guardar o rascunho neste aparelho.");
  }
}

export interface ComposerBook {
  title: string;
  author?: string | null;
  cover?: string | null;
}

const KINDS: PostKind[] = ["comentario", "pergunta", "trecho", "recomendacao"];

const PLACEHOLDER: Record<PostKind, string> = {
  comentario: "O que você está achando? Um personagem, uma cena, o final…",
  pergunta: "Pergunte aos outros leitores — sobre a história, o autor, o contexto…",
  trecho: "Cole ou escreva o trecho que te marcou",
  recomendacao: "Por que quem gostou deste livro vai gostar do outro?",
};

/**
 * "Escrever" in the community: pick the book (any of the reader's books,
 * imported files included), the kind of post, and say something. The
 * reader's format and progress are found from their library, so the post
 * shows how they are reading it.
 */
export function ComposerSheet({
  open,
  onClose,
  me,
  book: fixedBook,
  initial,
  onPosted,
}: {
  open: boolean;
  onClose: () => void;
  me: Me;
  book?: ComposerBook | null;
  initial?: { kind?: PostKind; text?: string; chapter?: string };
  onPosted?: (key: string) => void;
}) {
  const [picked, setPicked] = useState<ComposerBook | null>(null);
  const book = fixedBook ?? picked;
  const [kind, setKind] = useState<PostKind>(initial?.kind ?? "comentario");
  const [text, setText] = useState(initial?.text ?? "");
  const [chapter, setChapter] = useState(initial?.chapter ?? "");
  const [spoiler, setSpoiler] = useState(false);
  const [showProgress, setShowProgress] = useState(true);
  const [pairTitle, setPairTitle] = useState("");
  const [pairAuthor, setPairAuthor] = useState("");
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("");
  const [library, setLibrary] = useState<LibraryEntry[] | null>(null);
  const [progress, setProgress] = useState<StoredReadingProgress[]>([]);
  const [publishError, setPublishError] = useState<string | null>(null);
  const sheet = useSheetDrag(() => close());
  const kb = useKeyboardInset(open);
  useKeepFocusedVisible(sheet.sheetRef, { enabled: open });

  useEffect(() => {
    if (!open) return;
    setKind(initial?.kind ?? "comentario");
    setText(initial?.text ?? "");
    setChapter(initial?.chapter ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Drafts: what you type is kept on this device, per book, until published.
  const draftKey = book ? communityBook(book).key : null;
  const [restoredFor, setRestoredFor] = useState<string | null>(null);
  useEffect(() => {
    if (!open || !draftKey) return;
    const d = readDraft(draftKey);
    // A quote brought from the reader wins, unless the draft already holds it.
    const fromReader = initial?.text?.trim();
    if (d && (!fromReader || d.text.includes(fromReader))) {
      setKind(d.kind);
      setText(d.text);
      setChapter(d.chapter);
    }
    setRestoredFor(draftKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, draftKey]);
  const draftValue = JSON.stringify({ kind, text, chapter });
  const draft = useAutosave({
    value: draftValue,
    initial: draftValue,
    enabled: open && !!draftKey && restoredFor === draftKey,
    resetKey: draftKey,
    delay: 600,
    save: async (v) => {
      if (draftKey) writeDraft(draftKey, JSON.parse(v) as Draft);
    },
  });
  // The button says "Publicando…"; this line shows the draft or a failed publish.
  const status: SaveState = publishError ? { kind: "error", message: publishError } : draft.state;

  useEffect(() => {
    if (!open) return;
    const a = subscribeLibrary(me.user.uid, setLibrary);
    const b = subscribeReadingProgress(me.user.uid, setProgress);
    return () => {
      a();
      b();
    };
  }, [open, me.user.uid]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // How this reader is reading the book: the copy on their shelf.
  const reading = useMemo(() => {
    if (!book || !library) return null;
    const key = workKey(book.title, book.author);
    const entries = library.filter((e) => workKey(e.title, e.author) === key);
    if (!entries.length) return null;
    let best: { format: string | null; progress: number | null } = { format: null, progress: null };
    for (const e of entries) {
      const f = bookFormat(e).label;
      const p = e.readerId ? progress.find((x) => x.bookId === e.readerId) : undefined;
      const pct =
        e.status === "concluido"
          ? 100
          : typeof p?.overallRatio === "number"
            ? Math.round(p.overallRatio * 100)
            : null;
      if (pct !== null && (best.progress === null || pct > best.progress))
        best = { format: f === "SALVO" ? null : f, progress: pct };
      else if (!best.format && f !== "SALVO") best = { ...best, format: f };
    }
    return best.format || best.progress !== null ? best : null;
  }, [book, library, progress]);

  const shelf = useMemo(() => {
    const seen = new Set<string>();
    const q = filter.trim().toLowerCase();
    return (library ?? [])
      .filter((e) => {
        const k = workKey(e.title, e.author);
        if (seen.has(k)) return false;
        seen.add(k);
        return !q || `${e.title} ${e.author}`.toLowerCase().includes(q);
      })
      .sort((a, b) => (a.status === "lendo" ? -1 : 0) - (b.status === "lendo" ? -1 : 0));
  }, [library, filter]);

  const pairSuggestions = useMemo(() => {
    const q = pairTitle.trim().toLowerCase();
    if (!q || !library) return [];
    const self = book ? workKey(book.title, book.author) : "";
    return library
      .filter((e) => e.title.toLowerCase().includes(q) && workKey(e.title, e.author) !== self)
      .filter((e) => e.title.toLowerCase() !== q)
      .slice(0, 3);
  }, [pairTitle, library, book]);

  function close() {
    void draft.flush().catch(() => {});
    setPublishError(null);
    setRestoredFor(null);
    onClose();
    setPicked(null);
    setFilter("");
    setSpoiler(false);
    setPairTitle("");
    setPairAuthor("");
  }

  async function publish() {
    if (!book || busy) return;
    if (kind === "recomendacao" && !pairTitle.trim()) {
      toast.error("Diga qual livro você recomenda para quem gostou deste.");
      return;
    }
    setBusy(true);
    setPublishError(null);
    try {
      await createPost(me, {
        book,
        kind,
        text,
        spoiler,
        chapter: chapter.trim() || null,
        format: showProgress ? (reading?.format ?? null) : null,
        progress: showProgress ? (reading?.progress ?? null) : null,
        pair: kind === "recomendacao" ? { title: pairTitle, author: pairAuthor } : null,
      });
      toast.success("Publicado na comunidade.");
      const key = communityBook(book).key;
      await draft.flush().catch(() => {});
      try {
        localStorage.removeItem(DRAFT_PREFIX + key);
      } catch {
        /* private mode */
      }
      setRestoredFor(null);
      setText("");
      setChapter("");
      close();
      onPosted?.(key);
    } catch (err) {
      // Shown next to the button (the draft stays on this device).
      setPublishError(describeFirestoreError(err, "Não foi possível publicar agora."));
    } finally {
      setBusy(false);
    }
  }

  if (typeof document === "undefined") return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[80] bg-black/40"
            {...backdropClose(close)}
          />
          <motion.div
            ref={sheet.sheetRef}
            role="dialog"
            aria-label="Escrever na comunidade"
            {...sheet.presence}
            style={{
              y: sheet.y,
              // Typing on a phone: sit on the keyboard, not behind it.
              ...(kb.inset ? { bottom: kb.inset, maxHeight: Math.max(260, kb.height - 12) } : null),
            }}
            className="fixed inset-x-0 bottom-0 z-[81] mx-auto max-h-[92dvh] w-full max-w-[560px] overflow-y-auto overscroll-contain rounded-t-[30px] bg-card px-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] text-foreground shadow-2xl lg:bottom-6 lg:rounded-[30px]"
          >
            <div
              {...sheet.handleProps}
              className="-mx-5 -mb-3 flex h-11 cursor-grab items-start justify-center pt-3 active:cursor-grabbing"
            >
              <span className="h-[5px] w-10 rounded-full bg-foreground/15" />
            </div>

            {!book ? (
              <>
                <div className="flex items-center gap-3">
                  <p className="min-w-0 flex-1 font-display text-[22px] leading-tight">
                    Sobre qual livro?
                  </p>
                  <CloseBtn onClick={close} />
                </div>
                <p className="mt-1 text-[13px] text-muted-foreground">
                  Qualquer livro da sua biblioteca — do catálogo ou um EPUB/PDF seu. A conversa é a
                  mesma para todas as edições.
                </p>
                <label className="mt-4 flex h-11 items-center gap-2 rounded-full bg-secondary px-4">
                  <Search className="h-4 w-4 text-faint" />
                  <input
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                    placeholder="Buscar na sua biblioteca"
                    aria-label="Buscar na sua biblioteca"
                    className="min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-faint"
                  />
                </label>
                <ul className="mt-3 space-y-1">
                  {library === null &&
                    [0, 1, 2].map((i) => (
                      <li key={i} className="h-[62px] animate-pulse rounded-[16px] bg-secondary" />
                    ))}
                  {library && shelf.length === 0 && (
                    <li className="px-1 py-6 text-center text-[13.5px] text-muted-foreground">
                      {library.length
                        ? "Nenhum livro com esse nome na sua biblioteca."
                        : "Sua biblioteca está vazia. Salve ou importe um livro para conversar sobre ele."}
                    </li>
                  )}
                  {shelf.map((e) => {
                    const f = bookFormat(e).label;
                    return (
                      <li key={e.id}>
                        <button
                          type="button"
                          onClick={() =>
                            setPicked({ title: e.title, author: e.author, cover: e.cover })
                          }
                          className="press flex w-full items-center gap-3 rounded-[16px] p-2 text-left hover:bg-secondary"
                        >
                          <span className="w-[36px] shrink-0">
                            <BookArt
                              title={e.title}
                              author={e.author}
                              cover={e.cover}
                              showText={false}
                            />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[14.5px] font-semibold">
                              {e.title}
                            </span>
                            <span className="block truncate text-[12.5px] text-muted-foreground">
                              {e.author || "Autor desconhecido"}
                              {f !== "SALVO" ? ` · ${f === "ONLINE" ? "no app" : f}` : ""}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            ) : (
              <>
                <div className="flex items-start gap-3">
                  {!fixedBook && (
                    <button
                      type="button"
                      aria-label="Trocar de livro"
                      onClick={() => setPicked(null)}
                      className="press -ml-1 grid h-9 w-9 shrink-0 place-items-center rounded-full"
                    >
                      <ChevronLeft className="h-5 w-5" />
                    </button>
                  )}
                  <div className="w-[44px] shrink-0">
                    <BookArt title={book.title} author={book.author ?? ""} cover={book.cover} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-[20px] leading-tight">Escrever</p>
                    <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
                      {book.title}
                      {book.author ? ` · ${book.author}` : ""}
                    </p>
                  </div>
                  <CloseBtn onClick={close} />
                </div>

                <div
                  role="radiogroup"
                  aria-label="Tipo de publicação"
                  className="-mx-5 mt-4 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none]"
                >
                  {KINDS.map((k) => {
                    const Icon = KIND_ICON[k];
                    const on = kind === k;
                    return (
                      <button
                        key={k}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => setKind(k)}
                        className={`press inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition-colors ${
                          on
                            ? "text-[#131313] shadow-[inset_0_0_0_1.5px_rgba(0,0,0,.18)] dark:text-foreground dark:shadow-[inset_0_0_0_1.5px_rgba(255,255,255,.28)]"
                            : "bg-secondary text-muted-foreground"
                        }`}
                        style={on ? { background: KIND_TINT[k] } : undefined}
                      >
                        <Icon className="h-3.5 w-3.5" strokeWidth={2.4} />
                        {KIND_LABEL[k]}
                      </button>
                    );
                  })}
                </div>

                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value.slice(0, POST_MAX))}
                  rows={kind === "trecho" ? 4 : 5}
                  placeholder={PLACEHOLDER[kind]}
                  aria-label="Texto da publicação"
                  className={`mt-3 w-full resize-none rounded-[18px] bg-secondary px-4 py-3 text-[16px] leading-snug outline-none placeholder:text-faint focus:ring-2 focus:ring-gold/40 ${
                    kind === "trecho" ? "font-display italic" : ""
                  }`}
                />
                <div className="mt-1 flex items-center gap-2">
                  <SaveStatus
                    state={status}
                    where="device"
                    onRetry={publishError ? () => void publish() : undefined}
                    className="flex-1 text-muted-foreground"
                  />
                  <p className="shrink-0 text-right text-[11px] text-faint">
                    {text.length}/{POST_MAX}
                  </p>
                </div>

                {kind === "recomendacao" && (
                  <div className="mt-1 rounded-[18px] p-3" style={{ background: "var(--mint)" }}>
                    <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-[#131313]/70 dark:text-foreground/80">
                      Quem gostou deste vai gostar de…
                    </p>
                    <input
                      value={pairTitle}
                      onChange={(e) => setPairTitle(e.target.value.slice(0, 200))}
                      placeholder="Título do livro"
                      aria-label="Livro recomendado"
                      className="mt-2 h-11 w-full rounded-[14px] bg-card px-3.5 text-[16px] outline-none placeholder:text-faint"
                    />
                    {pairSuggestions.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {pairSuggestions.map((e) => (
                          <button
                            key={e.id}
                            type="button"
                            onClick={() => {
                              setPairTitle(e.title);
                              setPairAuthor(e.author);
                            }}
                            className="press max-w-full truncate rounded-full bg-card px-3 py-1.5 text-[12.5px] font-semibold"
                          >
                            {e.title}
                          </button>
                        ))}
                      </div>
                    )}
                    <input
                      value={pairAuthor}
                      onChange={(e) => setPairAuthor(e.target.value.slice(0, 120))}
                      placeholder="Autor (opcional)"
                      aria-label="Autor do livro recomendado"
                      className="mt-2 h-11 w-full rounded-[14px] bg-card px-3.5 text-[16px] outline-none placeholder:text-faint"
                    />
                  </div>
                )}

                <input
                  value={chapter}
                  onChange={(e) => setChapter(e.target.value.slice(0, 80))}
                  placeholder="Capítulo ou página (opcional)"
                  aria-label="Capítulo ou página"
                  className="mt-3 h-11 w-full rounded-[14px] bg-secondary px-4 text-[16px] outline-none placeholder:text-faint focus:ring-2 focus:ring-gold/40"
                />

                <div className="mt-3 space-y-1">
                  <Toggle
                    on={spoiler}
                    onChange={setSpoiler}
                    icon={spoiler ? EyeOff : Eye}
                    label="Tem spoiler"
                    hint="O texto fica escondido até a pessoa tocar"
                  />
                  {reading && (
                    <Toggle
                      on={showProgress}
                      onChange={setShowProgress}
                      label="Mostrar como estou lendo"
                      hint={[
                        reading.format
                          ? reading.format === "ONLINE"
                            ? "No app"
                            : reading.format
                          : null,
                        reading.progress !== null
                          ? reading.progress >= 100
                            ? "terminei"
                            : `${reading.progress}%`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    />
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => void publish()}
                  disabled={busy || !text.trim()}
                  className="btn-primary mt-4 flex h-12 w-full items-center justify-center gap-2 text-[15px] disabled:opacity-50"
                >
                  {busy ? "Publicando…" : "Publicar"}
                </button>
                <p className="mt-2 px-2 text-center text-[11.5px] leading-snug text-muted-foreground">
                  Fica visível para quem tem conta no BookVerse, com seu nome e foto.
                </p>
              </>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>,
    document.body,
  );
}

function CloseBtn({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label="Fechar"
      onClick={onClick}
      className="press grid h-9 w-9 shrink-0 place-items-center rounded-full bg-secondary"
    >
      <X className="h-4 w-4" />
    </button>
  );
}

function Toggle({
  on,
  onChange,
  label,
  hint,
  icon: Icon,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint: string;
  icon?: typeof Eye;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="press flex w-full items-center gap-3 rounded-[14px] px-1 py-2 text-left"
    >
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-[14px] font-semibold">
          {Icon && <Icon className="h-4 w-4 text-muted-foreground" />}
          {label}
        </span>
        <span className="block truncate text-[12px] text-muted-foreground">{hint}</span>
      </span>
      <span
        aria-hidden
        className={`relative h-[28px] w-[46px] shrink-0 rounded-full transition-colors ${on ? "bg-gold" : "bg-input"}`}
      >
        <span
          className={`absolute top-[3px] h-[22px] w-[22px] rounded-full bg-white shadow transition-[left] ${on ? "left-[21px]" : "left-[3px]"}`}
        />
      </span>
    </button>
  );
}
