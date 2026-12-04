import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect } from "react";

import { LumiFace } from "@/components/brand/lumi";

export interface ChapterToastData {
  /** Changes on every new chapter so the toast replays. */
  key: number;
  label: string;
  title: string;
  /** "12 min" — how long this chapter takes. */
  minutes: string;
}

const HOLD_MS = 2800;

/**
 * A quick "new chapter" note at the top of the page: Lumi pops in with a
 * little hop, the chapter's name slides past and it all floats away on its
 * own (or with a tap). It never covers the text for long and never needs
 * closing.
 */
export function ChapterToast({
  data,
  onDone,
  chrome,
  accent,
}: {
  data: ChapterToastData | null;
  onDone: () => void;
  chrome: { card: string; ink: string; muted: string; line: string; surface2: string };
  accent: string;
}) {
  const reduce = useReducedMotion();
  useEffect(() => {
    if (!data) return;
    const t = setTimeout(onDone, HOLD_MS);
    return () => clearTimeout(t);
  }, [data, onDone]);

  return (
    <AnimatePresence>
      {data && (
        <motion.button
          key={data.key}
          type="button"
          data-reader-action="true"
          onClick={onDone}
          aria-live="polite"
          aria-label={`${data.label}: ${data.title}. Toque para fechar.`}
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: -36, scale: 0.9 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={
            reduce
              ? { opacity: 0 }
              : {
                  opacity: 0,
                  y: -24,
                  scale: 0.94,
                  transition: { duration: 0.28, ease: [0.5, 0, 0.75, 0] },
                }
          }
          transition={{ type: "spring", stiffness: 420, damping: 30 }}
          className="fixed inset-x-0 top-[calc(env(safe-area-inset-top)+0.55rem)] z-[39] mx-auto flex w-max max-w-[calc(100vw-2rem)] items-center gap-2.5 overflow-hidden rounded-full py-1.5 pl-1.5 pr-4 text-left"
          style={{
            background: chrome.card,
            color: chrome.ink,
            fontFamily: "var(--font-sans)",
            boxShadow: `0 16px 40px -16px rgba(0,0,0,.4), inset 0 0 0 1px ${chrome.line}`,
          }}
        >
          <motion.span
            className="relative grid h-9 w-9 shrink-0 place-items-center rounded-full"
            style={{ background: chrome.surface2 }}
            initial={reduce ? false : { scale: 0.3, rotate: -30 }}
            animate={
              reduce ? undefined : { scale: [0.3, 1.18, 1], rotate: [-30, 12, 0], y: [0, -5, 0] }
            }
            transition={{ duration: 0.7, delay: 0.12, times: [0, 0.55, 1], ease: "easeOut" }}
          >
            <LumiFace size={28} />
          </motion.span>
          <span className="min-w-0">
            <motion.span
              className="block truncate text-[13.5px] font-bold leading-tight"
              initial={reduce ? false : { opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.18, duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            >
              {data.label}
              <span className="font-semibold" style={{ color: chrome.muted }}>
                {" "}
                · {data.minutes}
              </span>
            </motion.span>
            {data.title && (
              <motion.span
                className="block max-w-[60vw] truncate text-[12px] font-semibold leading-tight"
                style={{ color: chrome.muted }}
                initial={reduce ? false : { opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.28, duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              >
                {data.title}
              </motion.span>
            )}
          </span>
          {/* Time left before it floats away. */}
          <motion.span
            aria-hidden
            className="absolute bottom-0 left-0 h-[2px] origin-left"
            style={{ width: "100%", background: accent, opacity: 0.7 }}
            initial={{ scaleX: 1 }}
            animate={{ scaleX: 0 }}
            transition={{ duration: HOLD_MS / 1000, ease: "linear" }}
          />
        </motion.button>
      )}
    </AnimatePresence>
  );
}
