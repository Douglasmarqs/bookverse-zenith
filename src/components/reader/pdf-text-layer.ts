/**
 * The invisible text over a PDF page (pdf.js's text layer), so words on the
 * original page can be selected, highlighted and found, like in an EPUB.
 *
 * Each piece of text is a transparent <span> placed exactly over the
 * printed words. The spans are numbered (`data-paragraph-index`) so the
 * reader's touch selection, made for paragraphs, works on them as is.
 */

export interface PdfTextPage {
  /** The spans' text joined with "\n" between pieces. */
  text: string;
  spans: HTMLElement[];
  /** Start of each span in `text`. */
  starts: number[];
}

type TextLayerCtor = new (options: {
  textContentSource: unknown;
  container: HTMLElement;
  viewport: unknown;
}) => { render: () => Promise<void>; cancel: () => void; textDivs: HTMLElement[] };

export async function renderPdfTextLayer(
  pdfjs: { TextLayer: unknown },
  page: { getTextContent: () => Promise<unknown> },
  viewport: { scale: number },
  container: HTMLElement,
  isCancelled: () => boolean,
): Promise<PdfTextPage | null> {
  container.replaceChildren();
  container.style.setProperty("--total-scale-factor", String(viewport.scale));
  container.style.setProperty("--scale-round-x", "1px");
  container.style.setProperty("--scale-round-y", "1px");
  const content = await page.getTextContent();
  if (isCancelled()) return null;
  const TextLayer = pdfjs.TextLayer as TextLayerCtor;
  const layer = new TextLayer({ textContentSource: content, container, viewport });
  await layer.render();
  if (isCancelled()) {
    layer.cancel();
    return null;
  }
  const spans = layer.textDivs.filter((el) => (el.textContent ?? "").length > 0);
  const starts: number[] = [];
  let text = "";
  spans.forEach((span, i) => {
    span.dataset.paragraphIndex = String(i);
    if (i > 0) text += "\n";
    starts.push(text.length);
    text += span.textContent ?? "";
  });
  return { text, spans, starts };
}

/** Offset in the page text of a point inside the text layer. */
function offsetOf(page: PdfTextPage, node: Node, offset: number): number | null {
  const el = (node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as Element))?.closest?.(
    "[data-paragraph-index]",
  ) as HTMLElement | null;
  if (!el) {
    // The range starts/ends on the layer itself (between spans).
    const child = (node as Element).childNodes?.[offset] as HTMLElement | undefined;
    const idx = child?.dataset?.paragraphIndex;
    return idx !== undefined ? (page.starts[Number(idx)] ?? null) : null;
  }
  const i = Number(el.dataset.paragraphIndex);
  const start = page.starts[i];
  if (start === undefined) return null;
  if (node.nodeType !== Node.TEXT_NODE)
    return start + (offset > 0 ? (el.textContent?.length ?? 0) : 0);
  // Text nodes before this one inside the span.
  let before = 0;
  for (const n of el.childNodes) {
    if (n === node) break;
    before += n.textContent?.length ?? 0;
  }
  return start + before + offset;
}

/** A DOM selection on the page as `[start, end)` of the page text. */
export function rangeToPageOffsets(page: PdfTextPage, range: Range): [number, number] | null {
  const a = offsetOf(page, range.startContainer, range.startOffset);
  const b = offsetOf(page, range.endContainer, range.endOffset);
  if (a === null || b === null || b <= a) return null;
  return [a, b];
}

/** Boxes (relative to `box`, as fractions 0–1) of `[start, end)` of the page text. */
export function pageOffsetsToRects(
  page: PdfTextPage,
  start: number,
  end: number,
  box: DOMRect,
): { x: number; y: number; w: number; h: number }[] {
  const out: { x: number; y: number; w: number; h: number }[] = [];
  if (!box.width || !box.height) return out;
  const piece = document.createRange();
  page.spans.forEach((span, i) => {
    const s0 = page.starts[i]!;
    const len = span.textContent?.length ?? 0;
    const s = Math.max(start, s0);
    const e = Math.min(end, s0 + len);
    if (e <= s) return;
    const node = span.firstChild;
    if (!node || node.nodeType !== Node.TEXT_NODE) return;
    try {
      piece.setStart(node, s - s0);
      piece.setEnd(node, e - s0);
    } catch {
      return;
    }
    for (const r of piece.getClientRects()) {
      if (r.width < 0.5 || r.height < 0.5) continue;
      out.push({
        x: (r.left - box.left) / box.width,
        y: (r.top - box.top) / box.height,
        w: r.width / box.width,
        h: r.height / box.height,
      });
    }
  });
  return mergeLines(out);
}

/** Joins boxes that sit side by side on the same line (pdf.js splits words). */
function mergeLines(rects: { x: number; y: number; w: number; h: number }[]) {
  const out: typeof rects = [];
  for (const r of rects) {
    const last = out[out.length - 1];
    if (
      last &&
      Math.abs(last.y - r.y) < Math.max(last.h, r.h) * 0.5 &&
      r.x >= last.x - 0.002 &&
      r.x - (last.x + last.w) < 0.03
    ) {
      const top = Math.min(last.y, r.y);
      const bottom = Math.max(last.y + last.h, r.y + r.h);
      last.w = Math.max(last.x + last.w, r.x + r.w) - last.x;
      last.y = top;
      last.h = bottom - top;
    } else out.push({ ...r });
  }
  return out;
}
