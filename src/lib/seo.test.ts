import { describe, expect, it } from "vitest";

import {
  canonicalUrl,
  clampDescription,
  coverAlt,
  isTrackingParam,
  jsonLdText,
  noDash,
  normalizePath,
  pageHead,
  pageTitle,
  twitterCardFor,
} from "./seo";
import { DEFAULT_OG_IMAGE, SITE_URL } from "./site";

const metaContent = (head: ReturnType<typeof pageHead>, key: string) =>
  head.meta.find((m) => m.name === key || m.property === key)?.content;

describe("pageTitle", () => {
  it("puts the page name before the site name, with a middle dot", () => {
    expect(pageTitle("Explorar")).toBe("Explorar · BookVerse");
  });

  it("uses the tagline on the home page", () => {
    expect(pageTitle()).toBe("BookVerse · todo livro, a um toque");
  });

  it("never keeps an em dash", () => {
    expect(pageTitle("Os Sertões — Campanha de Canudos")).toBe(
      "Os Sertões, Campanha de Canudos · BookVerse",
    );
    expect(noDash("a – b — c")).toBe("a, b, c");
  });
});

describe("clampDescription", () => {
  it("keeps short text as is", () => {
    expect(clampDescription("Leia grátis.")).toBe("Leia grátis.");
  });

  it("cuts long text at a word and marks it", () => {
    const out = clampDescription("palavra ".repeat(40), 60);
    expect(out.length).toBeLessThanOrEqual(60);
    expect(out.endsWith("palavra…")).toBe(true);
  });
});

describe("canonicalUrl", () => {
  it("builds an absolute URL on the production domain", () => {
    expect(canonicalUrl("/sobre")).toBe(`${SITE_URL}/sobre`);
    expect(canonicalUrl("/")).toBe(`${SITE_URL}/`);
  });

  it("normalizes the path", () => {
    expect(normalizePath("sobre/")).toBe("/sobre");
    expect(normalizePath("/descobrir?q=x#y")).toBe("/descobrir");
    expect(normalizePath("//livro//x")).toBe("/livro/x");
  });

  it("drops tracking parameters and empty values", () => {
    expect(
      canonicalUrl("/descobrir", {
        categoria: "poesia",
        utm_source: "whatsapp",
        fbclid: "abc",
        q: "",
        fonte: undefined,
      }),
    ).toBe(`${SITE_URL}/descobrir?categoria=poesia`);
    expect(isTrackingParam("utm_campaign")).toBe(true);
    expect(isTrackingParam("gclid")).toBe(true);
    expect(isTrackingParam("title")).toBe(false);
  });

  it("encodes values the way the router reads them back", () => {
    // A bare 55752 would be read as a number and dropped by the page.
    expect(canonicalUrl("/livro/x", { source: "gutenberg", id: "55752" })).toBe(
      `${SITE_URL}/livro/x?source=gutenberg&id=%2255752%22`,
    );
  });
});

describe("pageHead", () => {
  it("gives a public page its title, description, canonical and card", () => {
    const head = pageHead({ name: "Sobre", description: "O que é o BookVerse.", path: "/sobre" });
    expect(head.meta[0]).toEqual({ title: "Sobre · BookVerse" });
    expect(metaContent(head, "description")).toBe("O que é o BookVerse.");
    expect(metaContent(head, "og:url")).toBe(`${SITE_URL}/sobre`);
    expect(metaContent(head, "og:image")).toBe(DEFAULT_OG_IMAGE.url);
    expect(metaContent(head, "og:image:width")).toBe("1200");
    expect(metaContent(head, "og:image:height")).toBe("630");
    expect(metaContent(head, "twitter:card")).toBe("summary_large_image");
    expect(metaContent(head, "robots")).toBeUndefined();
    expect(head.links).toEqual([{ rel: "canonical", href: `${SITE_URL}/sobre` }]);
  });

  it("marks personal pages noindex, without canonical or JSON-LD", () => {
    const head = pageHead({
      name: "Biblioteca",
      description: "Seus livros.",
      path: "/biblioteca",
      noindex: true,
      jsonLd: { "@type": "Thing" },
    });
    expect(metaContent(head, "robots")).toBe("noindex");
    expect(head.links).toEqual([]);
    expect(head.scripts).toEqual([]);
  });

  it("leaves out the size of an image it doesn't know", () => {
    const head = pageHead({
      name: "Livro",
      description: "x",
      path: "/livro/x",
      image: { url: "https://www.gutenberg.org/cache/epub/1/pg1.cover.medium.jpg" },
    });
    expect(metaContent(head, "og:image:width")).toBeUndefined();
    expect(metaContent(head, "twitter:card")).toBe("summary");
  });

  it("adds JSON-LD as a script", () => {
    const head = pageHead({ description: "x", path: "/", jsonLd: { "@type": "WebSite" } });
    expect(head.scripts).toEqual([
      { type: "application/ld+json", children: '{"@type":"WebSite"}' },
    ]);
  });
});

describe("jsonLdText", () => {
  it("can't be closed by a title that contains </script>", () => {
    const text = jsonLdText({ name: "</script><script>alert(1)</script>" });
    expect(text).not.toContain("<");
    expect(JSON.parse(text).name).toBe("</script><script>alert(1)</script>");
  });
});

describe("twitterCardFor", () => {
  it("uses the large card only for wide images", () => {
    expect(twitterCardFor({ url: "x", width: 1200, height: 630 })).toBe("summary_large_image");
    expect(twitterCardFor({ url: "x", width: 400, height: 600 })).toBe("summary");
    expect(twitterCardFor({ url: "x" })).toBe("summary");
  });
});

describe("coverAlt", () => {
  it("names the book and the author", () => {
    expect(coverAlt("Dom Casmurro", "Machado de Assis")).toBe(
      "Capa de Dom Casmurro, de Machado de Assis",
    );
    expect(coverAlt("Iracema", "")).toBe("Capa de Iracema");
    expect(coverAlt("  ", null)).toBe("Capa de livro");
  });
});
