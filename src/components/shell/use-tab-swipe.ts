import { useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

import { haptic } from "@/components/motion/interactive";
import { DISCOVER_SEARCH, MEMBER_NAV } from "@/lib/nav";
import { classifySwipe, neighbourTab, startsAtEdge } from "@/lib/tab-swipe";

const TABS = MEMBER_NAV.map((i) => i.to);

/** Controls and areas that own sideways gestures themselves. */
const OWN_GESTURES = [
  "input",
  "textarea",
  "select",
  "[contenteditable]",
  "[role=slider]",
  "[role=dialog]",
  "[role=menu]",
  "[draggable=true]",
  "[data-no-swipe]",
  ".vt-dock",
].join(",");

/** Is the touch inside something that scrolls or drags sideways? */
function ownsSideways(target: EventTarget | null): boolean {
  let el = target instanceof Element ? target : null;
  if (!el) return true;
  if (el.closest(OWN_GESTURES)) return true;
  for (; el && el !== document.body; el = el.parentElement) {
    const cs = getComputedStyle(el);
    // Rails, carousels, chip rows: anything that can scroll horizontally.
    if (/(auto|scroll)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1) return true;
    // Custom drags (Motion's drag="x" sets this) handle their own swipes.
    if (cs.touchAction === "pan-y" || cs.touchAction === "none") return true;
  }
  return false;
}

/** A sheet, dialog or menu is open over the page. */
function overlayOpen(): boolean {
  return !!document.querySelector('[aria-modal="true"], [role="dialog"], [role="menu"]');
}

/**
 * Phones: a clear sideways swipe on one of the four main screens moves to
 * the neighbouring tab (Início ⇄ Explorar ⇄ Biblioteca ⇄ Você). Strict on
 * purpose: long (70 px), clearly horizontal (|dx| > 2·|dy|), quick, not from
 * the screen edges (iOS "back" lives there), not while the page scrolled,
 * and never over rails, fields, sliders, dialogs or anything draggable.
 */
export function useTabSwipe(pathname: string) {
  const navigate = useNavigate();
  useEffect(() => {
    const index = TABS.indexOf(pathname as (typeof TABS)[number]);
    if (index < 0) return;
    const phone = window.matchMedia?.("(max-width: 1023px) and (pointer: coarse)");
    if (!phone?.matches) return;

    let start: { x: number; y: number; t: number; sy: number } | null = null;
    const onStart = (e: TouchEvent) => {
      start = null;
      const t = e.touches[0];
      if (!t || e.touches.length !== 1) return;
      if (startsAtEdge(t.clientX, window.innerWidth)) return;
      if (overlayOpen() || ownsSideways(e.target)) return;
      start = { x: t.clientX, y: t.clientY, t: performance.now(), sy: window.scrollY };
    };
    const onMove = (e: TouchEvent) => {
      if (e.touches.length !== 1) start = null;
    };
    const onCancel = () => {
      start = null;
    };
    const onEnd = (e: TouchEvent) => {
      const s = start;
      start = null;
      const t = e.changedTouches[0];
      if (!s || !t) return;
      // The page moved: it was a scroll, however it ended.
      if (Math.abs(window.scrollY - s.sy) > 8) return;
      if (window.getSelection()?.toString()) return;
      const dir = classifySwipe({
        x0: s.x,
        y0: s.y,
        x1: t.clientX,
        y1: t.clientY,
        ms: performance.now() - s.t,
        width: window.innerWidth,
      });
      if (!dir) return;
      const to = neighbourTab(TABS, index, dir);
      if (!to) return;
      haptic(6);
      void navigate({ to, search: to === "/descobrir" ? DISCOVER_SEARCH : undefined });
    };
    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: true });
    document.addEventListener("touchend", onEnd, { passive: true });
    document.addEventListener("touchcancel", onCancel, { passive: true });
    return () => {
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
      document.removeEventListener("touchcancel", onCancel);
    };
  }, [pathname, navigate]);
}
