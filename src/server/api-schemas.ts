/**
 * What each API route accepts, in one place. Every object is strict: an
 * unknown field is an error, never silently forwarded. Limits are checked
 * here *after* the body size cap in api-guard.ts, so an oversized payload
 * is refused before it is parsed or validated.
 *
 * Written with the part of zod's API that is the same in v3 and v4.
 */
import { z } from "zod";

/* --------------------------------- Lumi --------------------------------- */

/** A scanned PDF page (JPEG/PNG data URL) fits in 4 MB; the rest is text. */
export const LUMI_MAX_IMAGE = 4_000_000;
/** Under the host's own request limit (Vercel: 4.5 MB). */
export const LUMI_MAX_BODY = 4_400_000;
export const LUMI_MAX_MESSAGES = 20;

const userText = z.string().trim().min(1).max(4000);
// Lumi's own replies come back in the history; they can be longer.
const assistantText = z.string().trim().min(1).max(12_000);
const display = z.string().max(4000).optional();

const lumiMessage = z.discriminatedUnion("role", [
  z.strictObject({ role: z.literal("user"), text: userText, display }),
  z.strictObject({ role: z.literal("assistant"), text: assistantText, display }),
]);

const shortText = (max: number) => z.string().max(max).optional();

export const lumiContext = z.strictObject({
  topic: z
    .enum([
      "general",
      "question",
      "summary",
      "translation",
      "explanation",
      "character",
      "flashcards",
    ])
    .optional(),
  bookTitle: shortText(300),
  bookAuthor: shortText(200),
  chapterTitle: shortText(300),
  // The reader may send a longer passage; the prompt keeps only its start.
  chapterExcerpt: shortText(20_000),
  selectedText: shortText(6000),
  positionLabel: shortText(200),
  initialPrompt: shortText(4000),
  pageImageDataUrl: z
    .string()
    .max(LUMI_MAX_IMAGE)
    .regex(/^data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/)
    .optional(),
});

export const lumiBody = z.strictObject({
  messages: z.array(lumiMessage).min(1).max(LUMI_MAX_MESSAGES),
  context: lumiContext.nullable().optional(),
});
export type LumiBody = z.infer<typeof lumiBody>;
export type LumiContextInput = z.infer<typeof lumiContext>;

/* ---------------------------------- TTS ---------------------------------- */

/** The app sends at most 1300 characters per passage; the server speaks 1500. */
export const TTS_MAX_TEXT = 3000;
export const TTS_MAX_BODY = 16_000;

const voiceId = z
  .string()
  .regex(/^[a-z0-9-]{1,32}$/)
  .optional();
const ttsText = z.string().max(TTS_MAX_TEXT);

export const ttsQuery = z.union([
  z.strictObject({ voices: z.string().max(8) }),
  z.strictObject({ v: voiceId, t: ttsText }),
]);
export const ttsBody = z.strictObject({ v: voiceId, t: ttsText });

/* ----------------------------- link import ----------------------------- */

export const importLinkQuery = z.strictObject({
  url: z
    .string()
    .trim()
    .min(8)
    .max(2000)
    .refine((raw) => {
      try {
        const u = new URL(raw);
        return u.protocol === "https:" || u.protocol === "http:";
      } catch {
        return false;
      }
    }, "Link inválido."),
});

/* -------------------------------- catalog -------------------------------- */

const catalogSource = z.enum(["gutenberg", "wikisource", "standard", "archive"]);

export const catalogSearchQuery = z.strictObject({
  q: z.string().max(200).optional(),
  lang: z
    .string()
    .regex(/^[a-zA-Z-]{2,10}$/)
    .optional(),
  sources: z
    .string()
    .max(100)
    .optional()
    .transform((raw) =>
      (raw ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter((s): s is z.infer<typeof catalogSource> => catalogSource.safeParse(s).success),
    ),
});

export const catalogDownloadQuery = z.strictObject({
  source: catalogSource,
  id: z.string().trim().min(1).max(300),
});

/* --------------------------------- helpers --------------------------------- */

/** URLSearchParams → plain object. A repeated key is refused (ambiguous). */
export function queryObject(url: URL): Record<string, string> | null {
  const out: Record<string, string> = {};
  for (const [k, v] of url.searchParams) {
    if (k in out) return null;
    out[k] = v;
  }
  return out;
}

/** First validation problem, short and safe to show (no echo of input). */
export function firstIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Pedido inválido.";
  if (issue.code === "unrecognized_keys" && "keys" in issue) {
    return `Campo não aceito: ${(issue.keys as string[]).slice(0, 3).join(", ")}`.slice(0, 120);
  }
  const where = issue.path.length ? issue.path.map((p) => String(p)).join(".") : "pedido";
  return `Campo inválido: ${where}`.slice(0, 120);
}
