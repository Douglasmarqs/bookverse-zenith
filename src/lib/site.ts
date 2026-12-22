/**
 * Where the site lives and what it is called. Canonical links, the sitemap,
 * share cards and JSON-LD all build absolute URLs from SITE_URL, so moving
 * to another domain is a one-line change here (and in public/robots.txt and
 * public/llms.txt, which are static files).
 */
export const SITE_URL = "https://bookverse-zenith.vercel.app";

export const SITE_NAME = "BookVerse";

/** Between the page name and the site name in titles: "Explorar · BookVerse". */
export const TITLE_SEPARATOR = " · ";

export const SITE_TAGLINE = "todo livro, a um toque";

export const SITE_DESCRIPTION =
  "Clássicos em domínio público grátis, seus EPUBs e PDFs, leitura e áudio no mesmo lugar, com a Lumi, a coruja que lê junto com você.";

/** The default share card (public/og/bookverse.png), 1200 × 630. */
export const DEFAULT_OG_IMAGE = {
  url: `${SITE_URL}/og/bookverse.png`,
  width: 1200,
  height: 630,
  alt: "Capa de Dom Casmurro, de Machado de Assis, ao lado do texto: Dom Casmurro, grátis no BookVerse.",
} as const;
