/**
 * "Segure para excluir": a grave action that needs a deliberate press.
 * The fill grows while the finger (or Space/Enter) stays down; letting go
 * early empties it and nothing happens. With reduced motion the fill does
 * not move: it only fades in over the same time.
 *
 * Local to Ajustes on purpose. A shared hold button is being built in
 * src/components/ui/hold-button.tsx; this one can be swapped for it later.
 */
import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";

export const HOLD_MS = 1800;

export function HoldToDelete({
  onConfirm,
  busy,
  disabled,
  label = "Segure para excluir",
  holdingLabel = "Continue segurando",
  busyLabel = "Excluindo",
  describedBy,
}: {
  onConfirm: () => void;
  busy: boolean;
  disabled?: boolean;
  label?: string;
  holdingLabel?: string;
  busyLabel?: string;
  describedBy?: string;
}) {
  const [holding, setHolding] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reduced = useReducedMotion();

  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setHolding(false);
  };
  const start = () => {
    if (busy || disabled || timer.current) return;
    setHolding(true);
    timer.current = setTimeout(() => {
      timer.current = null;
      setHolding(false);
      if (typeof navigator !== "undefined") navigator.vibrate?.(30);
      onConfirm();
    }, HOLD_MS);
  };
  useEffect(() => stop, []);

  return (
    <button
      type="button"
      disabled={busy || disabled}
      aria-describedby={describedBy}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        start();
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      onKeyDown={(e) => {
        if ((e.key === " " || e.key === "Enter") && !e.repeat) {
          e.preventDefault();
          start();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === " " || e.key === "Enter") stop();
      }}
      onBlur={stop}
      onContextMenu={(e) => e.preventDefault()}
      className="group relative inline-flex h-12 w-full touch-none select-none items-center justify-center overflow-hidden rounded-full bg-transparent text-[14.5px] font-semibold text-destructive ring-1 ring-inset ring-destructive/60 disabled:opacity-70"
      data-holding={holding ? "1" : undefined}
    >
      <Label busy={busy} text={busy ? busyLabel : holding ? holdingLabel : label} />
      {/* The filled layer: same label in white, revealed from the left. */}
      <span
        aria-hidden
        className="absolute inset-0 flex items-center justify-center bg-[#c4281e] text-white"
        style={fillStyle(holding || busy, holding, reduced)}
      >
        <Label busy={busy} text={busy ? busyLabel : holding ? holdingLabel : label} />
      </span>
    </button>
  );
}

/** Full motion: the fill sweeps from the left. Reduced: it only fades in. */
function fillStyle(full: boolean, holding: boolean, reduced: boolean) {
  const time = holding ? `${HOLD_MS}ms linear` : "220ms cubic-bezier(.22, 1, .36, 1)";
  return reduced
    ? { clipPath: "inset(0 0 0 0)", opacity: full ? 1 : 0, transition: `opacity ${time}` }
    : { clipPath: full ? "inset(0 0 0 0)" : "inset(0 100% 0 0)", transition: `clip-path ${time}` };
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  return reduced;
}

function Label({ busy, text }: { busy: boolean; text: string }) {
  return (
    <span className="relative inline-flex items-center gap-2">
      {busy && <Loader2 className="h-4 w-4 animate-spin" />}
      {text}
    </span>
  );
}
