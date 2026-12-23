import { createFileRoute } from "@tanstack/react-router";

import { apiError } from "@/server/api-guard";
import { catalogSearchQuery, firstIssue, queryObject } from "@/server/api-schemas";
import { searchCatalog } from "@/server/catalog";

/** GET /api/catalog/search?q=…&lang=pt&sources=gutenberg,wikisource */
export const Route = createFileRoute("/api/catalog/search")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const query = queryObject(new URL(request.url));
        const parsed = query ? catalogSearchQuery.safeParse(query) : null;
        if (!parsed?.success) {
          return apiError(parsed ? firstIssue(parsed.error) : "Busca inválida.", 400);
        }
        const q = (parsed.data.q ?? "").trim().slice(0, 120);
        if (q.length < 2) return Response.json({ results: [], sources: {} });
        const data = await searchCatalog(q, {
          lang: parsed.data.lang ?? null,
          sources: parsed.data.sources,
        });
        return Response.json(data, {
          headers: {
            "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
          },
        });
      },
    },
  },
});
