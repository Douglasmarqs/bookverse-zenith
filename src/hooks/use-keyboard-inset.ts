import { useEffect, useState, type RefObject } from "react";
import { keyboardInset, revealDelta } from "@/lib/keyboard-inset";

/** What the on-screen keyboard covers right now (0 on desktop). */
function readViewport() {
  if (typeof window === "undefined") return { inset: 0, height: 0, top: 0 };
  const vv = window.visualViewport;
  if (!vv) return { inset: 0, height: window.innerHeight, top: 0 };
  return {
    inset: keyboardInset(window.innerHeight, vv.height, vv.offsetTop),
    height: vv.height,
    top: vv.offsetTop,
  };
}

function onViewportChange(cb: () => void) {
  const vv = window.visualViewport;
  let raf = 0;
  const run = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(cb);
  };
  vv?.addEventListener("resize", run);
  vv?.addEventListener("scroll", run);
  window.addEventListener("resize", run);
  return () => {
    cancelAnimationFrame(raf);
    vv?.removeEventListener("resize", run);
    vv?.removeEventListener("scroll", run);
    window.removeEventListener("resize", run);
  };
}

/**
 * Keyboard height and visible height, for sheets fixed to the bottom:
 * give them `bottom: inset` and a max height of `height` so they sit on
 * top of the keyboard instead of behind it.
 */
export function useKeyboardInset(enabled = true) {
  const [state, setState] = useState({ inset: 0, height: 0 });
  useEffect(() => {
    if (!enabled) return;
    const update = () => {
      const v = readViewport();
      setState((s) => (s.inset === v.inset && s.height === v.height ? s : v));
    };
    update();
    const off = onViewportChange(update);
    return () => {
      off();
      setState({ inset: 0, height: 0 });
    };
  }, [enabled]);
  return state;
}

const FIELD = "input, textarea, [contenteditable='true']";

function scrollParent(el: HTMLElement | null): HTMLElement | null {
  for (let n = el?.parentElement; n; n = n.parentElement) {
    const oy = getComputedStyle(n).overflowY;
    if ((oy === "auto" || oy === "scroll") && n.scrollHeight > n.clientHeight + 1) return n;
  }
  return null;
}

/** Inside a sheet or dialog fixed to the screen, page scrolling would not help. */
function inFixedLayer(el: HTMLElement): boolean {
  for (let n: HTMLElement | null = el; n; n = n.parentElement) {
    if (getComputedStyle(n).position === "fixed") return true;
  }
  return false;
}

/**
 * Keeps the focused field inside `root` above the keyboard and above our
 * own bottom bars (`bottom` px), scrolling its scroll container. A field
 * inside a `[data-keep-visible]` block keeps the whole block visible. When
 * nothing can scroll (a paginated reader page), the remaining distance is
 * returned as `lift`, for the caller to translate the field up.
 */
export function useKeepFocusedVisible(
  root: RefObject<HTMLElement | null>,
  {
    enabled = true,
    bottom = 0,
    top = 0,
  }: { enabled?: boolean; bottom?: number; top?: number } = {},
) {
  const [lift, setLift] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let timer = 0;
    let lifted = 0;
    const check = () => {
      const el = document.activeElement as HTMLElement | null;
      const box = root.current;
      if (!el || !box || !box.contains(el) || !el.matches(FIELD)) {
        if (lifted) setLift((lifted = 0));
        return;
      }
      const v = readViewport();
      // A field's buttons and status count too: mark the block with
      // data-keep-visible to keep all of it above the keyboard.
      const block = el.closest<HTMLElement>("[data-keep-visible]");
      const r = (block && box.contains(block) ? block : el).getBoundingClientRect();
      const delta = revealDelta(
        { top: r.top + lifted, bottom: r.bottom + lifted },
        { top: v.top + top, bottom: v.top + v.height - bottom },
      );
      // The nearest scrolling box, or the page itself (regular pages
      // scroll the document; the reader locks it and nothing moves).
      const sc =
        scrollParent(el) ??
        (inFixedLayer(el) ? null : (document.scrollingElement as HTMLElement | null));
      let rest = delta;
      if (sc && delta !== 0) {
        const before = sc.scrollTop;
        sc.scrollTop = before + delta;
        rest = delta - (sc.scrollTop - before);
      }
      const next = Math.max(0, Math.round(rest));
      if (next !== lifted) setLift((lifted = next));
    };
    const onFocus = () => {
      check();
      // The keyboard slides in over ~250 ms; check again once it is up.
      window.clearTimeout(timer);
      timer = window.setTimeout(check, 320);
    };
    const onBlur = () => {
      window.setTimeout(() => {
        const el = document.activeElement;
        if (!el || !root.current?.contains(el)) {
          if (lifted) setLift((lifted = 0));
        }
      }, 0);
    };
    const node = root.current;
    node?.addEventListener("focusin", onFocus);
    node?.addEventListener("focusout", onBlur);
    const off = onViewportChange(check);
    return () => {
      window.clearTimeout(timer);
      node?.removeEventListener("focusin", onFocus);
      node?.removeEventListener("focusout", onBlur);
      off();
    };
  }, [root, enabled, bottom, top]);
  return lift;
}
