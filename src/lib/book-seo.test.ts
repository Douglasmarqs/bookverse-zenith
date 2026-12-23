import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  bookDescription,
  bookHead,
  bookJsonLd,
  bookOgImage,
  bookPageInfo,
  bookSlug,
  isTrustedCover,
  knownBooks,
  knownCopy,
  readingTime,
  resolveSlug,
} from "./book-seo";
import { curatedBook } from "./collections";
import { LUMI_PICKS } from "./editorial";
import { OG_BOOK_CARDS } from "./og-cards.gen";
import { DEFAULT_OG_IMAGE, SITE_URL } from "./site";

const DC = `${SITE_URL}/livro/dom-casmurro-machado-de-assis`;

describe("slugs", () => {
  it("are readable and without accents", () => {
    expect(bookSlug("Memórias Póstumas de Brás Cubas", "Machado de Assis")).toBe(
      "memorias-postumas-de-bras-cubas-machado-de-assis",
    );
    expect(bookSlug("", "")).toBe("livro");
  });

  it("resolve the short and the full slug of a curated book", () => {
    const dc = { title: "Dom Casmurro", author: "Machado de Assis" };
    expect(resolveSlug("dom-casmurro")).toEqual(dc);
    expect(resolveSlug("dom-casmurro-machado-de-assis")).toEqual(dc);
    expect(resolveSlug("DOM-CASMURRO")).toEqual(dc);
  });

  it("un-slug an unknown book", () => {
    expect(resolveSlug("a-hora-da-estrela")).toEqual({ title: "A Hora da Estrela", author: "" });
    expect(resolveSlug("%E0%A4%A")).toEqual({ title: "%e0%a4%a", author: "" });
    expect(resolveSlug("")).toEqual({ title: "Livro", author: "" });
  });

  it("are unique across curated books", () => {
    const slugs = knownBooks().map((b) => b.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });
});

describe("bookPageInfo (canonical URL)", () => {
  it("is the clean slug for a curated book, whatever the link carried", () => {
    for (const info of [
      bookPageInfo({}, "dom-casmurro"),
      bookPageInfo({ title: "Dom Casmurro", author: "Machado de Assis" }, "x"),
      bookPageInfo(
        {
          title: "Dom Casmurro",
          author: "Machado de Assis",
          source: "gutenberg",
          id: "55752",
          cover: "https://www.gutenberg.org/cache/epub/55752/pg55752.cover.medium.jpg",
        },
        "dom-casmurro-machado-de-assis",
      ),
    ]) {
      expect(info.url).toBe(DC);
      expect(info.free).toBe(true);
    }
  });

  it("keeps title, author and copy (not the cover) for any other book", () => {
    const info = bookPageInfo(
      {
        title: "Pride and Prejudice",
        author: "Jane Austen",
        source: "standard",
        id: "jane-austen/pride-and-prejudice",
        cover: "https://standardebooks.org/x.jpg",
      },
      "pride-and-prejudice-jane-austen",
    );
    expect(info.url).toBe(
      `${SITE_URL}/livro/pride-and-prejudice-jane-austen?title=Pride+and+Prejudice&author=Jane+Austen&source=standard&id=jane-austen%2Fpride-and-prejudice`,
    );
    expect(info.free).toBe(true);
  });

  it("quotes a number-like id so the page reads it as text", () => {
    const info = bookPageInfo(
      { title: "Some Book", author: "Someone", source: "gutenberg", id: "1234" },
      "x",
    );
    expect(info.url).toContain("id=%221234%22");
  });

  it("has no free copy for a book without source", () => {
    const info = bookPageInfo({ title: "A Hora da Estrela", author: "Clarice Lispector" }, "x");
    expect(info.free).toBe(false);
  });
});

describe("knownCopy", () => {
  it("pins Lumi picks that aren't in a collection to their Gutenberg copy", () => {
    const pick = LUMI_PICKS.find((p) => !curatedBook(p.title, p.author));
    expect(pick).toBeDefined();
    expect(knownCopy(pick!.title, pick!.author)).toEqual({
      source: "gutenberg",
      id: String(pick!.gutenbergId),
    });
  });

  it("knows nothing about other books", () => {
    expect(knownCopy("A Hora da Estrela", "Clarice Lispector")).toBeNull();
  });
});

describe("bookOgImage", () => {
  it("uses the generated 1200 × 630 card of a curated book", () => {
    const img = bookOgImage(bookPageInfo({}, "dom-casmurro"));
    expect(img).toEqual({
      url: "/og/livros/dom-casmurro-machado-de-assis.png",
      width: 1200,
      height: 630,
      alt: "Capa de Dom Casmurro, de Machado de Assis",
    });
  });

  it("falls back to a trusted cover, then to the site's card", () => {
    const info = bookPageInfo({ title: "Book", author: "A", source: "gutenberg", id: "9" }, "x");
    const cover = "https://www.gutenberg.org/cache/epub/9/pg9.cover.medium.jpg";
    expect(bookOgImage(info, cover)).toEqual({ url: cover, alt: "Capa de Book, de A" });
    expect(bookOgImage(info, "https://evil.example/x.png")).toBe(DEFAULT_OG_IMAGE);
    expect(bookOgImage(info, "http://www.gutenberg.org/x.jpg")).toBe(DEFAULT_OG_IMAGE);
    expect(isTrustedCover("https://books.google.com/books/content?id=1")).toBe(true);
    expect(isTrustedCover("https://notgutenberg.org.evil.com/x.jpg")).toBe(false);
  });

  it("every listed card exists in public/og/livros", () => {
    expect(OG_BOOK_CARDS.size).toBeGreaterThan(0);
    for (const slug of OG_BOOK_CARDS) {
      expect(existsSync(join(process.cwd(), "public", "og", "livros", `${slug}.png`))).toBe(true);
    }
  });
});

describe("description", () => {
  it("is concrete for a curated book", () => {
    expect(bookDescription(bookPageInfo({}, "dom-casmurro"))).toBe(
      "Leia Dom Casmurro, de Machado de Assis, grátis: edição em português, em domínio público, para ler ou ouvir no celular. Cerca de 4 h de leitura.",
    );
  });

  it("names the source of any other free copy", () => {
    const info = bookPageInfo({ title: "Book", author: "A", source: "archive", id: "b" }, "x");
    expect(bookDescription(info)).toContain("cópia livre do Internet Archive");
  });

  it("formats reading time", () => {
    expect(readingTime(250)).toBe("cerca de 4 h de leitura");
    expect(readingTime(42)).toBe("cerca de 40 min de leitura");
    expect(readingTime(undefined)).toBeNull();
  });
});

describe("bookJsonLd", () => {
  it("describes a curated book as a free public-domain e-book", () => {
    const info = bookPageInfo({}, "dom-casmurro");
    const ld = bookJsonLd(info, bookOgImage(info));
    expect(ld).toEqual({
      "@context": "https://schema.org",
      "@type": "Book",
      name: "Dom Casmurro",
      url: DC,
      image: `${SITE_URL}/og/livros/dom-casmurro-machado-de-assis.png`,
      author: { "@type": "Person", name: "Machado de Assis" },
      inLanguage: "pt",
      isAccessibleForFree: true,
      bookFormat: "https://schema.org/EBook",
      license: "https://creativecommons.org/publicdomain/mark/1.0/",
      copyrightNotice: "Obra em domínio público no Brasil.",
    });
    expect(ld).not.toHaveProperty("aggregateRating");
  });

  it("claims no license for a book we didn't check", () => {
    const info = bookPageInfo({ title: "Book", author: "A", source: "archive", id: "b" }, "x");
    const ld = bookJsonLd(info, bookOgImage(info));
    expect(ld).not.toHaveProperty("license");
    expect(ld.isAccessibleForFree).toBe(true);
  });
});

describe("bookHead", () => {
  const meta = (h: ReturnType<typeof bookHead>, key: string) =>
    h.meta.find((m) => m.name === key || m.property === key)?.content;

  it("titles the page and the preview with title and author", () => {
    const head = bookHead({}, "dom-casmurro");
    expect(head.meta[0]).toEqual({ title: "Dom Casmurro, de Machado de Assis · BookVerse" });
    expect(meta(head, "og:title")).toBe("Dom Casmurro, de Machado de Assis");
    expect(meta(head, "og:type")).toBe("book");
    expect(head.links).toEqual([{ rel: "canonical", href: DC }]);
    expect(head.scripts).toHaveLength(1);
  });

  it("doesn't index a book page without a free copy", () => {
    const head = bookHead({ title: "A Hora da Estrela", author: "Clarice Lispector" }, "x");
    expect(meta(head, "robots")).toBe("noindex");
    expect(head.links).toEqual([]);
  });
});
