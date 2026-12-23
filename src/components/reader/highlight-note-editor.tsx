import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { SaveStatus } from "@/components/save-status";
import { useAutosave } from "@/hooks/use-autosave";
import { useKeepFocusedVisible, useKeyboardInset } from "@/hooks/use-keyboard-inset";

/**
 * The note under a highlight. It saves itself a moment after typing stops
 * ("Salvando…" → "Salvo", or the error with a retry), stays above the
 * phone keyboard, and uses 16 px text so iPhone does not zoom in.
 * "Cancelar" puts the note back as it was when the editor opened.
 *
 * Its own component so typing re-renders only this box, not the chapter.
 *
 * In scroll mode it sits under the paragraph. In page mode it floats at
 * the bottom of the screen instead: inside CSS columns it would be split
 * across two pages, and a page cannot scroll it above the keyboard.
 */
export function HighlightNoteEditor({
  initialNote,
  excerpt,
  floating = false,
  theme,
  onSave,
  onClose,
}: {
  initialNote: string;
  excerpt?: string;
  floating?: boolean;
  theme: { fg: string; muted: string; rule: string; accent: string; bg: string };
  onSave: (note: string) => Promise<void>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(initialNote);
  const [closing, setClosing] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const initial = initialNote.trim();
  const wrote = useRef(false);
  const autosave = useAutosave({
    value: draft.trim(),
    initial,
    save: (note) => {
      wrote.current = true;
      return onSave(note);
    },
    errorMessage: "Não foi possível salvar a nota.",
  });
  const lift = useKeepFocusedVisible(rootRef, { bottom: 24, top: 56, enabled: !floating });
  const kb = useKeyboardInset(floating);
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => setHost(document.body), []);

  async function done() {
    setClosing(true);
    try {
      await autosave.flush();
      onClose();
      if (draft.trim() !== initial) toast.success("Anotação salva.");
    } catch {
      // The status line shows the error and a retry; the note stays open.
      setClosing(false);
    }
  }

  async function cancel() {
    setClosing(true);
    try {
      // Something was already saved while typing: put the old note back.
      if (wrote.current) {
        await autosave.flush().catch(() => {});
        await onSave(initial);
      }
    } catch {
      toast.error("Não foi possível desfazer a nota agora.");
    }
    onClose();
  }

  const content = (
    <>
      <textarea
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder="Escreva uma anotação sobre este trecho..."
        aria-label="Anotação do trecho"
        rows={3}
        className="w-full resize-none rounded-md border bg-transparent p-2 text-[16px] leading-snug outline-none"
        style={{
          borderColor: theme.rule,
          color: theme.fg,
          fontFamily: "var(--font-sans)",
        }}
      />
      <div className="mt-1.5 flex items-center gap-2" style={{ fontFamily: "var(--font-sans)" }}>
        <SaveStatus
          state={autosave.state}
          onRetry={() => void autosave.flush().catch(() => {})}
          className="flex-1"
          style={{ color: theme.muted }}
        />
        <button
          type="button"
          onClick={() => void cancel()}
          disabled={closing}
          className="min-h-11 shrink-0 rounded-full px-3 text-[13px] hover:opacity-70"
        >
          Cancelar
        </button>
        <button
          type="button"
          onClick={() => void done()}
          disabled={closing}
          className="min-h-11 shrink-0 rounded-full px-4 text-[13px] font-medium"
          style={{ backgroundColor: theme.accent, color: theme.bg }}
        >
          Salvar nota
        </button>
      </div>
    </>
  );

  if (floating) {
    if (!host) return null;
    return createPortal(
      <div
        ref={rootRef}
        data-reader-action="true"
        role="dialog"
        aria-label="Anotação do trecho"
        className="fixed inset-x-3 z-[75] mx-auto max-w-[560px] rounded-[22px] border p-3 shadow-[0_24px_50px_-14px_rgba(0,0,0,.45)]"
        style={{
          bottom: kb.inset
            ? kb.inset + 8
            : "max(0.9rem, calc(env(safe-area-inset-bottom) + 0.5rem))",
          borderColor: theme.rule,
          background: theme.bg,
          color: theme.fg,
        }}
      >
        {excerpt && (
          <p
            className="mb-2 truncate px-1 text-[12.5px] italic"
            style={{ color: theme.muted, fontFamily: "var(--font-sans)" }}
          >
            Nota sobre “{excerpt}”
          </p>
        )}
        {content}
      </div>,
      host,
    );
  }

  return (
    <div
      ref={rootRef}
      data-reader-action="true"
      data-keep-visible=""
      className="relative z-10 mb-6 -mt-1 rounded-lg border p-3"
      style={{
        borderColor: theme.rule,
        background: lift ? theme.bg : undefined,
        transform: lift ? `translateY(-${lift}px)` : undefined,
        boxShadow: lift ? "0 12px 32px -12px rgba(0,0,0,.35)" : undefined,
      }}
    >
      {content}
    </div>
  );
}
