import { describe, expect, it, vi } from "vitest";

import { addPatch, applyPatches, createUndoQueue, settlePatch } from "./library-optimistic";

type Book = { id: string; status: string; favorite?: boolean };

describe("patches", () => {
  const books: Book[] = [
    { id: "a", status: "lendo" },
    { id: "b", status: "quero-ler" },
  ];

  it("shows a change at once and keeps the array when nothing is pending", () => {
    expect(applyPatches(books, new Map())).toBe(books);
    const m = addPatch(new Map(), "b", { status: "concluido" }, 1);
    expect(applyPatches(books, m)).toEqual([
      { id: "a", status: "lendo" },
      { id: "b", status: "concluido" },
    ]);
  });

  it("merges patches on the same book", () => {
    let m = addPatch<Partial<Book>>(new Map(), "a", { status: "concluido" }, 1);
    m = addPatch(m, "a", { favorite: true }, 2);
    expect(applyPatches(books, m)[0]).toEqual({ id: "a", status: "concluido", favorite: true });
  });

  it("a slow older write doesn't erase a newer tap", () => {
    let m = addPatch(new Map(), "a", { status: "concluido" }, 1);
    m = addPatch(m, "a", { status: "quero-ler" }, 2);
    const afterOld = settlePatch(m, "a", 1);
    expect(applyPatches(books, afterOld)[0]!.status).toBe("quero-ler");
    const afterNew = settlePatch(afterOld, "a", 2);
    expect(afterNew.size).toBe(0);
    expect(applyPatches(books, afterNew)[0]!.status).toBe("lendo");
  });
});

describe("undo queue", () => {
  function setup() {
    vi.useFakeTimers();
    const timers = {
      set: (fn: () => void, ms: number) => setTimeout(fn, ms),
      clear: (h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>),
    };
    return createUndoQueue({ delayMs: 6000, timers });
  }

  it("hides at once and deletes only after the window", async () => {
    const q = setup();
    const commit = vi.fn(async () => {});
    q.schedule("x", commit);
    expect(q.pending().has("x")).toBe(true);
    await vi.advanceTimersByTimeAsync(5999);
    expect(commit).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(commit).toHaveBeenCalledTimes(1);
    expect(q.pending().has("x")).toBe(false);
    vi.useRealTimers();
  });

  it("undo cancels the delete and shows the book again", async () => {
    const q = setup();
    const commit = vi.fn(async () => {});
    const seen: boolean[] = [];
    q.subscribe(() => seen.push(q.pending().has("x")));
    q.schedule("x", commit);
    expect(q.undo("x")).toBe(true);
    await vi.advanceTimersByTimeAsync(10000);
    expect(commit).not.toHaveBeenCalled();
    expect(seen).toEqual([true, false]);
    expect(q.undo("x")).toBe(false);
    vi.useRealTimers();
  });

  it("a failed delete brings the book back and reports it", async () => {
    const q = setup();
    const onError = vi.fn();
    q.schedule(
      "x",
      async () => {
        throw new Error("offline");
      },
      { onError },
    );
    await vi.advanceTimersByTimeAsync(6000);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(q.pending().has("x")).toBe(false);
    vi.useRealTimers();
  });

  it("stays hidden while the delete is running, and undo can't interrupt it", async () => {
    const q = setup();
    let finish!: () => void;
    q.schedule("x", () => new Promise<void>((r) => (finish = r)));
    const flushing = q.flush("x");
    expect(q.pending().has("x")).toBe(true);
    expect(q.undo("x")).toBe(false);
    finish();
    await flushing;
    expect(q.pending().has("x")).toBe(false);
    vi.useRealTimers();
  });

  it("flush runs everything pending now (page hidden)", async () => {
    const q = setup();
    const a = vi.fn(async () => {});
    const b = vi.fn(async () => {});
    q.schedule("a", a);
    q.schedule("b", b);
    await q.flush();
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(10000);
    expect(a).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});
