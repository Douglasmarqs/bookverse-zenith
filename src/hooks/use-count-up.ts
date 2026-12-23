import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

import { countUpAt } from "@/lib/motion-once";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  } catch {
    return false;
  }
}

/**
 * Counts from 0 up to `value` once per visit: the first time `ready` is
 * true (and, with `target`, once that element is on screen). After that
 * any change (a save, a filter, fresh data) shows the new value at once,
 * so the count never replays. Reduced motion: the final value, no count.
 *
 * Use it in small leaf components (a number, a bar), since it re-renders
 * its caller on every frame while counting (under a second).
 */
export function useCountUp(
  value: number,
  {
    ready = true,
    duration = 900,
    decimals = 0,
    delay = 0,
    target,
  }: {
    ready?: boolean;
    duration?: number;
    decimals?: number;
    delay?: number;
    target?: RefObject<Element | null>;
  } = {},
): number {
  const [shown, setShown] = useState(0);
  // "idle" until the first count starts; "done" afterwards for good.
  const phase = useRef<"idle" | "counting" | "done">("idle");
  const latest = useRef(value);
  latest.current = value;

  // After the one count: follow the value directly.
  useIsoLayoutEffect(() => {
    if (phase.current === "done") setShown(value);
  }, [value]);

  useIsoLayoutEffect(() => {
    if (phase.current !== "idle" || !ready) return;
    if (prefersReducedMotion() || duration <= 0) {
      phase.current = "done";
      setShown(value);
      return;
    }
    phase.current = "counting";
    let raf = 0;
    let io: IntersectionObserver | undefined;
    let cancelled = false;
    const run = () => {
      const start = performance.now() + delay;
      const step = (now: number) => {
        if (cancelled) return;
        const to = latest.current;
        const v = countUpAt(0, to, now - start, duration, decimals);
        setShown(v);
        if (now - start < duration) raf = requestAnimationFrame(step);
        else {
          phase.current = "done";
          setShown(latest.current);
        }
      };
      raf = requestAnimationFrame(step);
    };
    const el = target?.current;
    if (el && typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            io?.disconnect();
            run();
          }
        },
        { threshold: 0.2 },
      );
      io.observe(el);
    } else run();
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      io?.disconnect();
      // Interrupted (screen left, or StrictMode's test unmount): the next
      // mount starts over; a finished count never does.
      if (phase.current === "counting") phase.current = "idle";
    };
    // `value` changes while counting are picked up through `latest`.
  }, [ready]);

  return shown;
}
