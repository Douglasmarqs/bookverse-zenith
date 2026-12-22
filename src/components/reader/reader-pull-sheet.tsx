import {
  AnimatePresence,
  LayoutGroup,
  animate,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useTransform,
  type MotionValue,
  type Variants,
} from "motion/react";
import {
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Headphones,
  Undo2,
  List,
  Minus,
  NotebookPen,
  Plus,
  SlidersHorizontal,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { Lumi, LumiFace } from "@/components/brand/lumi";
import { humanize } from "@/lib/chapter-title";
import type { ReaderSettings, ReaderTheme, TurnStyle } from "@/lib/reader-store";
import { backdropClose } from "@/lib/backdrop";
import { useKeyboardInset } from "@/hooks/use-keyboard-inset";
import {
  SHEET_SPRING_EASE,
  decideSheetRelease,
  releaseVelocity,
  rubberBand,
  type DragSample,
} from "@/lib/sheet-drag";

type Chrome = {
  card: string;
  surface2: string;
  ink: string;
  muted: string;
  line: string;
  lilac: string;
};

const TURNS: { value: TurnStyle | "rolagem"; label: string }[] = [
  { value: "folha", label: "Folha" },
  { value: "deslizar", label: "Deslizar" },
  { value: "esmaecer", label: "Esmaecer" },
  { value: "instantaneo", label: "Direto" },
  { value: "rolagem", label: "Rolagem" },
];

const THEMES: { value: ReaderTheme; bg: string; fg: string; label: string }[] = [
  { value: "light", bg: "#FFFFFF", fg: "#1B1B1B", label: "Branco" },
  { value: "paper", bg: "#F7F3EA", fg: "#2A2620", label: "Papel" },
  { value: "sepia", bg: "#F5ECD9", fg: "#3B2F22", label: "Sépia" },
  { value: "gray", bg: "#3A3A3D", fg: "#E8E6E1", label: "Cinza" },
  { value: "dark", bg: "#111113", fg: "#D9D6CF", label: "Escuro" },
  { value: "amoled", bg: "#000000", fg: "#E6E3DC", label: "Preto" },
];

export type PullSheetAsk = "resumo" | "pagina" | "personagens" | "palavras" | { free: string };

const QUICK: { id: Exclude<PullSheetAsk, { free: string }>; label: string }[] = [
  { id: "resumo", label: "Resumir o capítulo até aqui" },
  { id: "pagina", label: "Explicar esta página" },
  { id: "personagens", label: "Quem é quem (sem spoilers)" },
  { id: "palavras", label: "Palavras difíceis daqui" },
];

const HINT_KEY = "bookverse:reader:pull-hint-seen";

/* The sheet's sections arrive one after another as it rises. */
const LIST: Variants = {
  hidden: { transition: { staggerChildren: 0.025, staggerDirection: -1 } },
  show: { transition: { staggerChildren: 0.055, delayChildren: 0.06 } },
};
const ITEM: Variants = {
  hidden: { opacity: 0, y: 22, scale: 0.97 },
  show: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { type: "spring", stiffness: 420, damping: 30 },
  },
};
const CHIPS: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.04, delayChildren: 0.12 } },
};
const CHIP: Variants = {
  hidden: { opacity: 0, y: 10, scale: 0.9 },
  show: { opacity: 1, y: 0, scale: 1, transition: { type: "spring", stiffness: 520, damping: 28 } },
};

/**
 * A grab handle at the bottom of the page. Pull it up (or tap it) for a
 * quick sheet: ask Lumi about what you're reading, switch how pages turn,
 * and adjust size/theme without leaving the page.
 */
