import { useEffect, useRef, type MouseEvent, type PointerEvent } from "react";

/**
 * Press-and-hold on a control that also has a normal tap. After `ms` of
 * holding still the callback runs; the click that follows the release is
 * then swallowed (`consumeClick`), so the plain tap keeps doing its own job.
 * Moving the finger more than `slop` px (a scroll) cancels it.
 */
export function useLongPress(onLongPress: () => void, { ms = 450, slop = 10 } = {}) {
  const timer = useRef<number | null>(null);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);
  const cb = useRef(onLongPress);
  cb.current = onLongPress;

  const clear = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    origin.current = null;
  };
  useEffect(() => clear, []);

  return {
    handlers: {
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        if (e.button !== 0 || !e.isPrimary) return;
        clear();
        fired.current = false;
        origin.current = { x: e.clientX, y: e.clientY };
        timer.current = window.setTimeout(() => {
          timer.current = null;
          origin.current = null;
          fired.current = true;
          cb.current();
        }, ms);
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => {
        const o = origin.current;
        if (o && Math.hypot(e.clientX - o.x, e.clientY - o.y) > slop) clear();
      },
      onPointerUp: clear,
      onPointerCancel: clear,
      onPointerLeave: clear,
      // Android/desktop would open the link's own context menu.
      onContextMenu: (e: MouseEvent<HTMLElement>) => {
        if (fired.current || timer.current !== null) e.preventDefault();
      },
    },
    /** True (once) when the current click is the end of a long press. */
    consumeClick(): boolean {
      if (!fired.current) return false;
      fired.current = false;
      return true;
    },
  };
}
