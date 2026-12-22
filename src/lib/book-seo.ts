/**
 * What search engines and link previews get for a book page (/livro/$slug):
 * the canonical URL, title, description, share image and JSON-LD.
 *
 * "Known" books are the ones we curate (src/lib/collections.ts and the
 * Lumi picks in src/lib/editorial.ts): their bare slug opens the checked
 * copy, so their canonical URL is the clean /livro/<slug>. Any other book
 * needs its title and copy in the query string to open the same thing.
 */
import type { CatalogSource } from "./catalog-shared";
import { COLLECTIONS, pinnedCopy } from "./collections";
import { LUMI_PICKS } from "./editorial";
import { slugFor } from "./library";
import { OG_BOOK_CARDS } from "./og-cards.gen";
import { DEFAULT_OG_IMAGE, SITE_NAME } from "./site";
import { canonicalUrl, coverAlt, pageHead, type OgImage } from "./seo";

export interface KnownBook {
  slug: string;
  title: string;
  author: string;
  /** Language of the copy the page opens. */
  lang: "pt" | "en";
  /** The copy the bare slug opens. */
  source: CatalogSource;
  id: string;
  minutes?: number;
}

const SOURCE_LABEL: Record<CatalogSource, string> = {
  gutenberg: "Project Gutenberg",
  wikisource: "Wikisource",
  standard: "Standard Ebooks",
  archive: "Internet Archive",
};

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/** The slug our links use: /livro/dom-casmurro-machado-de-assis. */
export function bookSlug(title: string, author?: string): string {
  return slugFor(title, author || undefined) || "livro";
}

let known: KnownBook[] | null = null;

/** Every curated book once: the collections first, then the Lumi picks. */
export function knownBooks(): KnownBook[] {
  if (known) return known;
  const seen = new Set<string>();
  const list: KnownBook[] = [];
  for (const c of COLLECTIONS) {
    for (const b of c.books) {
      const slug = bookSlug(b.title, b.author);
      if (seen.has(slug)) continue;
      seen.add(slug);
      list.push({
        slug,
        title: b.title,
        author: b.author,
        lang: b.lang,
        minutes: b.minutes,
        ...pinnedCopy(b),
      });
    }
  }
  for (const p of LUMI_PICKS) {
    const slug = bookSlug(p.title, p.author);
    if (seen.has(slug)) continue;
    seen.add(slug);
    list.push({
      slug,
      title: p.title,
      author: p.author,
      lang: p.lang,
      minutes: p.minutes,
      source: "gutenberg",
      id: String(p.gutenbergId),
    });
  }
  known = list;
  return list;
}

/** A curated book by title (and author, when given). */
export function findKnownBook(title: string, author?: string): KnownBook | undefined {
  const t = norm(title);
  const a = author ? norm(author) : "";
  return knownBooks().find((b) => norm(b.title) === t && (!a || norm(b.author) === a));
}

/** The copy a curated book opens, for a link that carries no copy of its own. */
export function knownCopy(
  title: string,
  author?: string,
): { source: CatalogSource; id: string } | null {
  const b = findKnownBook(title, author);
  return b ? { source: b.source, id: b.id } : null;
}

const SMALL_WORDS = new Set([
  "de",
  "da",
  "do",
  "das",
  "dos",
  "e",
  "o",
  "a",
  "os",
  "as",
  "no",
  "na",
  "em",
]);

/**
 * A shared or typed link may carry only the slug (/livro/dom-casmurro or
 * /livro/dom-casmurro-machado-de-assis). Recover the real title/author from
 * our curated lists, or un-slug it.
 */
