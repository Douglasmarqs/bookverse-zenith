import { describe, expect, it } from "vitest";
import type { Highlight } from "./annotations";
import {
  buildHighlightsMarkdown,
  highlightPassage,
  markdownFileName,
  type ExportBook,
} from "./annotations-export";

const book: ExportBook = {
  title: "Dom Casmurro",
  author: "Machado de Assis",
  chapters: [
    { title: "Do titulo.", paragraphs: ["Uma noite destas, vindo da cidade para o Engenho Novo."] },
    {
      title: "Do livro.",
      paragraphs: ["Agora que expliquei o titulo,", "passo a escrever o livro."],
    },
  ],
};

const h = (over: Partial<Highlight>): Highlight => ({
  id: Math.random().toString(36),
  chapterId: "c",
  chapterIndex: 0,
  paragraphIndex: 0,
  color: "gold",
  excerpt: "",
  createdAt: 0,
  ...over,
});

describe("highlightPassage", () => {
  it("takes the full passage from the book text", () => {
    expect(highlightPassage(book, h({ startOffset: 4, endOffset: 17 }))).toBe("noite destas,");
  });
  it("falls back to the saved excerpt when the text is missing", () => {
    expect(highlightPassage(book, h({ chapterIndex: 9, excerpt: "trecho salvo" }))).toBe(
      "trecho salvo",
    );
  });
  it("uses the whole paragraph for old highlights without offsets", () => {
    expect(highlightPassage(book, h({ chapterIndex: 1, paragraphIndex: 1 }))).toBe(
      "passo a escrever o livro.",
    );
  });
});

describe("buildHighlightsMarkdown", () => {
  it("groups by chapter in reading order, with notes", async () => {
    const progress: number[] = [];
    const md = await buildHighlightsMarkdown(
      book,
      [
        h({ chapterIndex: 1, paragraphIndex: 0, startOffset: 0, endOffset: 5, color: "blue" }),
        h({ startOffset: 4, endOffset: 9, note: "Que noite?" }),
      ],
      { date: new Date(2026, 11, 22), onProgress: (p) => progress.push(p), pause: async () => {} },
    );
    expect(md).toContain("# Dom Casmurro");
    expect(md).toContain("*Machado de Assis*");
    expect(md).toContain("2 grifos exportados do BookVerse em 22/12/2026.");
    expect(md.indexOf("## Do titulo.")).toBeLessThan(md.indexOf("## Do livro."));
    expect(md).toContain("> noite\n\n**Nota:** Que noite?");
    expect(md).toContain("> Agora");
    expect(md).toContain("Destaque azul");
    expect(progress.at(-1)).toBe(1);
  });

  it("reports progress chunk by chunk", async () => {
    const many = Array.from({ length: 10 }, (_, i) => h({ startOffset: i, endOffset: i + 3 }));
    const progress: number[] = [];
    await buildHighlightsMarkdown(book, many, {
      chunk: 4,
      onProgress: (p) => progress.push(p),
      pause: async () => {},
    });
    expect(progress).toEqual([0.4, 0.8, 1]);
  });
});

describe("markdownFileName", () => {
  it("is a safe file name", () => {
    expect(markdownFileName("Memórias Póstumas de Brás Cubas")).toBe(
      "memorias-postumas-de-bras-cubas-grifos.md",
    );
    expect(markdownFileName("???")).toBe("livro-grifos.md");
  });
});
