import { createFileRoute } from "@tanstack/react-router";

import { handleTts } from "@/server/tts";

/** Natural voice for "Ouvir": GET for catalog text (cached), POST for imported files (not cached). */
export const Route = createFileRoute("/api/tts")({
  server: {
    handlers: {
      GET: ({ request }) => handleTts(request),
      // The reader's own files (EPUB/PDF): text in the body, never cached.
      POST: ({ request }) => handleTts(request),
    },
  },
});
