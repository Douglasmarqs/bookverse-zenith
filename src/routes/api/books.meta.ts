import { createFileRoute } from "@tanstack/react-router";

/**
 * GET /api/books/meta?title=…&author=… → { meta }
 *
 * Google Books lookup for the book page (description, categories, cover),
 * done by our server instead of the browser. The browser's direct call
 * used to answer 429 (Google's keyless quota is shared and runs out),
 * which the browser always logs as a red console error. Here a refusal is
 * just `{ meta: null }`, and good answers are cached by the CDN for a day,
 * so the same title doesn't hit Google again. An optional
 * GOOGLE_BOOKS_API_KEY raises the quota.
 */
const BASE = "https://www.googleapis.com/books/v1/volumes";

interface VolumeInfo {
  title?: string;
  authors?: string[];
  imageLinks?: { thumbnail?: string };
  description?: string;
  previewLink?: string;
  averageRating?: number;
  ratingsCount?: number;
  categories?: string[];
}

export const Route = createFileRoute("/api/books/meta")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const title = (url.searchParams.get("title") ?? "").trim().slice(0, 200);
        const author = (url.searchParams.get("author") ?? "").trim().slice(0, 120);
        if (!title) return Response.json({ meta: null });

        const q = author ? `intitle:${title} inauthor:${author}` : `intitle:${title}`;
        const key = process.env.GOOGLE_BOOKS_API_KEY;
        const target = `${BASE}?q=${encodeURIComponent(q)}&maxResults=1&printType=books${key ? `&key=${encodeURIComponent(key)}` : ""}`;
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 7000);
        try {
          const r = await fetch(target, { signal: ctrl.signal });
          if (!r.ok) {
            // Over quota or unavailable: a quiet miss, retried in 10 min.
            return Response.json(
              { meta: null, unavailable: true },
              { headers: { "Cache-Control": "public, max-age=60, s-maxage=600" } },
            );
          }
          const data = (await r.json()) as { items?: { volumeInfo?: VolumeInfo }[] };
          const info = data.items?.[0]?.volumeInfo;
          const meta = info
            ? {
                title: info.title ?? title,
                author: info.authors?.join(", ") ?? author,
                cover: info.imageLinks?.thumbnail
                  ? info.imageLinks.thumbnail
                      .replace("http://", "https://")
                      .replace("zoom=1", "zoom=2")
                      .replace("&edge=curl", "")
                  : null,
                description: info.description,
                previewLink: info.previewLink,
                averageRating: info.averageRating,
                ratingsCount: info.ratingsCount,
                categories: info.categories,
              }
            : null;
          return Response.json(
            { meta },
            {
              headers: {
                "Cache-Control":
                  "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
              },
            },
          );
        } catch {
          return Response.json({ meta: null, unavailable: true });
        } finally {
          clearTimeout(timer);
        }
      },
    },
  },
});
