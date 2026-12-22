/**
 * "Exportar grifos": the book's highlights and notes as a Markdown file,
 * in reading order, grouped by chapter. The passage comes from the book's
 * own text (the saved excerpt is cut at 140 characters).
 */
import type { Highlight, HighlightColor } from "./annotations";

export interface ExportBook {
  title: string;
  author?: string | null;
  chapters: { title: string; paragraphs: string[] }[];
}

const COLOR_NAME: Record<HighlightColor, string> = {
  gold: "amarelo",
  green: "verde",
  blue: "azul",
  pink: "rosa",
  lilac: "lilás",
};

/** The highlighted words, from the book text when possible. */
export function highlightPassage(book: ExportBook, h: Highlight): string {
  const para = book.chapters[h.chapterIndex]?.paragraphs[h.paragraphIndex];
  if (typeof para !== "string" || !para) return h.excerpt.trim();
  const start = Math.max(0, Math.min(para.length, h.startOffset ?? 0));
  const end = Math.max(start, Math.min(para.length, h.endOffset ?? para.length));
  return (para.slice(start, end) || h.excerpt).trim();
}

export function sortHighlights(list: Highlight[]): Highlight[] {
  return [...list].sort(
    (a, b) =>
      a.chapterIndex - b.chapterIndex ||
      a.paragraphIndex - b.paragraphIndex ||
      (a.startOffset ?? 0) - (b.startOffset ?? 0),
  );
}

const quote = (text: string) =>
  text
    .split(/\r?\n/)
    .map((l) => `> ${l}`.trimEnd())
    .join("\n");

function header(book: ExportBook, count: number, date: Date) {
  const when = date.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  return [
    `# ${book.title}`,
    ...(book.author ? ["", `*${book.author}*`] : []),
    "",
    `${count} ${count === 1 ? "grifo" : "grifos"} exportados do BookVerse em ${when}.`,
  ].join("\n");
}

function entry(book: ExportBook, h: Highlight) {
  const lines = ["", quote(highlightPassage(book, h))];
  if (h.note?.trim()) lines.push("", `**Nota:** ${h.note.trim()}`);
  lines.push("", `<sub>Destaque ${COLOR_NAME[h.color] ?? h.color}</sub>`);
  return lines.join("\n");
}

/**
 * Builds the file a chunk at a time, yielding to the page between chunks
 * so a book with hundreds of notes never freezes the screen, and reporting
 * progress (0..1) for the button.
 */
export async function buildHighlightsMarkdown(
  book: ExportBook,
  highlights: Highlight[],
  {
    onProgress,
    chunk = 40,
    date = new Date(),
    pause = () => new Promise<void>((r) => setTimeout(r, 0)),
  }: {
    onProgress?: (p: number) => void;
    chunk?: number;
    date?: Date;
    pause?: () => Promise<void>;
  } = {},
): Promise<string> {
  const list = sortHighlights(highlights);
  const out: string[] = [header(book, list.length, date)];
  let chapter = -1;
  for (let i = 0; i < list.length; i += 1) {
    const h = list[i];
    if (h.chapterIndex !== chapter) {
      chapter = h.chapterIndex;
      const title = book.chapters[chapter]?.title?.trim() || `Capítulo ${chapter + 1}`;
      out.push("", `## ${title}`);
    }
    out.push(entry(book, h));
    if ((i + 1) % chunk === 0) {
      onProgress?.((i + 1) / list.length);
      await pause();
    }
  }
  onProgress?.(1);
  return out.join("\n") + "\n";
}

export function markdownFileName(title: string): string {
  const slug = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${slug || "livro"}-grifos.md`;
}
