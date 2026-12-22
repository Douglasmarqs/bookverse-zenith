import { createFileRoute } from "@tanstack/react-router";

import { apiError, clientIp, createRateLimiter, isCrossSite } from "@/server/api-guard";
import { firstIssue, importLinkQuery, queryObject } from "@/server/api-schemas";
import { importLink } from "@/server/link-import";

/** Each import can move up to 60 MB through the server. */
const limiter = createRateLimiter({ limit: 30, windowMs: 10 * 60_000 });

/** GET /api/import/link?url=https://… → the file, streamed */
export const Route = createFileRoute("/api/import/link")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (isCrossSite(request)) return apiError("Pedido de outro site.", 403);
        const query = queryObject(new URL(request.url));
        const parsed = query ? importLinkQuery.safeParse(query) : null;
        if (!parsed?.success) {
          return apiError(parsed ? firstIssue(parsed.error) : "Link inválido.", 400);
        }
        const ip = clientIp(request);
        if (limiter.hit(ip)) {
          return apiError("Muitos links seguidos. Espere alguns minutos.", 429, {
            "Retry-After": String(limiter.retryAfter(ip)),
          });
        }
        return importLink(parsed.data.url);
      },
    },
  },
});
