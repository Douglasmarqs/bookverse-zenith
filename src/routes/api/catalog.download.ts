import { createFileRoute } from "@tanstack/react-router";

import { apiError } from "@/server/api-guard";
import { catalogDownloadQuery, queryObject } from "@/server/api-schemas";
import { proxyEpub } from "@/server/catalog";

/** GET /api/catalog/download?source=wikisource&id=Dom Casmurro → EPUB */
export const Route = createFileRoute("/api/catalog/download")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const query = queryObject(new URL(request.url));
        const parsed = query ? catalogDownloadQuery.safeParse(query) : null;
        if (!parsed?.success) return apiError("Livro inválido.", 400);
        return proxyEpub(parsed.data.source, parsed.data.id);
      },
    },
  },
});
