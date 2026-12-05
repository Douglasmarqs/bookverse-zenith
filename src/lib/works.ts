/**
 * A "work" is a book regardless of the copy someone reads: the Gutenberg
 * edition, a Wikisource download, an EPUB or PDF imported from the phone —
 * all of "Dom Casmurro" by Machado de Assis is the same work, so readers
 * end up in the same conversation in the community.
 *
 * The key is the title without subtitle/edition noise plus the author's
 * last name, folded so spelling variants of old editions meet:
 * "Innocencia" = "Inocência", "O Atheneu" = "Ateneu", "Queiroz" = "Queirós".
 */
import { cleanTitle, niceAuthor } from "./catalog-shared";

function fold(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Old Portuguese spellings and transliterations: th→t, ph→f, y→i, z→s,
// and doubled letters (Innocencia, Casmurro…) collapse to one.
function soften(s: string) {
  return s
    .replace(/th/g, "t")
    .replace(/ph/g, "f")
    .replace(/y/g, "i")
    .replace(/z/g, "s")
    .replace(/([a-z])\1+/g, "$1");
}

const ARTICLE = /^(o|a|os|as|um|uma|the|an?|le|la|les|el|los|las|il|lo|der|die|das)\s+/;

/** The title as readers name it: no subtitle, edition or volume noise. */
export function workTitle(title: string, author = ""): string {
  const base = cleanTitle(title, author)
    .replace(/\s*\[[^\]]*\]\s*/g, " ")
    .split(/\s*[:;]\s+|\s+[-–—]\s+|\s*\(/)[0]!
    .trim();
  return base || title.trim();
}

export function workKey(title: string, author?: string | null): string {
  const t = soften(fold(workTitle(title, author ?? "")).replace(ARTICLE, ""));
  const who = fold(niceAuthor(author ?? ""))
    .split(" ")
    .filter((w) => w.length > 1 && !/^(jr|junior|filho|neto)$/.test(w));
  const last = soften(who[who.length - 1] ?? "");
  const key = `${t.replace(/ /g, "-")}${last ? `--${last}` : ""}`.slice(0, 120);
  return key || "sem-titulo";
}