export function resolveSlug(slug: string): { title: string; author: string } {
  let s = "";
  try {
    s = decodeURIComponent(slug || "").toLowerCase();
  } catch {
    s = (slug || "").toLowerCase();
  }
  if (!s) return { title: "Livro", author: "" };
  const books = knownBooks();
  const hit =
    books.find((b) => b.slug === s) ??
    books.find((b) => slugFor(b.title) === s) ??
    books.find((b) => s.startsWith(slugFor(b.title) + "-"));
  if (hit) return { title: hit.title, author: hit.author };
  const words = s.split("-").filter(Boolean);
  return {
    title: words
      .map((w, i) => (i > 0 && SMALL_WORDS.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
      .join(" "),
    author: "",
  };
}

/** The search params of /livro/$slug, as the route validates them. */
export interface BookSearch {
  title?: string;
  author?: string;
  source?: CatalogSource;
  id?: string;
  cover?: string;
}

export interface BookPageInfo {
  title: string;
  author: string;
  known?: KnownBook;
  source?: CatalogSource;
  id?: string;
  /** Has a free copy we can point to (a curated book, or a source + id). */
  free: boolean;
  /** Canonical path and the query it keeps. */
  path: string;
  search: Record<string, string | undefined>;
  url: string;
}

/** What the page shows, and the smallest URL that shows the same thing. */
export function bookPageInfo(search: BookSearch, slugParam: string): BookPageInfo {
  const fromSlug = search.title ? null : resolveSlug(slugParam);
  const title = (search.title || fromSlug?.title || "Livro").trim();
  const author = (search.author ?? fromSlug?.author ?? "").trim();
  const known = findKnownBook(title, author || undefined);
  const source = search.source && search.id ? search.source : known?.source;
  const id = search.source && search.id ? search.id : known?.id;
  if (known) {
    const path = `/livro/${known.slug}`;
    return {
      title: known.title,
      author: known.author,
      known,
      source,
      id,
      free: true,
      path,
      search: {},
      url: canonicalUrl(path),
    };
  }
  const path = `/livro/${bookSlug(title, author)}`;
  const query = {
    title,
    author: author || undefined,
    source: source && id ? source : undefined,
    id: source && id ? id : undefined,
  };
  return {
    title,
    author,
    source,
    id,
    free: Boolean(source && id),
    path,
    search: query,
    url: canonicalUrl(path, query),
  };
}

/** Hosts whose cover images we already show on the page. */
const COVER_HOSTS =
  /(^|\.)(gutenberg\.org|archive\.org|standardebooks\.org|wikimedia\.org|openlibrary\.org|books\.google\.com|googleusercontent\.com|googleapis\.com)$/i;

export function isTrustedCover(url: string | undefined | null): url is string {
  if (!url) return false;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && COVER_HOSTS.test(u.hostname);
  } catch {
    return false;
  }
}

const byLine = (title: string, author: string) => (author ? `${title}, de ${author}` : title);

/**
 * The share image: our 1200 × 630 card for curated books (generated by
 * scripts/og-images.mjs), else the real cover from the link, else the
 * site's card. WhatsApp, Facebook and X don't read SVG, so the cards are
 * PNG files made ahead of time.
 */
export function bookOgImage(info: BookPageInfo, cover?: string): OgImage {
  const label = coverAlt(info.title, info.author);
  if (info.known && OG_BOOK_CARDS.has(info.known.slug)) {
    return { url: `/og/livros/${info.known.slug}.png`, width: 1200, height: 630, alt: label };
  }
  if (isTrustedCover(cover)) return { url: cover, alt: label };
  return DEFAULT_OG_IMAGE;
}

/** "cerca de 4 h de leitura" / "cerca de 50 min de leitura". */
export function readingTime(minutes?: number): string | null {
  if (!minutes || minutes <= 0) return null;
  if (minutes < 60) return `cerca de ${Math.max(5, Math.round(minutes / 5) * 5)} min de leitura`;
  return `cerca de ${Math.round(minutes / 60)} h de leitura`;
}

export function bookDescription(info: BookPageInfo): string {
  const who = byLine(info.title, info.author);
  // "Leia Dom Casmurro, de Machado de Assis, grátis": the by-line is an aside.
  const reads = `Leia ${who}${info.author ? "," : ""} grátis`;
  if (info.known) {
    const edition = info.known.lang === "pt" ? "edição em português" : "edição em inglês";
    const time = readingTime(info.known.minutes);
    return `${reads}: ${edition}, em domínio público, para ler ou ouvir no celular.${time ? ` ${time.charAt(0).toUpperCase()}${time.slice(1)}.` : ""}`;
  }
  if (info.free && info.source) {
    return `${reads}, numa cópia livre do ${SOURCE_LABEL[info.source]}, para ler ou ouvir no celular com o ${SITE_NAME}.`;
  }
  return `${who}: onde ler de graça, fontes livres e conversas de leitores no ${SITE_NAME}.`;
}

/** schema.org Book. No ratings: there aren't enough real reviews to show. */
export function bookJsonLd(info: BookPageInfo, image: OgImage): Record<string, unknown> {
  const data: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Book",
    name: info.title,
    url: info.url,
    image: image.url.startsWith("/") ? canonicalUrl(image.url) : image.url,
  };
  if (info.author) data.author = { "@type": "Person", name: info.author };
  if (info.known) data.inLanguage = info.known.lang;
  if (info.free) {
    data.isAccessibleForFree = true;
    data.bookFormat = "https://schema.org/EBook";
  }
  if (info.known) {
    // Curated books are public domain in Brazil (see collections.ts).
    data.license = "https://creativecommons.org/publicdomain/mark/1.0/";
    data.copyrightNotice = "Obra em domínio público no Brasil.";
  }
  return data;
}

/** The `head:` of /livro/$slug. */
export function bookHead(search: BookSearch, slugParam: string) {
  const info = bookPageInfo(search, slugParam);
  const image = bookOgImage(info, search.cover);
  return pageHead({
    name: byLine(info.title, info.author),
    ogTitle: byLine(info.title, info.author),
    description: bookDescription(info),
    path: info.path,
    search: info.search,
    image,
    type: "book",
    // A book we can't point to a free copy of is a thin page (and any typed
    // slug makes one), so only curated books and real copies are indexed.
    noindex: !info.free,
    jsonLd: bookJsonLd(info, image),
  });
}
