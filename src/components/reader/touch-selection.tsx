/**
 * Text selection for touch screens in page mode, done by the reader itself.
 *
 * The book's pages are CSS columns scrolled sideways. The system selection
 * on iPhone gets lost in that layout: a long press on the first line of a
 * page (a paragraph continued from the previous page) shows the loupe but
 * selects nothing, and dragging a handle jumps into hidden columns and gets
 * stuck. So in page mode on touch screens the text isn't natively
 * selectable; instead:
 *
 *  - Hold ~0.4 s anywhere on the text → that word is selected (and keep the
 *    finger down and drag to extend, like the system does).
 *  - Two handles adjust the selection, snapping word by word, and they can
 *    only reach text on the page you're looking at.
 *  - When the finger lifts, `onSelect` gets the range (the reader shows its
 *    action bar); when the reader closes the bar (`open` goes false), the
 *    selection fades away.
 *
 * Hit-testing is done against the characters' own boxes, so it works the
 * same in every browser regardless of `user-select`.
 */
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

type Point = { p: HTMLElement; i: number };
type Rect = { left: number; top: number; width: number; height: number };

const HOLD_MS = 420;
const MOVE_TOLERANCE = 10;

/* ── Paragraph text maps ──────────────────────────────────────────────── */

interface TextMap {
  nodes: { node: Text; start: number; len: number }[];
  total: number;
  text: string;
}
const maps = new WeakMap<HTMLElement, TextMap>();

function textMap(p: HTMLElement): TextMap {
  const cached = maps.get(p);
  const live = p.textContent ?? "";
  if (cached && cached.text === live) return cached;
  const nodes: TextMap["nodes"] = [];
  const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
  let start = 0;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const len = (n as Text).data.length;
    nodes.push({ node: n as Text, start, len });
    start += len;
  }
  const map = { nodes, total: start, text: live };
  maps.set(p, map);
  return map;
}

function locate(map: TextMap, i: number): { node: Text; offset: number } | null {
  if (!map.nodes.length) return null;
  const idx = Math.max(0, Math.min(map.total, i));
  for (const n of map.nodes) {
    if (idx <= n.start + n.len) return { node: n.node, offset: idx - n.start };
  }
  const last = map.nodes[map.nodes.length - 1]!;
  return { node: last.node, offset: last.len };
}

const scratch = typeof document !== "undefined" ? document.createRange() : null;

function charRect(map: TextMap, i: number): DOMRect | null {
  if (!scratch || i < 0 || i >= map.total) return null;
  const a = locate(map, i);
  const b = locate(map, i + 1);
  if (!a || !b) return null;
  try {
    scratch.setStart(a.node, a.offset);
    scratch.setEnd(b.node, b.offset);
  } catch {
    return null;
  }
  const rs = scratch.getClientRects();
  return rs.length ? rs[0]! : null;
}

function paraIndex(p: HTMLElement): number {
  return Number(p.dataset.paragraphIndex ?? 0);
}

function before(a: Point, b: Point): boolean {
  const pa = paraIndex(a.p);
  const pb = paraIndex(b.p);
  return pa < pb || (pa === pb && a.i < b.i);
}

/* ── Words ───────────────────────────────────────────────────────────── */

