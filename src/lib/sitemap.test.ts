import { describe, expect, it } from "vitest";

import { knownBooks } from "./book-seo";
import { COLLECTIONS } from "./collections";
import { exploreHead, homeHead } from "./seo-pages";
import { renderSitemap, sitemapEntries } from "./sitemap";
import { SITE_URL } from "./site";

describe("sitemapEntries", () => {
  const entries = sitemapEntries();
  const locs = entries.map((e) => e.loc);

  it("lists the public pages", () => {
    for (const path of ["/", "/descobrir", "/sobre", "/privacidade", "/termos", "/contato"]) {
      expect(locs).toContain(`${SITE_URL}${path}`);
    }
  });

  it("leaves out personal pages, the reader and the API", () => {
    for (const bad of [
      "/biblioteca",
      "/perfil",
      "/diario",
      "/metas",
      "/ajustes",
      "/auth",
      "/reader",
      "/api",
      "/ranking",
      "/comunidade",
    ]) {
      expect(locs.some((l) => l.startsWith(`${SITE_URL}${bad}`))).toBe(false);
    }
  });

  it("has every collection and every curated book once, at its clean URL", () => {
    for (const c of COLLECTIONS) expect(locs).toContain(`${SITE_URL}/descobrir?categoria=${c.id}`);
    for (const b of knownBooks()) expect(locs).toContain(`${SITE_URL}/livro/${b.slug}`);
    expect(new Set(locs).size).toBe(locs.length);
    expect(locs.every((l) => l.startsWith(`${SITE_URL}/`))).toBe(true);
  });

  it("dates only the pages that say when they changed", () => {
    const dated = entries.filter((e) => e.lastmod);
    expect(dated.map((e) => e.loc).sort()).toEqual([
      `${SITE_URL}/privacidade`,
      `${SITE_URL}/termos`,
    ]);
    for (const e of dated) expect(e.lastmod).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("renderSitemap", () => {
  it("writes valid, escaped XML", () => {
    const xml = renderSitemap([
      { loc: `${SITE_URL}/a?x=1&y=2`, lastmod: "2026-12-05" },
      { loc: `${SITE_URL}/b` },
    ]);
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain(`<loc>${SITE_URL}/a?x=1&amp;y=2</loc>`);
    expect(xml).toContain("<lastmod>2026-12-05</lastmod>");
    expect(xml.match(/<url>/g)).toHaveLength(2);
  });
});

describe("page heads", () => {
  const title = (h: { meta: { title?: string }[] }) => h.meta[0].title;
  const robots = (h: ReturnType<typeof homeHead>) => h.meta.find((m) => m.name === "robots");

  it("home has the tagline title and WebSite JSON-LD", () => {
    const h = homeHead();
    expect(title(h)).toBe("BookVerse · todo livro, a um toque");
    expect(h.links).toEqual([{ rel: "canonical", href: `${SITE_URL}/` }]);
    expect(h.scripts[0].children).toContain('"@type":"WebSite"');
  });

  it("a collection gets its own title and canonical", () => {
    const h = exploreHead({ categoria: "poesia" });
    expect(title(h)).toBe("Poesia · BookVerse");
    expect(h.links).toEqual([{ rel: "canonical", href: `${SITE_URL}/descobrir?categoria=poesia` }]);
  });

  it("search results are not indexed; an unknown collection is plain Explorar", () => {
    expect(robots(exploreHead({ q: "machado" }))?.content).toBe("noindex");
    const h = exploreHead({ categoria: "nao-existe" });
    expect(title(h)).toBe("Explorar · BookVerse");
    expect(robots(h)).toBeUndefined();
    expect(h.links).toEqual([{ rel: "canonical", href: `${SITE_URL}/descobrir` }]);
  });
});
