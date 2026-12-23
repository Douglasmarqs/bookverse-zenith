/**
 * Page <head> for search engines and link previews: one title, one
 * description, a canonical URL without tracking parameters, Open Graph and
 * Twitter cards. Routes call pageHead() from their `head:` option.
 *
 * TanStack merges meta tags by `name`/`property` with the deepest route
 * winning, but it keeps every <link>, so the canonical link must only come
 * from the page (never from __root).
 */
import type React from "react";
import { defaultStringifySearch } from "@tanstack/react-router";

import { DEFAULT_OG_IMAGE, SITE_NAME, SITE_TAGLINE, SITE_URL, TITLE_SEPARATOR } from "./site";

export interface OgImage {
  url: string;
  /** Leave the size out when it isn't known (an external cover). */
  width?: number;
  height?: number;
  alt?: string;
}

type MetaTag = React.JSX.IntrinsicElements["meta"];
type LinkTag = React.JSX.IntrinsicElements["link"];
type ScriptTag = React.JSX.IntrinsicElements["script"];
type JsonLd = Record<string, unknown>;

export interface PageHeadTags {
  meta: MetaTag[];
  links: LinkTag[];
  scripts: ScriptTag[];
}

/**
 * JSON for a <script type="application/ld+json">. Titles come from the URL,
 * so "<" is escaped: a "</script>" in a title can't close the tag.
 */
export function jsonLdText(data: JsonLd): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

/** Dashes read as an em dash separator in titles; use a comma instead. */
export function noDash(text: string): string {
  return text
    .replace(/\s*[—–]\s*/g, ", ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Alt text of a book cover: "Capa de Dom Casmurro, de Machado de Assis". */
export function coverAlt(title: string, author?: string | null): string {
  const t = title.trim() || "livro";
  const a = (author ?? "").trim();
  return a ? `Capa de ${t}, de ${a}` : `Capa de ${t}`;
}

/** "Explorar · BookVerse"; the home page gets the tagline instead. */
export function pageTitle(name?: string): string {
  const clean = name ? noDash(name) : "";
  return clean
    ? `${clean}${TITLE_SEPARATOR}${SITE_NAME}`
    : `${SITE_NAME}${TITLE_SEPARATOR}${SITE_TAGLINE}`;
}

/** Cut a description at a word boundary so previews don't end mid-word. */
export function clampDescription(text: string, max = 160): string {
  const clean = noDash(text);
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:]+$/, "")}…`;
}

const TRACKING =
  /^(utm_[a-z_]+|fbclid|gclid|gbraid|wbraid|dclid|msclkid|mc_cid|mc_eid|igshid|yclid|_ga|_gl|ref|ref_src|si)$/i;

/** True for analytics/ads parameters that never change what a page shows. */
export function isTrackingParam(key: string): boolean {
  return TRACKING.test(key);
}

/** "/sobre/" → "/sobre"; drops any query or hash that slipped into the path. */
export function normalizePath(path: string): string {
  let p = (path || "/").split(/[?#]/)[0];
  if (!p.startsWith("/")) p = `/${p}`;
  p = p.replace(/\/{2,}/g, "/");
  if (p.length > 1) p = p.replace(/\/+$/, "");
  return p;
}

/**
 * Absolute canonical URL. `search` lists only the parameters the page needs
 * to show the same thing (in that order); empty values and tracking
 * parameters are dropped. Values are encoded the way the router reads them,
 * so a number-like id stays a string ("55752" → %2255752%22).
 */
export function canonicalUrl(
  path: string,
  search?: Record<string, string | null | undefined>,
): string {
  const kept: Record<string, string> = {};
  for (const [key, value] of Object.entries(search ?? {})) {
    if (value == null || value === "" || isTrackingParam(key)) continue;
    kept[key] = value;
  }
  return `${SITE_URL}${normalizePath(path)}${defaultStringifySearch(kept)}`;
}

/** A site path ("/og/x.png") or an absolute URL, as an absolute URL. */
export function absoluteUrl(pathOrUrl: string): string {
  return /^https?:\/\//i.test(pathOrUrl) ? pathOrUrl : `${SITE_URL}${normalizePath(pathOrUrl)}`;
}

/** Large card only for a wide image; a portrait cover gets the small card. */
export function twitterCardFor(image: OgImage): "summary_large_image" | "summary" {
  if (!image.width || !image.height) return "summary";
  return image.width / image.height >= 1.5 && image.width >= 600
    ? "summary_large_image"
    : "summary";
}

export interface PageHeadInput {
  /** Page name; the title becomes "name · BookVerse". Omit on the home page. */
  name?: string;
  /** A full title, when the page wants something other than "name · BookVerse". */
  title?: string;
  description: string;
  /** Path of the canonical URL ("/descobrir"). */
  path: string;
  /** Parameters the canonical URL keeps (see canonicalUrl). */
  search?: Record<string, string | null | undefined>;
  /** Title for link previews, when different from the page title. */
  ogTitle?: string;
  image?: OgImage;
  type?: "website" | "book" | "article";
  /** Personal pages, the reader and internal search results. */
  noindex?: boolean;
  jsonLd?: JsonLd;
}

/** Everything a route's `head:` returns. */
export function pageHead(input: PageHeadInput): PageHeadTags {
  const title = input.title ? noDash(input.title) : pageTitle(input.name);
  const description = clampDescription(input.description);
  const ogTitle = input.ogTitle ? noDash(input.ogTitle) : title;
  const image = input.image ?? DEFAULT_OG_IMAGE;
  const url = canonicalUrl(input.path, input.search);

  const meta: MetaTag[] = [
    { title },
    { name: "description", content: description },
    { property: "og:title", content: ogTitle },
    { property: "og:description", content: description },
    { property: "og:type", content: input.type ?? "website" },
    { property: "og:image", content: absoluteUrl(image.url) },
  ];
  if (image.width && image.height) {
    meta.push(
      { property: "og:image:width", content: String(image.width) },
      { property: "og:image:height", content: String(image.height) },
    );
  }
  if (image.alt) meta.push({ property: "og:image:alt", content: image.alt });
  meta.push(
    { name: "twitter:card", content: twitterCardFor(image) },
    { name: "twitter:title", content: ogTitle },
    { name: "twitter:description", content: description },
    { name: "twitter:image", content: absoluteUrl(image.url) },
  );
  if (image.alt) meta.push({ name: "twitter:image:alt", content: image.alt });

  const links: LinkTag[] = [];
  const scripts: ScriptTag[] = [];
  if (input.noindex) {
    meta.push({ name: "robots", content: "noindex" });
  } else {
    meta.push({ property: "og:url", content: url });
    links.push({ rel: "canonical", href: url });
    if (input.jsonLd) {
      scripts.push({ type: "application/ld+json", children: jsonLdText(input.jsonLd) });
    }
  }
  return { meta, links, scripts };
}
