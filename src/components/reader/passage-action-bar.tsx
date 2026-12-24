/**
 * The dark bar that rises when text is selected (or a highlight tapped):
 * the passage, five highlight colours and the actions under it. Shared by
 * the EPUB reader and the PDF's original pages so both feel the same.
 *
 * Render it as a direct child of <AnimatePresence> with a `key`, so it can
 * animate out.
 */
import { motion } from "motion/react";
import { X as XIcon, type LucideIcon } from "lucide-react";

import { LumiFace } from "@/components/brand/lumi";
import type { HighlightColor } from "@/lib/annotations";
import {
  HIGHLIGHT_ACCENT,
  HIGHLIGHT_COLORS,
  HIGHLIGHT_NAME,
} from "@/components/reader/highlight-palette";

export interface PassageAction {
  icon: LucideIcon | ((props: { className?: string; strokeWidth?: number }) => React.ReactNode);
  label: string;
  on: () => void;
}

export function PassageActionBar({
  atTop,
  quoteText,
  savedColor,
  onColor,
  onClose,
  onExplain,
  actions,
}: {
  atTop: boolean;
  quoteText: string;
  /** Colour of the highlight being edited; undefined for a fresh selection. */
  savedColor?: HighlightColor;
  onColor: (color: HighlightColor) => void;
  onClose: () => void;
  /** Shows the "Explicar" pill (fresh selections). */
  onExplain?: () => void;
  actions: PassageAction[];
}) {
  const editing = savedColor !== undefined;
  const words = quoteText ? quoteText.split(/\s+/).length : 0;
  return (
    <motion.div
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
          · {editing ? "destaque salvo" : `${words} ${words === 1 ? "palavra" : "palavras"}`}
        </p>
        <button
          data-reader-action="true"
          aria-label="Fechar"
          onClick={onClose}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/10 text-white/80 active:scale-90"
        >
          <XIcon className="h-4 w-4" />
        </button>
      </div>
      <div className="mt-2 flex items-center gap-2 py-1 pl-1 max-[359px]:gap-1">
        {HIGHLIGHT_COLORS.map((color, i) => (
          <motion.button
            key={color}
            data-reader-action="true"
            onClick={() => onColor(color)}
            aria-label={
              savedColor === color
                ? `Tirar destaque ${HIGHLIGHT_NAME[color]}`
                : `Destacar em ${HIGHLIGHT_NAME[color]}`
            }
            aria-pressed={editing ? savedColor === color : undefined}
            title={savedColor === color ? "Toque de novo para tirar o destaque" : undefined}
            initial={{ scale: 0.2, opacity: 0, y: 6 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            transition={{
              type: "spring",
              stiffness: 620,
              damping: 18,
              delay: 0.06 + i * 0.04,
            }}
            whileTap={{ scale: 0.8 }}
            className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full max-[359px]:h-[30px] max-[359px]:w-[30px]"
          >
            <span
              className="block h-[28px] w-[28px] rounded-full max-[359px]:h-[24px] max-[359px]:w-[24px]"
              style={{
                backgroundColor: HIGHLIGHT_ACCENT[color],
                boxShadow:
                  savedColor === color
                    ? "0 0 0 2px #1b1b1d, 0 0 0 4px #fff"
                    : "inset 0 -2px 0 rgba(0,0,0,.12)",
              }}
            />
          </motion.button>
        ))}
        <span className="flex-1" />
        {onExplain && (
          <motion.button
            type="button"
            data-reader-action="true"
            onClick={onExplain}
            initial={{ opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.2, type: "spring", stiffness: 420, damping: 26 }}
            whileTap={{ scale: 0.94 }}
            aria-label="Explicar"
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-lilac pl-1 pr-3 text-[13px] font-semibold text-[#131313] max-[359px]:pr-1 dark:text-foreground"
          >
            <LumiFace size={28} />
            <span className="max-[359px]:sr-only">Explicar</span>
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
            <span className="w-full truncate text-center max-[359px]:text-[10px]">{a.label}</span>
          </motion.button>
        ))}
      </div>
    </motion.div>
  );
}
