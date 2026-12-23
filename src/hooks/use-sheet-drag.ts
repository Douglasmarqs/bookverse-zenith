import { animate, useMotionValue, useReducedMotion, type MotionValue } from "motion/react";
import { useCallback, useEffect, useRef } from "react";
import {
  SHEET_SPRING_EASE,
  decideSheetRelease,
  releaseVelocity,
  rubberBand,
  type DragSample,
} from "@/lib/sheet-drag";

/**
 * Drag-to-close for the app's bottom sheets (motion.div based).
 *
 *   const drag = useSheetDrag(onClose);
 *   <motion.div ref={drag.sheetRef} style={{ y: drag.y }} {...drag.presence}>
 *     <div {...drag.handleProps}>grabber</div>
 *
 * Pull down past a share of the sheet, or flick it, and it closes (the
 * exit animation carries on from where the finger left it). A short pull
 * springs back with the design system's spring curve. Pulling up resists.
 * With reduced motion the sheet fades instead of sliding.
 */
export function useSheetDrag(onClose: () => void, { enabled = true } = {}) {
  const y = useMotionValue(0);
  const reduce = useReducedMotion() ?? false;
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const cleanup = useRef<(() => void) | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => () => cleanup.current?.(), []);

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (!enabled || e.button !== 0) return;
      const target = e.target as HTMLElement;
      if (target.closest("button, a, input, textarea, select, [role=switch], [data-no-drag]"))
        return;
      cleanup.current?.();
      y.stop();
      const startY = e.clientY;
      const cur = y.get();
      const base = typeof cur === "number" ? cur : 0;
      const samples: DragSample[] = [{ y: e.clientY, t: performance.now() }];
      const move = (ev: PointerEvent) => {
        samples.push({ y: ev.clientY, t: performance.now() });
        if (samples.length > 12) samples.shift();
        y.set(rubberBand(base + ev.clientY - startY));
      };
      const end = (cancelled: boolean) => {
        cleanup.current?.();
        const offset = y.get();
        const velocity = cancelled ? 0 : releaseVelocity(samples, performance.now());
        const height = sheetRef.current?.offsetHeight ?? 480;
        if (!cancelled && decideSheetRelease({ offset, velocity, height }) === "close") {
          navigator.vibrate?.(6);
          closeRef.current();
          return;
        }
        if (reduce) y.set(0);
        else void animate(y, 0, { duration: 0.42, ease: [...SHEET_SPRING_EASE] });
      };
      const up = () => end(false);
      const cancel = () => end(true);
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", cancel);
      cleanup.current = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", cancel);
        cleanup.current = null;
      };
    },
    [enabled, reduce, y],
  );

  return {
    y: y as MotionValue<number>,
    sheetRef,
    reduce,
    /** Spread on the grab zone (grabber + header). */
    handleProps: {
      onPointerDown,
      style: { touchAction: "none" } as React.CSSProperties,
    },
    /** initial/animate/exit/transition for the sheet itself. */
    presence: reduce
      ? {
          initial: { opacity: 0 },
          animate: { opacity: 1 },
          exit: { opacity: 0 },
          transition: { duration: 0.15 },
        }
      : {
          initial: { y: "100%" },
          animate: { y: 0 },
          exit: { y: "100%" },
          transition: { type: "spring" as const, stiffness: 380, damping: 36 },
        },
  };
}
