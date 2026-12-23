import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";

import { onceMemory, staggerDelay, staggerTotalMs } from "@/lib/motion-once";
import { prefersReducedMotion } from "@/hooks/use-count-up";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Length of one item's entrance (see `[data-stagger]` in styles.css). */
const ITEM_MS = 460;

export type StaggerProps = { "data-stagger"?: ""; style?: CSSProperties };

/**
 * A list that cascades in (40 ms apart, first 8 items) only on the first
 * visit of the session to `screen`, and only once its items are `ready`.
 * Filtering, switching tabs and coming back, or saving never replay it:
 * once the cascade is over, new items simply appear.
 *
 *   const stagger = useStaggerOnce("diario", entries !== null);
 *   items.map((x, i) => <li key={x.id} {...stagger(i)}>…</li>)
 */
export function useStaggerOnce(screen: string, ready: boolean) {
  const [playing, setPlaying] = useState(false);
  // Survives StrictMode's double effects, so the decision is made once.
  const decided = useRef<boolean | null>(null);

  useIsoLayoutEffect(() => {
    if (!ready || decided.current !== null) return;
    const mem = onceMemory();
    decided.current = mem.isFirst(screen) && !prefersReducedMotion();
    mem.mark(screen);
    if (decided.current) setPlaying(true);
  }, [ready, screen]);

  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => setPlaying(false), staggerTotalMs(ITEM_MS) + 80);
    return () => clearTimeout(t);
  }, [playing]);

  return (index: number, style?: CSSProperties): StaggerProps => {
    const d = playing ? staggerDelay(index) : null;
    if (d === null) return style ? { style } : {};
    return { "data-stagger": "", style: { ...style, animationDelay: `${d}ms` } };
  };
}
