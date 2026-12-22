/**
 * Optimistic library actions.
 *
 * 1. Patches: a change (status, favorite, rating) shows on screen at once,
 *    as a patch laid over the last data from Firestore. When the write
 *    settles the patch is dropped: on success Firestore's own snapshot
 *    already carries the new value; on failure Firestore rolls its local
 *    copy back, so dropping the patch puts the old value back on screen.
 *    A sequence number per patch keeps a slow first write from erasing a
 *    newer tap.
 *
 * 2. Deferred removal with "Desfazer": a removed book is hidden at once,
 *    but the real delete only runs when the undo window closes (or when
 *    the page is hidden). Undo just cancels the timer, so nothing has to
 *    be recreated and no field (status, progress, lists, rating, dates) can
 *    be lost. If the app is closed inside the window, the delete simply
 *    never happens: the safe side.
 */
import { useSyncExternalStore } from "react";

/* -------------------------------- patches ------------------------------- */

export interface PatchEntry<P> {
  seq: number;
  patch: P;
}

export type PatchMap<P> = ReadonlyMap<string, PatchEntry<P>>;

/** Adds `patch` on top of whatever is pending for `id`. */
export function addPatch<P extends object>(
  map: PatchMap<P>,
  id: string,
  patch: P,
  seq: number,
): Map<string, PatchEntry<P>> {
  const next = new Map(map);
  const prev = map.get(id);
  next.set(id, { seq, patch: { ...(prev?.patch ?? {}), ...patch } as P });
  return next;
}

/** Drops the patch for `id`, but only if no newer change was made since. */
export function settlePatch<P>(
  map: PatchMap<P>,
  id: string,
  seq: number,
): ReadonlyMap<string, PatchEntry<P>> {
  const cur = map.get(id);
  if (!cur || cur.seq !== seq) return map;
  const next = new Map(map);
  next.delete(id);
  return next;
}

/** Items with their pending patches applied. Same array when nothing is pending. */
export function applyPatches<T extends { id: string }>(
  items: readonly T[],
  map: PatchMap<Partial<T>>,
): T[] {
  if (!map.size) return items as T[];
  return items.map((it) => {
    const p = map.get(it.id);
    return p ? { ...it, ...p.patch } : it;
  });
}

/* --------------------------- deferred removal --------------------------- */

export interface UndoQueue {
  /** Hides `id` now and runs `commit` after the undo window. */
  schedule(
    id: string,
    commit: () => Promise<void>,
    opts?: { delayMs?: number; onError?: (err: unknown) => void },
  ): void;
  /** Cancels a pending removal. True if there was one. */
  undo(id: string): boolean;
  /** Runs pending removals now (all, or just `id`). */
  flush(id?: string): Promise<void>;
  /** Ids hidden right now (waiting, or being deleted). */
  pending(): ReadonlySet<string>;
  subscribe(cb: () => void): () => void;
}

interface Timers {
  set: (fn: () => void, ms: number) => unknown;
  clear: (handle: unknown) => void;
}

const defaultTimers: Timers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

export function createUndoQueue(opts: { delayMs?: number; timers?: Timers } = {}): UndoQueue {
  const delay = opts.delayMs ?? 6000;
  const timers = opts.timers ?? defaultTimers;
  const jobs = new Map<
    string,
    {
      timer: unknown;
      commit: () => Promise<void>;
      onError?: (e: unknown) => void;
      running: boolean;
    }
  >();
  const listeners = new Set<() => void>();
  let snapshot: ReadonlySet<string> = new Set();
  const emit = () => {
    snapshot = new Set(jobs.keys());
    listeners.forEach((l) => l());
  };

  async function run(id: string) {
    const job = jobs.get(id);
    if (!job || job.running) return;
    job.running = true;
    timers.clear(job.timer);
    try {
      await job.commit();
    } catch (err) {
      job.onError?.(err);
    } finally {
      // Stays hidden until the delete has settled: on success the data
      // source no longer has it; on failure it comes back.
      if (jobs.get(id) === job) {
        jobs.delete(id);
        emit();
      }
    }
  }

  return {
    schedule(id, commit, o = {}) {
      const prev = jobs.get(id);
      if (prev?.running) return;
      if (prev) timers.clear(prev.timer);
      const timer = timers.set(() => void run(id), o.delayMs ?? delay);
      jobs.set(id, { timer, commit, onError: o.onError, running: false });
      emit();
    },
    undo(id) {
      const job = jobs.get(id);
      if (!job || job.running) return false;
      timers.clear(job.timer);
      jobs.delete(id);
      emit();
      return true;
    },
    async flush(id) {
      const ids = id ? [id] : [...jobs.keys()];
      await Promise.all(ids.map((k) => run(k)));
    },
    pending: () => snapshot,
    subscribe(cb) {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
  };
}

/** One queue for the whole app, so leaving the Biblioteca doesn't cancel it. */
export const libraryRemovals = createUndoQueue({ delayMs: 6000 });

if (typeof window !== "undefined") {
  // Closing or backgrounding the app inside the window: delete now rather
  // than leave a ghost (and if it can't finish, the book simply stays).
  window.addEventListener("pagehide", () => void libraryRemovals.flush());
}

const EMPTY: ReadonlySet<string> = new Set();

/** Ids of books whose removal is pending (hidden on screen). */
export function usePendingRemovals(queue: UndoQueue = libraryRemovals): ReadonlySet<string> {
  return useSyncExternalStore(queue.subscribe, queue.pending, () => EMPTY);
}
