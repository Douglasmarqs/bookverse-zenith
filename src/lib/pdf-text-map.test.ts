import { describe, expect, it } from "vitest";

import {
  pageSelectionToParagraphs,
  paragraphRangeToPage,
  pdfPageOfChapter,
  searchChapters,
  chapterIndexForPage,
  pageFromProgress,
  skeleton,
} from "./pdf-text-map";

// The same page as pdf.js lays it out (pieces, line breaks, a hyphenated
// word) and as Modo leitura stores it (joined paragraphs).
const PAGE = [
  "Capítulo 1",
  "Era uma vez uma ci-",
  "dade pequena, à beira",
  "do rio.",
  "O rio passava calmo. Era uma vez",
  "outra história.",
].join("\n");
const PARAGRAPHS = [
  "Capítulo 1 Era uma vez uma ci- dade pequena, à beira do rio.",
  "O rio passava calmo.",
  "Era uma vez outra história.",
];

const slice = (r: { paragraphIndex: number; startOffset: number; endOffset: number }) =>
  PARAGRAPHS[r.paragraphIndex]!.slice(r.startOffset, r.endOffset);

describe("skeleton", () => {
  it("drops spaces and hyphens and lowercases", () => {
    const s = skeleton("A ci-\ndade");
    expect(s.text).toBe("acidade");
    expect(s.at).toEqual([0, 2, 3, 6, 7, 8, 9]);
  });
});

describe("pageSelectionToParagraphs", () => {
  it("maps a selection inside one paragraph", () => {
    const start = PAGE.indexOf("pequena");
    const [r] = pageSelectionToParagraphs(PARAGRAPHS, PAGE, start, start + "pequena".length);
    expect(r).toBeDefined();
    expect(slice(r!)).toBe("pequena");
    expect(r!.paragraphIndex).toBe(0);
  });

  it("follows a word split by a hyphen across lines", () => {
    const start = PAGE.indexOf("ci-");
    const end = PAGE.indexOf("dade") + 4;
    const [r] = pageSelectionToParagraphs(PARAGRAPHS, PAGE, start, end);
    expect(slice(r!)).toBe("ci- dade");
  });

  it("splits a selection that spans two paragraphs", () => {
    const start = PAGE.indexOf("do rio.");
    const end = PAGE.indexOf("calmo") + 5;
    const rs = pageSelectionToParagraphs(PARAGRAPHS, PAGE, start, end);
    expect(rs.map(slice)).toEqual(["do rio.", "O rio passava calmo"]);
  });

  it("picks the repeated words the person actually selected", () => {
    const start = PAGE.lastIndexOf("Era uma vez");
    const [r] = pageSelectionToParagraphs(PARAGRAPHS, PAGE, start, start + 11);
    expect(r!.paragraphIndex).toBe(2);
    const first = PAGE.indexOf("Era uma vez");
    const [r0] = pageSelectionToParagraphs(PARAGRAPHS, PAGE, first, first + 11);
    expect(r0!.paragraphIndex).toBe(0);
  });

  it("returns nothing for text that isn't in reading mode", () => {
    expect(pageSelectionToParagraphs(["outro texto"], PAGE, 0, 8)).toEqual([]);
    expect(pageSelectionToParagraphs(PARAGRAPHS, PAGE, 5, 5)).toEqual([]);
  });
});

describe("paragraphRangeToPage", () => {
  it("finds a saved highlight on the page", () => {
    const p = PARAGRAPHS[1]!;
    const s = p.indexOf("passava");
    const at = paragraphRangeToPage(PARAGRAPHS, PAGE, {
      paragraphIndex: 1,
      startOffset: s,
      endOffset: s + 7,
    });
    expect(at && PAGE.slice(at[0], at[1])).toBe("passava");
  });

  it("round-trips through a hyphenated word and line breaks", () => {
    const start = PAGE.indexOf("uma ci-");
    const end = PAGE.indexOf("pequena") + 7;
    const [r] = pageSelectionToParagraphs(PARAGRAPHS, PAGE, start, end);
    const at = paragraphRangeToPage(PARAGRAPHS, PAGE, r!);
    expect(at).toEqual([start, end]);
  });

  it("keeps repeated words apart", () => {
    const p = PARAGRAPHS[2]!;
    const at = paragraphRangeToPage(PARAGRAPHS, PAGE, {
      paragraphIndex: 2,
      startOffset: 0,
      endOffset: p.indexOf(" outra"),
    });
    expect(at?.[0]).toBe(PAGE.lastIndexOf("Era uma vez"));
  });

  it("is null for ranges that don't exist", () => {
    expect(
      paragraphRangeToPage(PARAGRAPHS, PAGE, { paragraphIndex: 9, startOffset: 0, endOffset: 3 }),
    ).toBeNull();
    expect(
      paragraphRangeToPage(PARAGRAPHS, "outra página", {
        paragraphIndex: 1,
        startOffset: 0,
        endOffset: 5,
      }),
    ).toBeNull();
  });
});

describe("searchChapters", () => {
  const chapters = [{ paragraphs: PARAGRAPHS }, { paragraphs: ["A CIDADE dorme.", "Nada aqui."] }];

  it("ignores accents and case", () => {
    const hits = searchChapters(chapters, "historia");
    expect(hits).toHaveLength(1);
    expect(hits[0]!.match).toBe("história");
    expect(hits[0]!.chapterIndex).toBe(0);
  });

  it("finds every occurrence with context", () => {
    const hits = searchChapters(chapters, "rio");
    expect(hits.map((h) => [h.chapterIndex, h.paragraphIndex])).toEqual([
      [0, 0],
      [0, 1],
    ]);
    expect(hits[0]!.before.endsWith("do ")).toBe(true);
  });

  it("needs at least two letters and respects the limit", () => {
    expect(searchChapters(chapters, "a")).toEqual([]);
    expect(searchChapters(chapters, "a ", 1)).toEqual([]);
    expect(searchChapters(chapters, "da", 2)).toHaveLength(2);
  });
});

describe("pdfPageOfChapter", () => {
  it("reads the page number from the chapter id", () => {
    expect(pdfPageOfChapter("pagina-12")).toBe(12);
    expect(pdfPageOfChapter("cap-3")).toBeNull();
  });
});

describe("chapterIndexForPage / pageFromProgress", () => {
  // Page 3 is a picture: no text, no chapter.
  const ids = ["pagina-1", "pagina-2", "pagina-4", "pagina-5"];

  it("finds the chapter of a page, or the one before a picture page", () => {
    expect(chapterIndexForPage(ids, 1)).toBe(0);
    expect(chapterIndexForPage(ids, 3)).toBe(1);
    expect(chapterIndexForPage(ids, 4)).toBe(2);
    expect(chapterIndexForPage(ids, 99)).toBe(3);
  });

  it("opens where reading mode stopped", () => {
    expect(pageFromProgress(ids, { chapterIndex: 2, pageIndex: 1 })).toBe(4);
  });

  it("keeps a picture page saved by the original view", () => {
    expect(pageFromProgress(ids, { chapterIndex: 1, pdfPage: 3 })).toBe(3);
  });

  it("ignores an old original page after reading mode moved on", () => {
    expect(pageFromProgress(ids, { chapterIndex: 3, pdfPage: 3 })).toBe(5);
  });

  it("uses the page index for PDFs without text", () => {
    expect(pageFromProgress(null, { chapterIndex: 6, pageIndex: 6 })).toBe(7);
    expect(pageFromProgress(null, null)).toBeNull();
  });
});
