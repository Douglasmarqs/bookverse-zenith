import { useLayoutEffect, useRef, type RefObject } from "react";

/** Same spring-like curve as the Segmented control's pill. */
const SPRING = "cubic-bezier(.34,1.4,.64,1)";

export interface PillBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * One indicator element that slides between the items of a nav with a CSS
 * transform — it runs on the compositor, so it stays smooth while the new
 * page is still mounting (a JS spring stuttered exactly then).
 *
 * Item positions are measured only when the nav's size changes (never
 * during a navigation); moving to a new item just writes a transform. The
 * first placement and resizes don't animate.
 *
 * `measure(item, nav)` maps an item element (`[data-pill-item]` children,
 * in order) to the pill's box inside `nav`.
 */
export function useSlidingPill(
  nav: RefObject<HTMLElement | null>,
  pill: RefObject<HTMLElement | null>,
  active: number,
  measure: (item: HTMLElement) => PillBox,
  durationMs = 420,
) {
  const boxes = useRef<PillBox[]>([]);
  const placed = useRef(false);
  const activeRef = useRef(active);
  const measureRef = useRef(measure);
  measureRef.current = measure;

  const apply = (animate: boolean) => {
    const el = pill.current;
    if (!el) return;
    const box = boxes.current[activeRef.current];
    if (!box) {
      el.style.opacity = "0";
      return;
    }
    el.style.transition = animate
      ? `transform ${durationMs}ms ${SPRING}, opacity 160ms ease`
      : "none";
    el.style.width = `${box.w}px`;
    el.style.height = `${box.h}px`;
    el.style.transform = `translate3d(${box.x}px, ${box.y}px, 0)`;
    el.style.opacity = "1";
  };

  // Measure on mount and whenever the nav changes size.
  useLayoutEffect(() => {
    const root = nav.current;
    if (!root) return;
    const read = () => {
      const items = Array.from(root.querySelectorAll<HTMLElement>("[data-pill-item]"));
      boxes.current = items.map((item) => measureRef.current(item));
      apply(false);
      placed.current = true;
    };
    read();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => read());
    ro.observe(root);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nav, pill]);

  // Slide to the new item (no layout read: positions are cached).
  useLayoutEffect(() => {
    if (activeRef.current === active && placed.current) return;
    activeRef.current = active;
    apply(placed.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
}
