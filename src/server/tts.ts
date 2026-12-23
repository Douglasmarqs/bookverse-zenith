/**
 * Natural voices for "Ouvir": each passage (a few sentences) is spoken by a neural model on
 * Vercel AI Gateway and returned as MP3. Identical sentences are cached by
 * the CDN for a year, so a book that many people listen to is only paid
 * for once. Per-address limits keep one listener from running up the bill;
 * set TTS_DISABLED=1 to switch the feature off (the app falls back to the
 * device's own voice).
 */

/**
 * ElevenLabs Multilingual is the most natural Portuguese on the gateway.
 * The same ElevenLabs voice id works on every ElevenLabs model, so when
 * one model is at its rate limit the next one keeps the *same* voice; the
 * OpenAI voice is only the last resort. TTS_MODEL forces a single model.
 *
 * The gateway allows a few requests per minute *per model*, so every
 * model in the chain adds listening capacity (the app asks for ~1½ min of
 * audio per request, under one request a minute per listener).
 */
import { firstIssue, queryObject, ttsBody, ttsQuery, TTS_MAX_BODY } from "./api-schemas";
import { apiError, clientIp, createRateLimiter, isCrossSite, readJsonBody } from "./api-guard";

const ELEVEN_CHAIN = [
  "elevenlabs/eleven-multilingual-v2",
  "elevenlabs/eleven-v4",
  "elevenlabs/eleven-v3",
  "elevenlabs/eleven-v4-turbo",
  "elevenlabs/eleven-flash-v2.5",
];

export interface NaturalVoice {
  id: string;
  label: string;
  hint: string;
  /** Provider voice id (ElevenLabs). */
  voice: string;
  /** OpenAI voice used when every ElevenLabs model is busy. */
  backup: "nova" | "onyx" | "shimmer" | "echo";
  /** Kept out of the picker (still callable by id). */
  hidden?: boolean;
  /** Speak only with this model (e.g. Gemini voices, which are names). */
  model?: string;
  /** How to read, in words (models that take instructions). */
  style?: string;
}

const NARRATOR =
  "Leia em português do Brasil como um narrador de audiolivro: voz calma e natural, ritmo tranquilo, pausas nas vírgulas e nos pontos.";

/** Voices offered to listeners, best for Brazilian Portuguese first. */
export const NATURAL_VOICES: NaturalVoice[] = [
  {
    id: "bella",
    label: "Bella",
    hint: "Feminina, calorosa",
    voice: "hpp4J3VqNfWAUOO0d1Us",
    backup: "nova",
  },
  {
    id: "daniel",
    label: "Daniel",
    hint: "Masculina, grave · narrador",
    voice: "onwK4e9ZLuTAKqWW03F9",
    backup: "onyx",
  },
  {
    id: "sarah",
    label: "Sarah",
    hint: "Feminina, suave",
    voice: "EXAVITQu4vr4xnSDxMaL",
    backup: "shimmer",
  },
  {
    id: "george",
    label: "George",
    hint: "Masculina, contador de histórias",
    voice: "JBFqnCBsd6RMkjVDRZzb",
    backup: "echo",
  },
  {
    id: "lily",
    label: "Lily",
    hint: "Feminina, clara",
    voice: "pFZP5JQG7iQjIQuC4Bku",
    backup: "nova",
  },
  {
    id: "roger",
    label: "Roger",
    hint: "Masculina, tranquila",
    voice: "CwhRBWXzGAHq8TQ4Fs17",
    backup: "echo",
  },
  // Gemini Flash TTS, for side-by-side tests (not in the picker yet).
  ...(
    [
      ["g-kore", "Kore", "Feminina, firme"],
      ["g-sulafat", "Sulafat", "Feminina, calorosa"],
      ["g-charon", "Charon", "Masculina, informativa"],
      ["g-iapetus", "Iapetus", "Masculina, clara"],
    ] as const
  ).map(([id, label, hint]) => ({
    id,
    label,
    hint,
    voice: label,
    backup: "nova" as const,
    hidden: true,
    model: "google/gemini-3.8-flash-tts",
    style: NARRATOR,
  })),
  // Earlier ids, so a saved choice keeps working.
  {
    id: "nova",
    label: "Nova",
    hint: "",
    voice: "hpp4J3VqNfWAUOO0d1Us",
    backup: "nova",
    hidden: true,
  },
  {
    id: "onyx",
    label: "Onyx",
    hint: "",
    voice: "onwK4e9ZLuTAKqWW03F9",
    backup: "onyx",
    hidden: true,
  },
  {
    id: "shimmer",
    label: "Shimmer",
    hint: "",
    voice: "EXAVITQu4vr4xnSDxMaL",
    backup: "shimmer",
    hidden: true,
  },
  {
    id: "echo",
    label: "Echo",
    hint: "",
    voice: "JBFqnCBsd6RMkjVDRZzb",
    backup: "echo",
    hidden: true,
  },
];

