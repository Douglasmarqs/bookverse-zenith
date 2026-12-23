import { AnimatePresence, motion } from "motion/react";
import { Link } from "@tanstack/react-router";
import { Link2, MessageCircleHeart, Send, X } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import type { User } from "firebase/auth";

import { BookArt } from "@/components/book-art";
import { describeFirestoreError } from "@/lib/async-utils";
import { backdropClose } from "@/lib/backdrop";
import { createShare, NOTE_MAX, type SharedBook } from "@/lib/shares";
import { useSheetDrag } from "@/hooks/use-sheet-drag";
import { useKeepFocusedVisible, useKeyboardInset } from "@/hooks/use-keyboard-inset";

/**
 * "Compartilhar" on a book page, for members: recommend it with a note and
 * open a private conversation (an indicação), or just send the link.
 */
export function ShareBookSheet({
  open,
  onClose,
  user,
  book,
  onPlainShare,
}: {
  open: boolean;
  onClose: () => void;
  user: User;
  book: SharedBook;
  onPlainShare: () => void;
}) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const sheet = useSheetDrag(() => close());
  const kb = useKeyboardInset(open);
  useKeepFocusedVisible(sheet.sheetRef, { enabled: open });

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  async function recommend() {
    setBusy(true);
    try {
      setLink(await createShare(user, book, note));
    } catch (err) {
      toast.error(describeFirestoreError(err, "Não foi possível criar a indicação agora."));
    } finally {
      setBusy(false);
    }
  }

  // A fresh tap: the share sheet needs a user gesture, which the network
  // round-trip above would have used up on iPhone.
  async function send() {
    if (!link) return;
    const text = `Te indiquei “${book.title}” no BookVerse${note.trim() ? `: ${note.trim()}` : "."} Vem conversar sobre ele:`;
    try {
      if (navigator.share) await navigator.share({ title: book.title, text, url: link });
      else {
        await navigator.clipboard.writeText(`${text} ${link}`);
        toast.success("Link da indicação copiado.");
      }
    } catch {
      // cancelled
    }
  }

  function close() {
    onClose();
    setLink(null);
    setNote("");
  }

  // Portal: the page sits inside an animated (transformed) wrapper, which
  // would turn `position: fixed` into "fixed to that wrapper".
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
            aria-label="Indicar este livro"
            {...sheet.presence}
            style={{
              y: sheet.y,
              ...(kb.inset ? { bottom: kb.inset, maxHeight: Math.max(260, kb.height - 12) } : null),
            }}
            className="fixed inset-x-0 bottom-0 z-[81] mx-auto max-h-[90dvh] w-full max-w-[520px] overflow-y-auto overscroll-contain rounded-t-[30px] bg-card px-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] text-foreground shadow-2xl lg:bottom-6 lg:rounded-[30px]"
          >
            <div
              {...sheet.handleProps}
              className="-mx-5 -mb-3 flex h-11 cursor-grab items-start justify-center pt-3 active:cursor-grabbing"
            >
              <span className="h-[5px] w-10 rounded-full bg-foreground/15" />
            </div>
            <div className="flex items-start gap-3">
              <div className="w-[52px] shrink-0">
                <BookArt title={book.title} author={book.author} cover={book.cover} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-display text-[21px] leading-tight">Indicar este livro</p>
                <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
                  {book.title}
                  {book.author ? ` · ${book.author}` : ""}
                </p>
              </div>
              <button
                type="button"
                aria-label="Fechar"
                onClick={close}
                className="press grid h-9 w-9 shrink-0 place-items-center rounded-full bg-secondary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {link ? (
              <>
                <div className="mt-5 rounded-[22px] bg-accent-soft px-4 py-4 text-center">
                  <p className="font-display text-[19px]">Indicação criada ✨</p>
                  <p className="mt-1 text-[13px] leading-snug text-muted-foreground">
                    Envie o link: quem abrir entra na conversa sobre o livro.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void send()}
                  className="btn-primary mt-4 flex h-12 w-full items-center justify-center gap-2 text-[15px]"
                >
                  <Send className="h-[17px] w-[17px]" /> Enviar o link
                </button>
                <Link
                  to="/indicacao/$id"
                  params={{ id: link.split("/").pop() ?? "" }}
                  onClick={close}
                  className="press mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-secondary text-[14px] font-semibold"
                >
                  <MessageCircleHeart className="h-4 w-4" /> Abrir a conversa
                </Link>
              </>
            ) : (
              <>
                <label className="mt-4 block">
                  <span className="sr-only">Recado (opcional)</span>
                  <textarea
                    value={note}
                    onChange={(e) => setNote(e.target.value.slice(0, NOTE_MAX))}
                    rows={3}
                    placeholder="Um recado: por que você indica? (opcional)"
                    className="w-full resize-none rounded-[18px] bg-secondary px-4 py-3 text-[16px] leading-snug outline-none placeholder:text-faint focus:ring-2 focus:ring-gold/40"
                  />
                </label>
                <p className="mt-1 text-right text-[11px] text-faint">
                  {note.length}/{NOTE_MAX}
                </p>

                <button
                  type="button"
                  onClick={() => void recommend()}
                  disabled={busy}
                  className="btn-primary mt-2 flex h-12 w-full items-center justify-center gap-2 text-[15px] disabled:opacity-60"
                >
                  <MessageCircleHeart className="h-[18px] w-[18px]" />
                  {busy ? "Criando…" : "Indicar e conversar"}
                </button>
                <p className="mt-2 px-2 text-center text-[12px] leading-snug text-muted-foreground">
                  Quem abrir o link entra numa conversa só de vocês sobre o livro.
                </p>

                <button
                  type="button"
                  onClick={() => {
                    close();
                    onPlainShare();
                  }}
                  className="press mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-secondary text-[14px] font-semibold"
                >
                  <Link2 className="h-4 w-4" /> Só compartilhar o link
                </button>
              </>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>,
    document.body,
  );
}