const WORD = /[\p{L}\p{N}’'-]/u;
function wordBounds(text: string, i: number): [number, number] {
  let s = Math.max(0, Math.min(text.length - 1, i));
  if (!WORD.test(text[s] ?? "") && s > 0 && WORD.test(text[s - 1] ?? "")) s -= 1;
  if (!WORD.test(text[s] ?? "")) return [i, Math.min(text.length, i + 1)];
  let e = s;
  while (s > 0 && WORD.test(text[s - 1]!)) s--;
  while (e < text.length && WORD.test(text[e]!)) e++;
  return [s, e];
}

/* ── Hit testing ─────────────────────────────────────────────────────── */

function paragraphAt(root: HTMLElement, x: number, y: number, bounds: DOMRect) {
  for (const el of document.elementsFromPoint(x, y)) {
    const p = el.closest<HTMLElement>("[data-paragraph-index]");
    if (p && root.contains(p)) return p;
  }
  // Between lines or paragraphs: the nearest paragraph on this page.
  let best: HTMLElement | null = null;
  let bestD = Infinity;
  for (const p of root.querySelectorAll<HTMLElement>("[data-paragraph-index]")) {
    for (const r of p.getClientRects()) {
      if (r.right < bounds.left || r.left > bounds.right || r.width === 0) continue;
      const dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
      const dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
      const d = dy * 3 + dx;
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
  }
  return best;
}

/** The caret position (before character i) nearest to the point, on this page. */
function caretAt(root: HTMLElement, x: number, y: number, bounds: DOMRect): Point | null {
  const cx = Math.max(bounds.left + 1, Math.min(bounds.right - 1, x));
  const cy = Math.max(bounds.top + 1, Math.min(bounds.bottom - 1, y));
  const p = paragraphAt(root, cx, cy, bounds);
  if (!p) return null;
  const map = textMap(p);
  if (!map.total) return null;
  const score = (i: number) => {
    const r = charRect(map, i);
    if (!r || (r.width === 0 && r.height === 0)) return Infinity;
    if (r.right < bounds.left || r.left > bounds.right) return Infinity;
    const dy = cy < r.top ? r.top - cy : cy > r.bottom ? cy - r.bottom : 0;
    const dx = cx < r.left ? r.left - cx : cx > r.right ? cx - r.right : 0;
    return dy * 1000 + dx;
  };
  const step = 10;
  let best = -1;
  let bestS = Infinity;
  for (let i = 0; i < map.total; i += step) {
    const s = score(i);
    if (s < bestS) {
      bestS = s;
      best = i;
    }
  }
  if (best < 0) return null;
  for (let i = Math.max(0, best - step); i < Math.min(map.total, best + step); i++) {
    const s = score(i);
    if (s < bestS) {
      bestS = s;
      best = i;
    }
  }
  const r = charRect(map, best);
  if (r && cx > r.left + r.width / 2) best += 1;
  return { p, i: Math.min(map.total, best) };
}

function snap(pt: Point, side: "start" | "end"): Point {
  const text = textMap(pt.p).text;
  const probe = side === "start" ? pt.i : Math.max(0, pt.i - 1);
  if (!WORD.test(text[probe] ?? "")) return pt;
  const [s, e] = wordBounds(text, probe);
  return { p: pt.p, i: side === "start" ? s : e };
}

function toRange(a: Point, b: Point): Range | null {
  const s = locate(textMap(a.p), a.i);
  const e = locate(textMap(b.p), b.i);
  if (!s || !e) return null;
  const r = document.createRange();
  try {
    r.setStart(s.node, s.offset);
    r.setEnd(e.node, e.offset);
  } catch {
    return null;
  }
  return r;
}

/** Line boxes of the selected text that sit on the visible page. */
function rectsFor(range: Range, bounds: DOMRect): Rect[] {
  const out: Rect[] = [];
  const root = range.commonAncestorContainer;
  const walker = document.createTreeWalker(
    root.nodeType === Node.TEXT_NODE ? root.parentNode! : root,
    NodeFilter.SHOW_TEXT,
  );
  const piece = document.createRange();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!range.intersectsNode(n)) continue;
    const t = n as Text;
    const s = n === range.startContainer ? range.startOffset : 0;
    const e = n === range.endContainer ? range.endOffset : t.data.length;
    if (e <= s) continue;
    piece.setStart(t, s);
    piece.setEnd(t, e);
    for (const r of piece.getClientRects()) {
      if (r.width < 0.5 || r.right < bounds.left || r.left > bounds.right) continue;
      out.push({ left: r.left, top: r.top, width: r.width, height: r.height });
    }
  }
  return out;
}

/* ── Component ───────────────────────────────────────────────────────── */

