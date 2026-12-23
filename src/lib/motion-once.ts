/**
 * Small rules for entrance motion that must not repeat: numbers that count
 * up once per visit, and lists that cascade in only on the first visit of
 * the session to each screen. Pure functions (tested in
 * motion-once.test.ts) plus a tiny session memory.
 */

/** Entrance curve, cubic-bezier(.22, 1, .36, 1) approximated by an ease-out quart. */
export function easeOutQuart(k: number): number {
  const t = Math.min(1, Math.max(0, k));
  return 1 - Math.pow(1 - t, 4);
}

/**
 * The value shown `elapsed` ms into a count from `from` to `to` lasting
 * `duration` ms. Integers stay integers while counting (no "12.4 dias");
 * pass `decimals` for ratios (rings and bars).
 */
export function countUpAt(
  from: number,
  to: number,
  elapsed: number,
  duration: number,
  decimals = 0,
): number {
  if (!Number.isFinite(to)) return 0;
  if (!Number.isFinite(from) || duration <= 0 || elapsed >= duration) return to;
  if (elapsed <= 0) return from;
  const raw = from + (to - from) * easeOutQuart(elapsed / duration);
  const f = Math.pow(10, decimals);
  const rounded = Math.round(raw * f) / f;
  // Never overshoot the target on the way there.
  return to >= from ? Math.min(to, rounded) : Math.max(to, rounded);
}

/** Lists cascade in with this step between items… */
export const STAGGER_STEP_MS = 40;
/** …and only the first few move; the rest are simply there. */
export const STAGGER_MAX_ITEMS = 8;

/**
 * Delay (ms) for item `index` of a cascading list, or null when that item
 * should not animate at all (beyond the first few).
 */
export function staggerDelay(
  index: number,
  step = STAGGER_STEP_MS,
  max = STAGGER_MAX_ITEMS,
): number | null {
  if (!Number.isInteger(index) || index < 0 || index >= max) return null;
  return index * step;
}

/** How long a whole cascade takes, so it can be switched off afterwards. */
export function staggerTotalMs(
  itemMs: number,
  step = STAGGER_STEP_MS,
  max = STAGGER_MAX_ITEMS,
): number {
  return itemMs + (max - 1) * step;
}

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const PREFIX = "bookverse:seen-once:";

/**
 * Remembers which screens already played their entrance in this session.
 * Backed by sessionStorage when it works, and always by memory (private
 * windows and blocked storage still get "only once").
 */
export function createOnceMemory(store?: KeyValueStore | null) {
  const mem = new Set<string>();
  const read = (key: string): boolean => {
    if (mem.has(key)) return true;
    try {
      return store?.getItem(PREFIX + key) === "1";
    } catch {
      return false;
    }
  };
  return {
    /** True until `mark(key)` was called in this session. */
    isFirst(key: string): boolean {
      return !read(key);
    },
    mark(key: string): void {
      mem.add(key);
      try {
        store?.setItem(PREFIX + key, "1");
      } catch {
        // storage unavailable: memory keeps it for this tab
      }
    },
  };
}

function sessionStore(): KeyValueStore | null {
  try {
    return typeof window !== "undefined" ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

let shared: ReturnType<typeof createOnceMemory> | null = null;
/** The app-wide memory (one per tab). */
export function onceMemory() {
  shared ??= createOnceMemory(sessionStore());
  return shared;
}
