import { useSyncExternalStore } from "react";

import {
  initialScrollDirection,
  nextScrollDirection,
  type ScrollDirectionState,
} from "@/lib/scroll-direction";

/**
 * One passive scroll listener for every bar that tucks itself away while
 * reading down the page (TopBar, the compact title on the main screens).
 * Reads once per frame; components only re-render when their own answer
 * changes.
 */

let state: ScrollDirectionState = initialScrollDirection();
let wide = false;
let raf = 0;
const listeners = new Set<() => void>();
let wideQuery: MediaQueryList | null = null;

function emit() {
  for (const l of listeners) l();
}

function read() {
  raf = 0;
  const maxY = document.documentElement.scrollHeight - window.innerHeight;
  state = nextScrollDirection(state, window.scrollY, { maxY });
  emit();
}

function onScroll() {
  if (!raf) raf = requestAnimationFrame(read);
}

function onWide() {
  wide = !!wideQuery?.matches;
  emit();
}

function subscribe(cb: () => void) {
  if (!listeners.size) {
    state = initialScrollDirection(window.scrollY);
    window.addEventListener("scroll", onScroll, { passive: true });
    wideQuery = window.matchMedia?.("(min-width: 1024px)") ?? null;
    wide = !!wideQuery?.matches;
    wideQuery?.addEventListener("change", onWide);
  }
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
    if (listeners.size) return;
    window.removeEventListener("scroll", onScroll);
    wideQuery?.removeEventListener("change", onWide);
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  };
}

/**
 * True while the person is scrolling down (after 12 px in that direction)
 * and the page is past `revealAbove`. Always false on desktop (lg), where
 * the bars stay put.
 */
export function useScrollTucked(revealAbove = 0): boolean {
  return useSyncExternalStore(
    subscribe,
    () => !wide && state.hidden && state.y > revealAbove,
    () => false,
  );
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

/** Back to the top: smooth, or instant for people who asked for less motion. */
export function scrollToTop() {
  window.scrollTo({ top: 0, left: 0, behavior: prefersReducedMotion() ? "instant" : "smooth" });
}