export function TouchSelection({
  enabled,
  areaRef,
  contentRef,
  articleRef,
  color,
  open,
  busyRef,
  guardRef,
  onSelect,
  onAdjusting,
}: {
  enabled: boolean;
  /** Where long presses are listened for. */
  areaRef: RefObject<HTMLElement | null>;
  /** The scrolling page (its box is the visible page). */
  contentRef: RefObject<HTMLElement | null>;
  articleRef: RefObject<HTMLElement | null>;
  color: string;
  /** The reader's action bar is up; when it closes, the selection goes. */
  open: boolean;
  /** True while a long press / handle drag is in progress (no page turns). */
  busyRef: { current: boolean };
  /** Until when the reader should ignore clicks (the press that selected). */
  guardRef: { current: number };
  onSelect: (
    range: Range,
    box: { top: number; bottom: number; left: number; right: number },
  ) => void;
  /** A handle drag is in progress (the reader hides its bar). */
  onAdjusting?: (adjusting: boolean) => void;
}) {
  const [rects, setRects] = useState<Rect[]>([]);
  const [handles, setHandles] = useState<{ a: Rect; b: Rect } | null>(null);
  const sel = useRef<{ a: Point; b: Point } | null>(null);
  const press = useRef<{
    x: number;
    y: number;
    timer: ReturnType<typeof setTimeout> | null;
    extending: boolean;
  } | null>(null);
  const wasOpen = useRef(false);
  // The reader re-renders a lot (every touch); listeners must not be torn
  // down and re-attached mid-press, or the hold timer dies with them.
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const adjustingRef = useRef(onAdjusting);
  adjustingRef.current = onAdjusting;

  const bounds = useCallback((): DOMRect | null => {
    const el = contentRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return new DOMRect(r.left, r.top, r.width, r.height);
  }, [contentRef]);

  const paint = useCallback(() => {
    const s = sel.current;
    const b = bounds();
    if (!s || !b) {
      setRects([]);
      setHandles(null);
      return;
    }
    const range = toRange(s.a, s.b);
    if (!range) return;
    const rs = rectsFor(range, b);
    setRects(rs);
    setHandles(rs.length ? { a: rs[0]!, b: rs[rs.length - 1]! } : null);
  }, [bounds]);

  const clear = useCallback(() => {
    sel.current = null;
    setRects([]);
    setHandles(null);
  }, []);

  const commit = useCallback(() => {
    const s = sel.current;
    if (!s) return;
    const range = toRange(s.a, s.b);
    const b = bounds();
    if (!range || !b) return;
    const rs = rectsFor(range, b);
    if (!rs.length) return;
    const top = Math.min(...rs.map((r) => r.top));
    const bottom = Math.max(...rs.map((r) => r.top + r.height));
    const left = Math.min(...rs.map((r) => r.left));
    const right = Math.max(...rs.map((r) => r.left + r.width));
    guardRef.current = Date.now() + 600;
    onSelectRef.current(range, { top, bottom, left, right });
  }, [bounds, guardRef]);

  // The reader closed the bar (an action, a tap on the page, a page turn).
  useEffect(() => {
    if (wasOpen.current && !open) clear();
    wasOpen.current = open;
  }, [open, clear]);
  useEffect(() => {
    if (!enabled) clear();
  }, [enabled, clear]);

  // Long press on the text.
  useEffect(() => {
    const area = areaRef.current;
    if (!enabled || !area) return;
    const skip = (t: EventTarget | null) =>
      !!(t as Element | null)?.closest?.(
        "[role=toolbar], [role=dialog], button, a, input, textarea, select, [data-sel-handle]",
      );
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || skip(e.target)) return;
      const t = e.touches[0]!;
      const root = articleRef.current;
      if (!root?.contains(e.target as Node)) return;
      if (press.current?.timer) clearTimeout(press.current.timer);
      press.current = {
        x: t.clientX,
        y: t.clientY,
        extending: false,
        timer: setTimeout(() => {
          const pr = press.current;
          const b = bounds();
          if (!pr || !b || !root) return;
          const at = caretAt(root, pr.x, pr.y, b);
          if (!at) return;
          const text = textMap(at.p).text;
          const [s, en] = wordBounds(text, Math.min(text.length - 1, at.i));
          sel.current = { a: { p: at.p, i: s }, b: { p: at.p, i: en } };
          pr.extending = true;
          busyRef.current = true;
          navigator.vibrate?.(10);
          paint();
        }, HOLD_MS),
      };
    };
    const onMove = (e: TouchEvent) => {
      const pr = press.current;
      if (!pr) return;
      const t = e.touches[0];
      if (!t) return;
      if (!pr.extending) {
        if (Math.hypot(t.clientX - pr.x, t.clientY - pr.y) > MOVE_TOLERANCE) {
          if (pr.timer) clearTimeout(pr.timer);
          press.current = null;
        }
        return;
      }
      // Finger still down after the hold: drag to extend.
      if (e.cancelable) e.preventDefault();
      const root = articleRef.current;
      const b = bounds();
      const s = sel.current;
      if (!root || !b || !s) return;
      const at = caretAt(root, t.clientX, t.clientY - 6, b);
      if (!at) return;
      const anchor = s.a;
      if (before(at, anchor)) sel.current = { a: snap(at, "start"), b: s.b };
      else sel.current = { a: anchor, b: snap(at, "end") };
      paint();
    };
    const onEnd = () => {
      const pr = press.current;
      press.current = null;
      if (pr?.timer) clearTimeout(pr.timer);
      if (pr?.extending) {
        busyRef.current = false;
        commit();
      }
    };
    area.addEventListener("touchstart", onStart, { passive: true });
    area.addEventListener("touchmove", onMove, { passive: false });
    area.addEventListener("touchend", onEnd);
    area.addEventListener("touchcancel", onEnd);
    return () => {
      area.removeEventListener("touchstart", onStart);
      area.removeEventListener("touchmove", onMove);
      area.removeEventListener("touchend", onEnd);
      area.removeEventListener("touchcancel", onEnd);
      if (press.current?.timer) clearTimeout(press.current.timer);
    };
  }, [enabled, areaRef, articleRef, bounds, busyRef, commit, paint]);

  // Handle drags.
  const dragHandle = (which: "a" | "b") => (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    el.setPointerCapture?.(e.pointerId);
    busyRef.current = true;
    adjustingRef.current?.(true);
    const lineH = (which === "a" ? handles?.a.height : handles?.b.height) ?? 20;
    const move = (ev: PointerEvent) => {
      const root = articleRef.current;
      const b = bounds();
      const s = sel.current;
      if (!root || !b || !s) return;
      // The knob sits above (start) or below (end) the line: aim at the text.
      const y = which === "a" ? ev.clientY + lineH * 0.6 : ev.clientY - lineH * 0.6;
      const at = caretAt(root, ev.clientX, y, b);
      if (!at) return;
      if (which === "a") {
        const next = snap(at, "start");
        if (before(next, s.b)) sel.current = { a: next, b: s.b };
      } else {
        const next = snap(at, "end");
        if (before(s.a, next)) sel.current = { a: s.a, b: next };
      }
      paint();
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      busyRef.current = false;
      adjustingRef.current?.(false);
      commit();
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };

  if (!enabled || typeof document === "undefined" || !rects.length) return null;
  const tint = `color-mix(in srgb, ${color} 30%, transparent)`;
  return (
    <>
      <div aria-hidden className="pointer-events-none fixed inset-0 z-[34]">
        {rects.map((r, i) => (
          <span
            key={i}
            className="touch-sel-rect absolute rounded-[3px]"
            style={{
              left: r.left - 1,
              top: r.top,
              width: r.width + 2,
              height: r.height,
              background: tint,
            }}
          />
        ))}
      </div>
      {/* Above the action bar, so a handle is never out of reach. */}
      {handles && (
        <div className="pointer-events-none fixed inset-0 z-[72]">
          <div
            data-sel-handle="start"
            data-reader-action="true"
            onPointerDown={dragHandle("a")}
            className="pointer-events-auto absolute grid touch-none place-items-center"
            style={{
              left: handles.a.left - 22,
              top: handles.a.top - 30,
              width: 44,
              height: handles.a.height + 34,
            }}
          >
            <span
              className="touch-sel-knob absolute left-1/2 top-[14px] h-[12px] w-[12px] -translate-x-1/2 rounded-full shadow"
              style={{ background: color }}
            />
            <span
              className="absolute left-1/2 top-[22px] w-[2.5px] -translate-x-1/2 rounded-full"
              style={{ background: color, height: handles.a.height + 6 }}
            />
          </div>
          <div
            data-sel-handle="end"
            data-reader-action="true"
            onPointerDown={dragHandle("b")}
            className="pointer-events-auto absolute grid touch-none place-items-center"
            style={{
              left: handles.b.left + handles.b.width - 22,
              top: handles.b.top - 4,
              width: 44,
              height: handles.b.height + 34,
            }}
          >
            <span
              className="absolute left-1/2 top-0 w-[2.5px] -translate-x-1/2 rounded-full"
              style={{ background: color, height: handles.b.height + 6 }}
            />
            <span
              className="touch-sel-knob absolute left-1/2 h-[12px] w-[12px] -translate-x-1/2 rounded-full shadow"
              style={{ background: color, top: handles.b.height + 4 }}
            />
          </div>
        </div>
      )}
    </>
  );
}
