import { createFileRoute } from "@tanstack/react-router";

import { renderSitemap, sitemapEntries } from "@/lib/sitemap";

/** GET /sitemap.xml: public pages, collections and curated books. */
export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: () =>
        new Response(renderSitemap(sitemapEntries()), {
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=3600, s-maxage=86400",
          },
        }),
    },
  },
});