/** Models that just answered 429, and until when to skip them. */
const busyUntil = new Map<string, number>();

function attempts(v: NaturalVoice): { model: string; voice: string; style?: string }[] {
  if (v.model) return [{ model: v.model, voice: v.voice, style: v.style }];
  const forced = process.env.TTS_MODEL;
  if (forced) return [{ model: forced, voice: forced.startsWith("openai/") ? v.backup : v.voice }];
  return [
    ...ELEVEN_CHAIN.map((model) => ({ model, voice: v.voice })),
    { model: "openai/tts-1", voice: v.backup },
  ];
}

/** One passage: about 1½ minutes of speech (the app sends ≤ 1300). */
const MAX_CHARS = 1500;
/** Out of credit / no access: stop offering natural voices for a while. */
let restingUntil = 0;
/** Passages per address per hour (several hours of listening). */
const HOURLY_LIMIT = 240;
const hourly = createRateLimiter({ limit: HOURLY_LIMIT, windowMs: 3_600_000 });
/** Bursts: the app asks for about one passage a minute while listening. */
const burst = createRateLimiter({ limit: 20, windowMs: 60_000 });

function gatewayKey(request: Request): string | null {
  return (
    process.env.AI_GATEWAY_API_KEY ||
    request.headers.get("x-vercel-oidc-token") ||
    process.env.VERCEL_OIDC_TOKEN ||
    null
  );
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

class GatewayError extends Error {
  constructor(
    public status: number,
    detail: string,
    public retryAfter = 0,
  ) {
    super(`gateway ${status} ${detail}`);
  }
}

async function synthesize(
  key: string,
  v: { model: string; voice: string; style?: string },
  text: string,
): Promise<{ audio: ArrayBuffer; type: string }> {
  const res = await fetch("https://ai-gateway.vercel.sh/v4/ai/speech-model", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "ai-gateway-protocol-version": "0.0.1",
      "ai-speech-model-specification-version": "4",
      "ai-model-id": v.model,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      text,
      voice: v.voice,
      outputFormat: "mp3",
      language: "pt",
      ...(v.style ? { instructions: v.style } : {}),
    }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 300);
    const after = Number(/Retry after (\d+)s/i.exec(detail)?.[1] ?? res.headers.get("retry-after"));
    throw new GatewayError(res.status, detail, Number.isFinite(after) ? after : 0);
  }
  const data = (await res.json()) as {
    audio?: string | { data?: string; mediaType?: string };
    mediaType?: string;
  };
  const b64 = typeof data.audio === "string" ? data.audio : data.audio?.data;
  if (!b64) throw new Error("gateway returned no audio");
  const buf = Buffer.from(b64, "base64");
  const audio = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  return { audio, type: audioType(buf, data) };
}

/** MP3 is asked for, but some models answer WAV: label what came back. */
function audioType(buf: Buffer, data: { audio?: unknown; mediaType?: string }): string {
  const declared =
    data.mediaType ??
    (typeof data.audio === "object" && data.audio
      ? (data.audio as { mediaType?: string }).mediaType
      : undefined);
  if (buf.subarray(0, 4).toString("latin1") === "RIFF") return "audio/wav";
  if (buf.subarray(0, 4).toString("latin1") === "OggS") return "audio/ogg";
  return declared?.startsWith("audio/") ? declared : "audio/mpeg";
}

/** GET  /api/tts?v=nova&t=Texto → audio/mpeg, cached by the CDN. Only for
 *       public-domain catalog text, where a shared cache saves money.
 *  POST /api/tts {v, t}          → audio/mpeg, never cached. For the
 *       reader's own files: the text stays out of URLs (and so out of
 *       request logs) and the audio is not kept anywhere.
 *  GET  /api/tts?voices=1        → { voices } (empty when unavailable) */
