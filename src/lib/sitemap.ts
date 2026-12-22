/**
 * /sitemap.xml: the public pages, the curated collections and every curated
 * book at its canonical URL. Personal pages, the reader and search results
 * stay out (they are noindex).
 */
import { bookPageInfo, knownBooks } from "./book-seo";
import { COLLECTIONS } from "./collections";
import { canonicalUrl } from "./seo";

export interface SitemapEntry {
  loc: string;
  /** YYYY-MM-DD, only when the page states when it changed. */
  lastmod?: string;
}

/** Indexable pages. lastmod only where the page itself carries a date. */
export const PUBLIC_PAGES: { path: string; lastmod?: string }[] = [
  { path: "/" },
  { path: "/descobrir" },
  { path: "/adicionar" },
  { path: "/desafios" },
  { path: "/sobre" },
  { path: "/contato" },
  // "Atualizada em 5 de dezembro de 2026" / "Atualizados em 4 de dezembro de 2026".
  { path: "/privacidade", lastmod: "2026-12-05" },
  { path: "/termos", lastmod: "2026-12-04" },
];

export function sitemapEntries(): SitemapEntry[] {
  const entries: SitemapEntry[] = PUBLIC_PAGES.map((p) => ({
    loc: canonicalUrl(p.path),
    ...(p.lastmod ? { lastmod: p.lastmod } : {}),
  }));
  for (const c of COLLECTIONS) {
    entries.push({ loc: canonicalUrl("/descobrir", { categoria: c.id }) });
  }
  const seen = new Set(entries.map((e) => e.loc));
  for (const b of knownBooks()) {
    const loc = bookPageInfo({ title: b.title, author: b.author }, b.slug).url;
    if (seen.has(loc)) continue;
    seen.add(loc);
    entries.push({ loc });
  }
  return entries;
}

const xmlEscape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!,
  );

export function renderSitemap(entries: SitemapEntry[]): string {
  const urls = entries
    .map(
      (e) =>
        `  <url>\n    <loc>${xmlEscape(e.loc)}</loc>\n` +
        (e.lastmod ? `    <lastmod>${e.lastmod}</lastmod>\n` : "") +
        `  </url>`,
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}
