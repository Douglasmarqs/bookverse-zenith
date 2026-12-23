/**
 * Back/forward must land where the person left the list, even when the list
 * arrives a moment later (the library from the database, Explorar's search
 * results from the network). The router restores the offset right after the
 * page renders, but a page that is still short at that instant can't reach
 * it and ends near the top. This keeps the remembered offset for every
 * history entry and, after a back/forward, scrolls there as soon as the
 * page is tall enough: until it gets there, the person touches the screen,
 * or a couple of seconds pass.
 */

const GIVE_UP_MS = 2500;

/**
 * One check of the restore loop. Waits until the whole target is reachable
 * (one jump, not a crawl as the list grows); on the last check settles for
 * the closest reachable offset.
 */
export function restoreStep(
  target: number,
  y: number,
  maxY: number,
  last = false,
): { scrollTo: number | null; done: boolean } {
  if (Math.abs(y - target) <= 2) return { scrollTo: null, done: true };
  if (maxY >= target - 2) return { scrollTo: target, done: true };
  if (!last) return { scrollTo: null, done: false };
  const reachable = Math.max(0, Math.min(target, maxY));
  return { scrollTo: Math.abs(reachable - y) > 2 ? reachable : null, done: true };
}

let installed = false;

function entryKey(): string | null {
  const s = window.history.state as { __TSR_key?: string; key?: string } | null;
  return s?.__TSR_key ?? s?.key ?? null;
}

export function installScrollKeeper() {
  if (installed || typeof window === "undefined") return;
  installed = true;

  const offsets = new Map<string, number>();
  let saveRaf = 0;
  let restoring: (() => void) | null = null;

  window.addEventListener(
    "scroll",
    () => {
      if (saveRaf || restoring) return;
      saveRaf = requestAnimationFrame(() => {
        saveRaf = 0;
        const key = entryKey();
        if (key) offsets.set(key, window.scrollY);
      });
    },
    { passive: true },
  );

  window.addEventListener("popstate", () => {
    restoring?.();
    const key = entryKey();
    const target = key ? offsets.get(key) : undefined;
    if (!target) return;

    const started = performance.now();
    let raf = 0;
    const stop = () => {
      cancelAnimationFrame(raf);
      for (const ev of ["touchstart", "wheel", "keydown", "pointerdown"] as const)
        window.removeEventListener(ev, stop, true);
      if (restoring === stop) restoring = null;
    };
    restoring = stop;
    for (const ev of ["touchstart", "wheel", "keydown", "pointerdown"] as const)
      window.addEventListener(ev, stop, { capture: true, passive: true });

    const tick = () => {
      const maxY = document.documentElement.scrollHeight - window.innerHeight;
      const last = performance.now() - started > GIVE_UP_MS;
      const step = restoreStep(target, window.scrollY, maxY, last);
      if (step.scrollTo !== null)
        window.scrollTo({ top: step.scrollTo, left: 0, behavior: "instant" });
      if (step.done) {
        if (key) offsets.set(key, window.scrollY);
        return stop();
      }
      raf = requestAnimationFrame(tick);
    };
    // Let the router render the page and do its own restore first.
    raf = requestAnimationFrame(() => (raf = requestAnimationFrame(tick)));
  });
}
