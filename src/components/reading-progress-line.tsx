import { useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { scrollProgress } from "@/lib/scroll-progress";

/**
 * A 2 px line at the top of long pages (long conversations, terms) that
 * fills as you read. Light: one passive scroll listener, one rAF, and it
 * only changes a transform, so it never re-renders React. Hidden on pages
 * too short to need it. Follows the window, or `target` if given.
 */
export function ReadingProgressLine({
  target,
  className = "",
  color = "var(--gold)",
  label = "Progresso da leitura desta página",
}: {
  target?: RefObject<HTMLElement | null>;
  className?: string;
  color?: string;
  label?: string;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  // Portal to <body>: pages sit in transformed wrappers, which would pin a
  // fixed line to the wrapper instead of the screen.
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => setHost(document.body), []);

  useEffect(() => {
    if (!host) return;
    const el = target?.current ?? null;
    const scroller: HTMLElement | Window = el ?? window;
    let raf = 0;
    const update = () => {
      raf = 0;
      const doc = document.documentElement;
      const p = el
        ? scrollProgress(el.scrollTop, el.scrollHeight, el.clientHeight)
        : scrollProgress(window.scrollY, doc.scrollHeight, window.innerHeight);
      if (wrap.current) wrap.current.style.opacity = p === null ? "0" : "1";
      if (bar.current) bar.current.style.transform = `scaleX(${p ?? 0})`;
      wrap.current?.setAttribute("aria-valuenow", String(Math.round((p ?? 0) * 100)));
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    scroller.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    // Content that loads later (more comments) changes the length.
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(schedule) : null;
    ro?.observe(el ?? document.body);
    return () => {
      cancelAnimationFrame(raf);
      scroller.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      ro?.disconnect();
    };
  }, [target, host]);

  if (!host) return null;
  return createPortal(
    <div
      ref={wrap}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      className={`pointer-events-none fixed inset-x-0 top-[env(safe-area-inset-top)] z-[45] h-[2px] opacity-0 transition-opacity duration-300 ${className}`}
    >
      <div
        ref={bar}
        className="h-full origin-left"
        style={{ background: color, transform: "scaleX(0)" }}
      />
    </div>,
    host,
  );
}
