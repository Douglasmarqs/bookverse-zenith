/** <head> of the pages whose title or canonical depends on their data. */
import { collectionById } from "./collections";
import { pageHead } from "./seo";
import { SITE_NAME, SITE_URL } from "./site";

export function homeHead() {
  return pageHead({
    description:
      "Clássicos em domínio público grátis, seus EPUBs e PDFs e um leitor confortável, com leitura em voz alta, metas, diário e a Lumi, a coruja que lê junto com você.",
    path: "/",
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: SITE_NAME,
      url: `${SITE_URL}/`,
      inLanguage: "pt-BR",
    },
  });
}

/**
 * Explorar: the home of the catalogue, a curated collection
 * (?categoria=…, a real page with its own list) or a search. Search results
 * are not indexed: they repeat the book pages and any query makes a new URL.
 */
export function exploreHead(search: { q?: string; categoria?: string; fonte?: string }) {
  const collection = collectionById(search.categoria);
  if (collection) {
    const names = collection.books.slice(0, 3).map((b) => b.title);
    return pageHead({
      name: collection.title,
      description: `${collection.title}: ${collection.books.length} livros em domínio público para ler ou ouvir grátis no ${SITE_NAME}, como ${names.join(", ")}.`,
      path: "/descobrir",
      search: { categoria: collection.id },
    });
  }
  return pageHead({
    name: search.q ? `Busca: ${search.q.slice(0, 60)}` : "Explorar",
    description:
      "Busque em Project Gutenberg, Wikisource, Standard Ebooks e Internet Archive de uma vez ou abra uma coleção. Livros grátis e legais, para ler ou baixar.",
    path: "/descobrir",
    noindex: Boolean(search.q || search.fonte),
  });
}