export function ReaderPullSheet({
  hidden,
  hintBlocked = false,
  chrome,
  pageMuted,
  accent,
  settings,
  onChange,
  onAsk,
  onToc,
  onListen,
  onMore,
  onNotes,
  where,
  openSignal = 0,
  pullOut,
}: {
  /** Hide the handle (controls card or another panel is up). */
  hidden: boolean;
  /** Another first-run tip is on screen; ours waits for it. */
  hintBlocked?: boolean;
  chrome: Chrome;
  pageMuted: string;
  accent: string;
  settings: ReaderSettings;
  onChange: (patch: Partial<ReaderSettings>) => void;
  onAsk: (ask: PullSheetAsk) => void;
  onToc: () => void;
  onListen: () => void;
  onMore: () => void;
  onNotes: () => void;
  /** Where the reader is — and a bar to jump anywhere in the book. */
  where: Where;
  /** Bumped by the reader to open the sheet (e.g. tapping the resume card). */
  openSignal?: number;
  /** Mirrors how far the sheet is up (0–1), so the page can recede. */
  pullOut?: MotionValue<number>;
}) {
  /** Mounted (pulling, open or closing). */
  const [open, setOpen] = useState(false);
  /** Content has cascaded in (past ~a third of the pull). */
  const [shown, setShown] = useState(false);
  /** Pulled far enough that letting go opens it — Lumi cheers. */
  const [armed, setArmed] = useState(false);
  /** Fully open and resting. */
  const [settled, setSettled] = useState(false);
  const reduce = useReducedMotion();
  // With the keyboard up (asking Lumi), the sheet sits on top of it.
  const kb = useKeyboardInset(open);
  const [text, setText] = useState("");
  const [hint, setHint] = useState(false);

  // The sheet's position is one number that follows the finger: 0 = open,
  // its height = hidden below the screen.
  const y = useMotionValue(2000);
  const sheetRef = useRef<HTMLDivElement>(null);
  const heightRef = useRef(620);
  const pull = useRef<{
    from: "handle" | "sheet";
    startY: number;
    lastY: number;
    lastT: number;
    v: number;
    moved: boolean;
  } | null>(null);
  const progress = useTransform(y, (v) =>
    Math.max(0, Math.min(1, 1 - v / Math.max(1, heightRef.current))),
  );
  const lumiY = useTransform(progress, [0, 1], [46, 0]);
  const lumiScale = useTransform(progress, [0, 0.55, 1], [0.35, 1.15, 1]);
  const lumiRotate = useTransform(progress, [0, 1], [-30, 0]);
  const sheetScale = useTransform(progress, [0, 1], [0.94, 1]);
  // The content trails the sheet's edge a little, so it feels layered.
  const contentY = useTransform(progress, [0, 1], [56, 0]);
  const glowScale = useTransform(progress, [0, 1], [0.2, 1]);
  // Bright while travelling, gone at rest.
  const glowOpacity = useTransform(progress, [0, 0.35, 0.8, 1], [0, 0.95, 0.55, 0]);
  useMotionValueEvent(progress, "change", (p) => {
    pullOut?.set(p);
    if (p > 0.32 && !shown) setShown(true);
    const isArmed = p > 0.3;
    if (pull.current?.from === "handle" && isArmed !== armed) {
      setArmed(isArmed);
      if (isArmed) navigator.vibrate?.(8);
    }
  });

  useEffect(() => {
    if (!openSignal) return;
    pull.current = null;
    setOpen(true);
  }, [openSignal]);

  useEffect(() => {
    if (hintBlocked || hidden) return;
    try {
      if (!localStorage.getItem(HINT_KEY)) {
        const t = setTimeout(() => setHint(true), 2500);
        return () => clearTimeout(t);
      }
    } catch {
      /* private mode: no hint */
    }
  }, [hintBlocked, hidden]);
  useEffect(() => {
    if (!hint) return;
    const t = setTimeout(() => dismissHint(), 6000);
    return () => clearTimeout(t);
  }, [hint]);
  function dismissHint() {
    setHint(false);
    try {
      localStorage.setItem(HINT_KEY, "1");
    } catch {
      /* ignore */
    }
  }

  function settleOpen(velocity = 0, springBack = false) {
    setShown(true);
    setArmed(false);
    void animate(
      y,
      0,
      reduce
        ? { duration: 0.15 }
        : springBack
          ? // A short pull down: back up with the design system's spring curve.
            { duration: 0.42, ease: [...SHEET_SPRING_EASE] }
          : { type: "spring", stiffness: 300, damping: 27, mass: 0.95, velocity },
    ).then(() => setSettled(true));
  }
  function close(velocity = 0) {
    setSettled(false);
    setShown(false);
    setArmed(false);
    void animate(
      y,
      heightRef.current + 40,
      reduce
        ? { duration: 0.12 }
        : { type: "spring", stiffness: 380, damping: 38, velocity, restDelta: 2, delay: 0.05 },
    ).then(() => {
      // Land exactly at rest, so the page behind is back to its full size.
      y.set(heightRef.current + 40);
      pullOut?.set(0);
      setOpen(false);
    });
  }

  // Measure once mounted; start just below the screen (or where the finger is).
  useLayoutEffect(() => {
    if (!open || !sheetRef.current) return;
    heightRef.current = sheetRef.current.offsetHeight;
    const g = pull.current;
    if (g?.from === "handle") y.set(Math.max(0, heightRef.current - (g.startY - g.lastY)));
    else {
      y.set(heightRef.current);
      settleOpen();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  /** Finger tracking shared by the handle (pull up) and the grabber (pull down). */
  function track(from: "handle" | "sheet", e: React.PointerEvent) {
    const now = performance.now();
    pull.current = { from, startY: e.clientY, lastY: e.clientY, lastT: now, v: 0, moved: false };
    const samples: DragSample[] = [{ y: e.clientY, t: now }];
    const H = () => heightRef.current;
    const move = (ev: PointerEvent) => {
      const g = pull.current;
      if (!g) return;
      const t = performance.now();
      g.v = (ev.clientY - g.lastY) / Math.max(1, t - g.lastT); // px/ms, + = down
      g.lastY = ev.clientY;
      g.lastT = t;
      samples.push({ y: ev.clientY, t });
      if (samples.length > 12) samples.shift();
      const dy = ev.clientY - g.startY;
      if (Math.abs(dy) > 6) g.moved = true;
      // Handle: the sheet rises with the finger. Sheet: it follows down.
      const base = g.from === "handle" ? H() + dy : dy;
      // Past the top it resists like a rubber band.
      y.set(rubberBand(base));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      const g = pull.current;
      pull.current = null;
      if (!g) return;
      const v = releaseVelocity(samples, performance.now()); // px/ms, + = down
      const vel = v * 1000; // px/s
      if (g.from === "handle") {
        const pulled = (H() - y.get()) / H();
        if (!g.moved || pulled > 0.28 || v < -0.45) settleOpen(vel);
        else close(vel);
      } else {
        // Same rule as every sheet (lib/sheet-drag): far enough or flicked.
        if (decideSheetRelease({ offset: y.get(), velocity: v, height: H() }) === "close")
          close(vel);
        else settleOpen(vel, true);
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }

  const turn: TurnStyle | "rolagem" =
    settings.mode === "scroll"
      ? "rolagem"
      : (settings.turnStyle ?? (settings.pageTurn === false ? "instantaneo" : "folha"));

  const ask = (a: PullSheetAsk) => {
    close();
    setText("");
    onAsk(a);
  };

  return (
    <>
      {/* Handle */}
      <AnimatePresence>
        {!hidden && !open && (
          <motion.div
            data-reader-action="true"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.25 }}
            className="absolute bottom-[calc(max(1.1rem,env(safe-area-inset-bottom))+1.85rem)] left-1/2 z-[25] -translate-x-1/2 lg:bottom-[3.4rem]"
          >
            <AnimatePresence>
              {hint && !hintBlocked && (
                <motion.p
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="pointer-events-none absolute bottom-full left-1/2 mb-2 -translate-x-1/2 whitespace-nowrap rounded-full px-3 py-1.5 text-[12px] font-semibold shadow-lg"
                  style={{
                    background: chrome.ink,
                    color: chrome.card,
                    fontFamily: "var(--font-sans)",
                  }}
                >
                  Puxe para cima: Lumi e ajustes
                </motion.p>
              )}
            </AnimatePresence>
            <button
              type="button"
              aria-label="Abrir Lumi e ajustes de leitura"
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.preventDefault();
                dismissHint();
                track("handle", e);
                setOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setOpen(true);
                }
              }}
              className="group grid h-9 w-[96px] touch-none place-items-center"
            >
              <motion.span
                animate={hint ? { y: [0, -4, 0] } : { y: 0 }}
                transition={hint ? { repeat: Infinity, duration: 1.2 } : undefined}
                className="block h-[5px] w-10 rounded-full opacity-45 transition-opacity group-hover:opacity-80"
                style={{ background: pageMuted }}
              />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Sheet — follows the finger, springs open or away on release. */}
      {open && (
        <>
          <motion.div
            data-reader-action="true"
            className="fixed inset-0 z-[55] bg-black/25"
            style={{ opacity: progress }}
            {...backdropClose(() => close())}
          />
          <motion.div
            ref={sheetRef}
            data-reader-action="true"
            // The press that opened the sheet (on the handle) must not
            // "click" whatever rose under the finger: only clicks whose
            // press started inside the sheet count.
            onPointerDownCapture={(e) => {
              e.currentTarget.dataset.pressed = "1";
            }}
            onClickCapture={(e) => {
              const el = e.currentTarget;
              const pressed = el.dataset.pressed === "1" || e.detail === 0;
              delete el.dataset.pressed;
              if (!pressed) {
                e.preventDefault();
                e.stopPropagation();
              }
            }}
            role="dialog"
            aria-label="Lumi e ajustes de leitura"
            style={{
              y,
              scaleX: sheetScale,
              ...(kb.inset ? { bottom: kb.inset, maxHeight: Math.max(240, kb.height - 12) } : null),
              background: chrome.card,
              color: chrome.ink,
              fontFamily: "var(--font-sans)",
              boxShadow: `0 -20px 60px -20px rgba(0,0,0,.4), inset 0 1px 0 ${chrome.line}`,
            }}
            className="fixed inset-x-0 bottom-0 z-[56] mx-auto flex max-h-[min(88dvh,720px)] w-full max-w-[560px] origin-bottom flex-col rounded-t-[30px] will-change-transform"
          >
            {/* Lumi peeks over the edge while you pull, and cheers when
                letting go would open it. */}
            <motion.div
              aria-hidden
              className="pointer-events-none absolute -top-[54px] right-7"
              style={{ y: lumiY, scale: lumiScale, rotate: lumiRotate, originY: 1 }}
            >
              <motion.div
                animate={armed || settled ? { y: [0, -7, 0] } : { y: 0 }}
                transition={
                  armed || settled
                    ? {
                        duration: 0.5,
                        ease: "easeOut",
                        repeat: settled ? 0 : Infinity,
                        repeatDelay: 0.25,
                      }
                    : { duration: 0.2 }
                }
              >
                <Lumi pose={armed || settled ? "hello" : "idle"} size={64} shadow={false} />
              </motion.div>
            </motion.div>
            {/* A thin light runs along the sheet's top edge as you pull,
                and fades once it has settled. */}
            <motion.span
              aria-hidden
              className="pointer-events-none absolute inset-x-12 top-0 h-[2px] rounded-full"
              style={{
                scaleX: glowScale,
                opacity: glowOpacity,
                background: `linear-gradient(90deg, transparent, ${accent}, transparent)`,
              }}
            />

            <div
              className="flex shrink-0 cursor-grab touch-none justify-center pb-1 pt-2.5 active:cursor-grabbing"
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                track("sheet", e);
              }}
            >
              <span className="h-[5px] w-10 rounded-full" style={{ background: chrome.line }} />
            </div>

            <motion.div
              variants={LIST}
              initial={reduce ? false : "hidden"}
              animate={shown || reduce ? "show" : "hidden"}
              style={{ y: contentY }}
              className="no-scrollbar min-h-0 space-y-2.5 overflow-y-auto overscroll-contain px-3.5 pb-[max(0.9rem,env(safe-area-inset-bottom))]"
            >
              {/* Where you are */}
              <motion.div variants={ITEM}>
                <WhereCard where={where} chrome={chrome} accent={accent} />
              </motion.div>

              {/* Lumi: one line to ask, quick asks slide sideways */}
              <motion.div
                variants={ITEM}
                className="relative overflow-hidden rounded-[22px] py-2"
                style={{ background: chrome.lilac }}
              >
                {!reduce && (
                  <motion.span
                    aria-hidden
                    initial={{ x: "-120%" }}
                    animate={{ x: "220%" }}
                    transition={{ duration: 1.1, delay: 0.35, ease: [0.4, 0, 0.2, 1] }}
                    className="pointer-events-none absolute inset-y-0 left-0 w-1/2 -skew-x-12"
                    style={{
                      background:
                        "linear-gradient(90deg, transparent, rgba(255,255,255,.5), transparent)",
                    }}
                  />
                )}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (text.trim()) ask({ free: text.trim() });
                  }}
                  className="relative mx-2 flex items-center gap-2 rounded-full py-1 pl-1.5 pr-1"
                  style={{ background: chrome.card }}
                >
                  <motion.span
                    initial={reduce ? false : { scale: 0.4, rotate: -25 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={{ type: "spring", stiffness: 380, damping: 12, delay: 0.15 }}
                    className="inline-flex shrink-0"
                  >
                    <LumiFace size={30} />
                  </motion.span>
                  <input
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="Pergunte à Lumi sobre o livro…"
                    aria-label="Pergunte à Lumi"
                    enterKeyHint="send"
                    className="min-w-0 flex-1 bg-transparent py-1.5 text-[16px] outline-none"
                    style={{ color: chrome.ink }}
                  />
                  <button
                    type="submit"
                    aria-label="Enviar à Lumi"
                    disabled={!text.trim()}
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-white transition-opacity disabled:opacity-40"
                    style={{ background: accent }}
                  >
                    <ArrowUp className="h-[17px] w-[17px]" strokeWidth={2.4} />
                  </button>
                </form>
                <motion.div
                  variants={CHIPS}
                  className="no-scrollbar relative mt-2 flex gap-1.5 overflow-x-auto px-2"
                >
                  {QUICK.map((q) => (
                    <motion.button
                      key={q.id}
                      variants={CHIP}
                      whileTap={{ scale: 0.94 }}
                      type="button"
                      onClick={() => ask(q.id)}
                      className="shrink-0 whitespace-nowrap rounded-full px-3 py-[7px] text-[12.5px] font-semibold"
                      style={{ background: chrome.card, color: chrome.ink }}
                    >
                      {q.label}
                    </motion.button>
                  ))}
                </motion.div>
              </motion.div>

              {/* Turn style — one segmented row */}
              <motion.div variants={ITEM}>
                <LayoutGroup id="turn-style">
                  <div
                    className="flex rounded-[15px] p-[3px]"
                    style={{ background: chrome.surface2 }}
                    role="radiogroup"
                    aria-label="Como virar a página"
                  >
                    {TURNS.map((t) => {
                      const on = turn === t.value;
                      return (
                        <button
                          key={t.value}
                          type="button"
                          role="radio"
                          aria-checked={on}
                          onClick={() =>
                            t.value === "rolagem"
                              ? onChange({ mode: "scroll" })
                              : onChange({
                                  mode: "paginated",
                                  turnStyle: t.value,
                                  pageTurn: t.value !== "instantaneo",
                                })
                          }
                          className="relative h-9 min-w-0 flex-auto truncate rounded-[12px] px-1 text-[12px] font-bold transition-colors duration-200 min-[380px]:text-[12.5px]"
                          style={{ color: on ? "#fff" : chrome.ink }}
                        >
                          {on && (
                            <motion.span
                              layoutId="turn-on"
                              transition={{ type: "spring", stiffness: 520, damping: 34 }}
                              className="absolute inset-0 rounded-[12px]"
                              style={{ background: accent }}
                            />
                          )}
                          <span className="relative">{t.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </LayoutGroup>
              </motion.div>

              {/* Size + theme */}
              <motion.div variants={ITEM} className="flex items-center gap-2.5">
                <div
                  className="flex h-10 shrink-0 items-center rounded-full"
                  style={{ background: chrome.surface2 }}
                >
                  <button
                    type="button"
                    aria-label="Diminuir letra"
                    onClick={() => onChange({ fontSize: Math.max(13, settings.fontSize - 1) })}
                    className="grid h-10 w-9 place-items-center"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="w-6 text-center text-[13px] font-bold tabular-nums">
                    {settings.fontSize}
                  </span>
                  <button
                    type="button"
                    aria-label="Aumentar letra"
                    onClick={() => onChange({ fontSize: Math.min(32, settings.fontSize + 1) })}
                    className="grid h-10 w-9 place-items-center"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
                <div className="no-scrollbar -my-1.5 flex min-w-0 flex-1 justify-between gap-1.5 overflow-x-auto px-1 py-1.5">
                  {THEMES.map((t) => {
                    const on = settings.theme === t.value;
                    return (
                      <motion.button
                        key={t.value}
                        whileTap={{ scale: 0.86 }}
                        type="button"
                        aria-label={`Tema ${t.label}`}
                        aria-pressed={on}
                        onClick={() => onChange({ theme: t.value })}
                        className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[11px] font-bold"
                        style={{
                          background: t.bg,
                          color: t.fg,
                          boxShadow: on
                            ? `0 0 0 2px ${chrome.card}, 0 0 0 4px ${accent}`
                            : `inset 0 0 0 1px ${chrome.line}`,
                        }}
                      >
                        Aa
                      </motion.button>
                    );
                  })}
                </div>
              </motion.div>

              {/* Shortcuts */}
              <motion.div variants={ITEM} className="grid grid-cols-4 gap-1.5">
                {(
                  [
                    [List, "Sumário", onToc],
                    [Headphones, "Ouvir", onListen],
                    [NotebookPen, "Notas", onNotes],
                    [SlidersHorizontal, "Ajustes", onMore],
                  ] as const
                ).map(([Icon, label, fn]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => {
                      close();
                      fn();
                    }}
                    className="flex h-[50px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-[14px] text-[11.5px] font-semibold transition-transform active:scale-95 min-[370px]:h-11 min-[370px]:flex-row min-[370px]:gap-1.5 min-[370px]:text-[12px]"
                    style={{ background: chrome.surface2 }}
                  >
                    <Icon className="h-4 w-4 shrink-0" /> {label}
                  </button>
                ))}
              </motion.div>
            </motion.div>
          </motion.div>
        </>
      )}
    </>
  );
}

export interface Where {
  progress: number;
  chapterIndex: number;
  chapterCount: number;
  chapterLabel: (i: number) => string;
  chapterTitle: string;
  pageLabel: string;
  timeLeft: string;
  /** Share of the book each chapter takes (by words) and where it starts. */
  weights: number[];
  starts: number[];
  titles: string[];
  onSeek: (fraction: number) => void;
  /** "Back to where you were" after a jump, when there is one. */
  backLabel: string | null;
  onBack: () => void;
}

/**
 * Where you are, and the whole book as a bar of chapters at their real
 * size. Drag (or tap) anywhere: a bubble follows your finger with the
 * chapter you'd land in, starts of chapters pull the thumb like magnets,
 * and after a jump "Voltar" takes you back to where you were.
 */
function WhereCard({ where, chrome, accent }: { where: Where; chrome: Chrome; accent: string }) {
  const n = Math.max(1, where.chapterCount);
  const [scrub, setScrub] = useState<number | null>(null);
  const rail = useRef<HTMLDivElement>(null);
  const lastIdx = useRef(-1);
  const value = scrub ?? where.progress;
  const idxAt = (v: number) => {
    let i = n - 1;
    while (i > 0 && (where.starts[i] ?? 0) > v) i--;
    return i;
  };
  const idx = scrub === null ? where.chapterIndex : idxAt(value);
  const pct = Math.round(value * 100);
  const R = 17;
  const C = 2 * Math.PI * R;

  const fromX = (clientX: number) => {
    const r = rail.current?.getBoundingClientRect();
    if (!r) return value;
    let v = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
    // Chapter starts are magnetic.
    for (const st of where.starts) {
      if (Math.abs(v - st) * r.width < 9) {
        v = st;
        break;
      }
    }
    return v;
  };
  const move = (v: number) => {
    setScrub(v);
    const i = idxAt(v);
    if (lastIdx.current !== -1 && i !== lastIdx.current) navigator.vibrate?.(4);
    lastIdx.current = i;
  };
  const commit = (v: number | null) => {
    lastIdx.current = -1;
    setScrub(null);
    if (v !== null && Math.abs(v - where.progress) > 0.0005) where.onSeek(v);
  };
  const goChapter = (i: number) => {
    const t = Math.max(0, Math.min(n - 1, i));
    where.onSeek(where.starts[t] ?? 0);
  };

  const dense = n > 60;
  const gap = n <= 24 ? 3 : n <= 60 ? 1.5 : 0;
  const railW = rail.current?.clientWidth ?? 300;
  const bubbleX = Math.max(78, Math.min(railW - 78, value * railW));
  const title = humanize(where.chapterTitle);

  return (
    <div className="rounded-[22px] px-3 pb-2 pt-3" style={{ background: chrome.surface2 }}>
      <div className="flex items-center gap-2.5">
        <span className="relative grid h-[44px] w-[44px] shrink-0 place-items-center">
          <svg width="44" height="44" viewBox="0 0 44 44" className="absolute inset-0 -rotate-90">
            <circle cx="22" cy="22" r={R} fill="none" stroke={chrome.line} strokeWidth="4.5" />
            <circle
              cx="22"
              cy="22"
              r={R}
              fill="none"
              stroke={accent}
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeDasharray={C}
              strokeDashoffset={C * (1 - value)}
              style={{
                transition:
                  scrub === null ? "stroke-dashoffset 600ms cubic-bezier(.16,1,.3,1)" : "none",
              }}
            />
          </svg>
          <span className="relative text-[11.5px] font-bold tabular-nums">{pct}%</span>
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14.5px] font-bold leading-tight">
            {where.chapterLabel(where.chapterIndex)}
            {title ? (
              <span className="font-semibold" style={{ color: chrome.muted }}>
                {" "}
                · {title}
              </span>
            ) : null}
          </p>
          <p
            className="mt-0.5 truncate text-[12px] font-semibold leading-tight"
            style={{ color: chrome.muted }}
          >
            {where.pageLabel} · {where.timeLeft}
          </p>
        </div>
        <div className="flex shrink-0 gap-1">
          <button
            type="button"
            aria-label="Capítulo anterior"
            disabled={where.chapterIndex === 0}
            onClick={() => goChapter(where.chapterIndex - 1)}
            className="grid h-9 w-9 place-items-center rounded-full transition-transform active:scale-90 disabled:opacity-30"
            style={{ background: chrome.card }}
          >
            <ChevronLeft className="h-[18px] w-[18px]" />
          </button>
          <button
            type="button"
            aria-label="Próximo capítulo"
            disabled={where.chapterIndex >= n - 1}
            onClick={() => goChapter(where.chapterIndex + 1)}
            className="grid h-9 w-9 place-items-center rounded-full transition-transform active:scale-90 disabled:opacity-30"
            style={{ background: chrome.card }}
          >
            <ChevronRight className="h-[18px] w-[18px]" />
          </button>
        </div>
      </div>

      {/* The book, chapter by chapter */}
      <div className="relative mt-1.5 select-none">
        <AnimatePresence>
          {scrub !== null && (
            <motion.div
              initial={{ opacity: 0, y: 8, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.94, transition: { duration: 0.15 } }}
              transition={{ type: "spring", stiffness: 520, damping: 32 }}
              className="pointer-events-none absolute bottom-[calc(100%+4px)] z-10 w-[156px] -translate-x-1/2 rounded-[14px] px-3 py-2 shadow-xl"
              style={{ left: bubbleX, background: chrome.ink, color: chrome.card }}
            >
              <p className="flex items-baseline justify-between gap-2 text-[13px] font-bold">
                <span>{where.chapterLabel(idx)}</span>
                <span className="tabular-nums opacity-70">{pct}%</span>
              </p>
              <p className="truncate text-[11.5px] opacity-75">
                {humanize(where.titles[idx] ?? "") || "—"}
              </p>
            </motion.div>
          )}
        </AnimatePresence>
        <div
          ref={rail}
          role="slider"
          tabIndex={0}
          aria-label="Ir para outra parte do livro"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          aria-valuetext={`${pct}%, ${where.chapterLabel(idx)}`}
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            move(fromX(e.clientX));
          }}
          onPointerMove={(e) => {
            if (scrub === null) return;
            move(fromX(e.clientX));
          }}
          onPointerUp={(e) => commit(fromX(e.clientX))}
          onPointerCancel={() => commit(null)}
          onKeyDown={(e) => {
            const step = e.key === "ArrowRight" ? 0.01 : e.key === "ArrowLeft" ? -0.01 : 0;
            if (e.key === "PageDown") return goChapter(where.chapterIndex + 1);
            if (e.key === "PageUp") return goChapter(where.chapterIndex - 1);
            if (step) {
              e.preventDefault();
              where.onSeek(Math.max(0, Math.min(1, where.progress + step)));
            }
          }}
          className="relative mx-[13px] h-8 cursor-pointer touch-none outline-none"
        >
          <div className="absolute inset-x-0 top-1/2 flex h-[10px] -translate-y-1/2 items-center">
            {dense ? (
              <div
                className="relative h-[6px] w-full overflow-hidden rounded-full"
                style={{ background: chrome.line }}
              >
                <div
                  className="absolute inset-y-0 left-0 rounded-full"
                  style={{ width: `${value * 100}%`, background: accent }}
                />
              </div>
            ) : (
              where.weights.map((w, i) => {
                const st = where.starts[i] ?? 0;
                const fill = Math.max(0, Math.min(1, (value - st) / (w || 1)));
                const here = i === idx;
                return (
                  <span
                    key={i}
                    className="relative block overflow-hidden rounded-full transition-[height] duration-200"
                    style={{
                      flex: `${w} 1 0`,
                      marginRight: i < n - 1 ? gap : 0,
                      height: here ? 10 : 6,
                      background: chrome.line,
                      minWidth: 2,
                    }}
                  >
                    <span
                      className="absolute inset-y-0 left-0"
                      style={{
                        width: `${fill * 100}%`,
                        background: accent,
                        opacity: here ? 1 : 0.85,
                      }}
                    />
                  </span>
                );
              })
            )}
          </div>
          <span
            className="pointer-events-none absolute top-1/2 grid h-[24px] w-[24px] place-items-center rounded-full bg-white transition-transform duration-150"
            style={{
              left: `${value * 100}%`,
              boxShadow: `0 0 0 3px ${accent}, 0 6px 16px -4px rgba(0,0,0,.35)`,
              transform: `translate(-50%, -50%) scale(${scrub === null ? 1 : 1.2})`,
            }}
          >
            <span className="h-2 w-2 rounded-full" style={{ background: accent }} />
          </span>
        </div>
      </div>

      {/* After a jump: a way back, only while there is one. */}
      <AnimatePresence initial={false}>
        {where.backLabel && (
          <motion.div
            key="back"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ type: "spring", stiffness: 480, damping: 38 }}
            className="overflow-hidden"
          >
            <button
              type="button"
              onClick={where.onBack}
              className="mb-0.5 mt-1 flex h-8 max-w-full items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[12px] font-bold text-white transition-transform active:scale-95"
              style={{ background: accent }}
            >
              <Undo2 className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Voltar para {where.backLabel}</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
