import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import {
  prefersReducedMotion,
  scrollToTop,
  useScrollTucked,
} from "@/components/motion/use-scroll-chrome";
import { titleProgress } from "@/lib/scroll-direction";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** How far past the title the compact bar stays put before it starts
 * tucking away with the scroll direction. */
const SETTLE = 160;

/**
 * The big page title of a main screen (Início, Explorar, Biblioteca, Você).
 * On phones, as it scrolls under the top it eases smaller and fades, and a
 * compact title takes its place in a thin bar at the top. That bar hides
 * while reading down and returns on the first scroll up; tapping it goes
 * back to the top. Desktop keeps the plain title (the sidebar is the nav).
 */
export function LargeTitle({
  children,
  compact,
  className = "",
}: {
  children: ReactNode;
  /** Text for the compact bar (the title in a few words). */
  compact: string;
  className?: string;
}) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  // The title has fully gone under the bar.
  const [past, setPast] = useState(false);
  // Page offset where the compact bar may start tucking away.
  const [settleAt, setSettleAt] = useState(Infinity);
  const tucked = useScrollTucked(settleAt);

  useEffect(() => setMounted(true), []);

  // Shrink and fade with the scroll (phones only, and only with motion on).
  useIsoLayoutEffect(() => {
    if (!mounted) return;
    const title = titleRef.current;
    const bar = barRef.current;
    if (!title || !bar) return;
    const phone = window.matchMedia?.("(max-width: 1023px)");
    let raf = 0;
    let lastPast: boolean | null = null;
    let scale = 1;
    const update = () => {
      raf = 0;
      const barH = bar.offsetHeight;
      const r = title.getBoundingClientRect();
      // Undo our own shrink (it pivots on the bottom edge) to measure.
      const height = r.height / scale;
      const p = titleProgress({
        scrollY: window.scrollY,
        titleTop: r.bottom - height + window.scrollY,
        titleHeight: height,
        barHeight: barH,
      });
      const isPast = p >= 1;
      if (isPast !== lastPast) {
        lastPast = isPast;
        setPast(isPast);
        setSettleAt(isPast ? window.scrollY + SETTLE : Infinity);
      }
      if (p <= 0 || !phone?.matches || prefersReducedMotion()) {
        scale = 1;
        title.style.removeProperty("transform");
        title.style.removeProperty("opacity");
      } else {
        scale = 1 - 0.1 * p;
        title.style.transform = `scale(${scale})`;
        title.style.opacity = String(1 - 0.85 * p);
      }
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [mounted]);

  const shown = past;
  return (
    <>
      <h1 ref={titleRef} className={`origin-bottom-left will-change-transform ${className}`}>
        {children}
      </h1>
      {mounted &&
        createPortal(
          <div
            ref={barRef}
            aria-hidden={!shown}
            inert={!shown}
            data-shown={shown ? "" : undefined}
            data-tucked={shown && tucked ? "" : undefined}
            className="pointer-events-none fixed inset-x-0 top-0 z-30 bg-background/92 pt-[env(safe-area-inset-top)] opacity-0 backdrop-blur-md transition-[opacity,translate] duration-300 ease-[cubic-bezier(.22,1,.36,1)] data-[shown]:pointer-events-auto data-[shown]:opacity-100 data-[shown]:shadow-[0_1px_0_var(--border)] data-[tucked]:-translate-y-full lg:hidden"
          >
            <button
              type="button"
              tabIndex={shown ? 0 : -1}
              onClick={scrollToTop}
              aria-label={`${compact}. Voltar ao topo`}
              className="mx-auto flex h-12 max-w-[calc(100%-2rem)] items-center justify-center px-4"
            >
              <span className="truncate font-sans text-[16.5px] font-bold tracking-normal">
                {compact}
              </span>
            </button>
          </div>,
          document.body,
        )}
    </>
  );
}