export async function handleTts(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const key = gatewayKey(request);
  const enabled = !!key && process.env.TTS_DISABLED !== "1" && Date.now() > restingUntil;

  const query = queryObject(url);
  const q = query ? ttsQuery.safeParse(query) : null;
  if (!q?.success) return apiError(q ? firstIssue(q.error) : "Pedido inválido.", 400);

  if ("voices" in q.data) {
    return json(
      {
        voices: enabled
          ? NATURAL_VOICES.filter((v) => !v.hidden).map(({ id, label, hint }) => ({
              id,
              label,
              hint,
            }))
          : [],
      },
      200,
      { "Cache-Control": "public, max-age=300, s-maxage=300" },
    );
  }
  if (!enabled) return json({ error: "not-configured" }, 503);
  if (isCrossSite(request)) return apiError("Pedido de outro site.", 403);

  const isPrivate = request.method === "POST";
  let rawText = "";
  let voiceId: string | undefined;
  if (isPrivate) {
    // The reader's own text travels only in the body, never in the URL.
    if (url.search) return apiError("Envie o texto só no corpo.", 400);
    const read = await readJsonBody(request, TTS_MAX_BODY);
    if (!read.ok) return apiError(read.error, read.status);
    const body = ttsBody.safeParse(read.data);
    if (!body.success) return apiError(firstIssue(body.error), 400);
    rawText = body.data.t;
    voiceId = body.data.v;
  } else {
    rawText = q.data.t;
    voiceId = q.data.v;
  }
  const text = rawText.replace(/\s+/g, " ").trim().slice(0, MAX_CHARS);
  const voice = NATURAL_VOICES.find((v) => v.id === voiceId) ?? NATURAL_VOICES[0]!;
  if (!text) return json({ error: "Texto vazio." }, 400);

  const ip = clientIp(request);
  if (burst.hit(ip) || hourly.hit(ip)) {
    return json({ error: "limit" }, 429, {
      "Retry-After": String(Math.max(burst.retryAfter(ip), hourly.retryAfter(ip), 1)),
    });
  }

  let lastError = "";
  let outOfCredit = false;
  let busyFor = 0;
  for (const attempt of attempts(voice)) {
    if ((busyUntil.get(attempt.model) ?? 0) > Date.now()) continue;
    try {
      const { audio, type } = await synthesize(key, attempt, text);
      return new Response(audio, {
        headers: {
          "Content-Type": type,
          "Content-Length": String(audio.byteLength),
          // Public-domain passage + voice → same audio: let the CDN keep it.
          // The reader's own files: nobody keeps it.
          "Cache-Control": isPrivate
            ? "private, no-store, max-age=0"
            : "public, max-age=604800, s-maxage=31536000, immutable",
          "X-TTS-Model": attempt.model,
        },
      });
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      const status = err instanceof GatewayError ? err.status : 0;
      // The reader's own files: status only, never anything that could
      // carry their text. Public catalog text: the gateway's reason too.
      console.error(
        "[tts]",
        attempt.model,
        status || lastError.slice(0, 80),
        isPrivate ? "" : lastError.slice(0, 240),
      );
      if (status === 429) {
        const wait = err instanceof GatewayError && err.retryAfter ? err.retryAfter : 20;
        busyUntil.set(attempt.model, Date.now() + wait * 1000);
        busyFor = busyFor ? Math.min(busyFor, wait) : wait;
      } else if (status === 401 || status === 402) {
        outOfCredit = true;
        break;
      } else if (status === 403) {
        // No access to this model on this plan: skip it for a while.
        busyUntil.set(attempt.model, Date.now() + 30 * 60_000);
      }
    }
  }
  // Out of credit: stop offering natural voices for a while (the app
  // falls back to the device's own voice).
  if (outOfCredit) restingUntil = Date.now() + 30 * 60_000;
  // Every model busy (now or from an earlier 429): tell the app how long to
  // wait, so it reads with the device voice meanwhile and comes back.
  const soonest = Math.min(...attempts(voice).map((a) => busyUntil.get(a.model) ?? 0));
  if (!outOfCredit && (busyFor || soonest > Date.now())) {
    const wait = busyFor || Math.ceil((soonest - Date.now()) / 1000);
    return json({ error: "busy", retryAfter: wait }, 429, { "Retry-After": String(wait) });
  }
  // The provider's message stays in the server log, not in the answer.
  return json({ error: "unavailable" }, 502);
}
