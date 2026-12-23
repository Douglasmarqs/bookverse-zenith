/**
 * HoldButton: for actions that can't be undone (erasing a personal file,
 * deleting the account). Instead of a confirmation dialog, the person
 * holds the button until a bar fills; letting go before that cancels.
 *
 * Usage:
 *
 *   <HoldButton
 *     onConfirm={() => deleteFile()}
 *     hint="Segure para apagar. O arquivo sai da sua conta e deste aparelho."
 *   >
 *     <Trash2 /> Segure para apagar
 *   </HoldButton>
 *
 * - Pointer: press and hold. Sliding off the button or lifting the finger
 *   cancels; the bar drains back.
 * - Keyboard: hold Enter or Space (key repeat is ignored); releasing the
 *   key cancels.
 * - A short vibration when the hold starts and a stronger one when it
 *   completes (where the device supports it).
 * - The bar is driven by requestAnimationFrame, not a CSS transition, so
 *   it still fills with "reduce motion" on (the OS setting shortens CSS
 *   transitions globally); it is progress feedback, not decoration.
 * - `hint` is shown under the button and linked with aria-describedby.
 *
 * `onConfirm` may return a promise; while it runs the button shows
 * `busyLabel` and ignores new holds.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

export interface HoldButtonProps {
  /** Runs once the hold completes. */
  onConfirm: () => void | Promise<void>;
  /** Button content (icon + text). */
  children: ReactNode;
  /** How long to hold, in ms. Default 1200. */
  durationMs?: number;
  /** Explains what happens; shown under the button. */
  hint?: ReactNode;
  /** Content while `onConfirm` runs. */
  busyLabel?: ReactNode;
  disabled?: boolean;
  /** "danger" (default) fills with the destructive color. */
  tone?: "danger" | "neutral";
  className?: string;
}

export function HoldButton({
  onConfirm,
  children,
  durationMs = 1200,
  hint,
  busyLabel = "Apagando…",
  disabled = false,
  tone = "danger",
  className,
}: HoldButtonProps) {
  const hintId = useId();
  const fill = useRef<HTMLSpanElement>(null);
  const raf = useRef(0);
  const start = useRef(0);
  const progress = useRef(0);
  const holding = useRef(false);
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<"idle" | "holding" | "done">("idle");

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const paint = (p: number) => {
    progress.current = p;
    if (fill.current) fill.current.style.transform = `scaleX(${p})`;
  };

  function begin() {
    if (disabled || busy || holding.current) return;
    holding.current = true;
    setState("holding");
    navigator.vibrate?.(8);
    // Resume from where a drained bar currently is.
    start.current = performance.now() - progress.current * durationMs;
    cancelAnimationFrame(raf.current);
    const tick = (now: number) => {
      if (!holding.current) return;
      const p = Math.min(1, (now - start.current) / durationMs);
      paint(p);
      if (p >= 1) {
        holding.current = false;
        void complete();
        return;
      }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  }

  function cancel() {
    if (!holding.current) return;
    holding.current = false;
    setState("idle");
    cancelAnimationFrame(raf.current);
    // Drain back quickly (about 4x faster than it fills).
    let last = performance.now();
    const drain = (now: number) => {
      const p = Math.max(0, progress.current - ((now - last) / durationMs) * 4);
      last = now;
      paint(p);
      if (p > 0 && !holding.current) raf.current = requestAnimationFrame(drain);
    };
    raf.current = requestAnimationFrame(drain);
  }

  async function complete() {
    setState("done");
    navigator.vibrate?.([14, 40, 22]);
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
      setState("idle");
      paint(0);
    }
  }

  const danger = tone === "danger";

  return (
    <div className={cn("w-full", className)}>
      <button
        type="button"
        disabled={disabled || busy}
        aria-describedby={hint ? hintId : undefined}
        data-state={state}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          begin();
        }}
        onPointerMove={(e) => {
          // Touch pointers stay captured by the button, so "leaving" it
          // has to be checked by position.
          if (!holding.current) return;
          const r = e.currentTarget.getBoundingClientRect();
          const out =
            e.clientX < r.left - 8 ||
            e.clientX > r.right + 8 ||
            e.clientY < r.top - 8 ||
            e.clientY > r.bottom + 8;
          if (out) cancel();
        }}
        onPointerUp={cancel}
        onPointerCancel={cancel}
        onPointerLeave={cancel}
        onKeyDown={(e) => {
          if (e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          if (!e.repeat) begin();
        }}
        onKeyUp={(e) => {
          if (e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          cancel();
        }}
        onBlur={cancel}
        onContextMenu={(e) => e.preventDefault()}
        // A click alone (screen readers' double tap) never confirms.
        onClick={(e) => e.preventDefault()}
        className={cn(
          "relative isolate flex h-[52px] w-full touch-none select-none items-center justify-center gap-2 overflow-hidden rounded-full px-5 text-[15px] font-semibold transition-transform duration-150 [-webkit-touch-callout:none] disabled:opacity-70 data-[state=holding]:scale-[0.98]",
          danger
            ? "bg-destructive/10 text-destructive dark:bg-destructive/20"
            : "bg-surface-2 text-foreground",
        )}
      >
        <span
          ref={fill}
          aria-hidden
          className={cn(
            "absolute inset-0 -z-10 origin-left",
            danger ? "bg-destructive/25 dark:bg-destructive/35" : "bg-foreground/15",
          )}
          style={{ transform: "scaleX(0)" }}
        />
        <span className="relative inline-flex items-center gap-2">
          {busy ? busyLabel : children}
        </span>
      </button>
      {hint && (
        <p
          id={hintId}
          className="mt-2 text-center text-[12.5px] leading-snug text-muted-foreground"
        >
          {hint}
        </p>
      )}
      <span aria-live="polite" className="sr-only">
        {state === "holding" ? "Continue segurando" : busy ? "Apagando" : ""}
      </span>
    </div>
  );
}
