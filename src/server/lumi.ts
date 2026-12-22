/**
 * Lumi on our own server: same prompt and limits as the Firebase function,
 * but works for everyone (no account or anonymous sign-in needed). Uses
 * GROQ_API_KEY from the host's environment; without it, answers 503 and
 * the app falls back to the Firebase function.
 */
import { lumiBody, firstIssue, LUMI_MAX_BODY, type LumiContextInput } from "./api-schemas";
import {
  apiError,
  clientIp,
  createRateLimiter,
  isCrossSite,
  readJsonBody,
  requestUser,
} from "./api-guard";

const MODEL = "openai/gpt-oss-120b";
const VISION_MODEL = "qwen/qwen3.6-27b";

type Ctx = LumiContextInput;

/** Per address (shared by everyone behind it) and, when the app sends a
 * verified Firebase token, per account instead. */
const byIp = createRateLimiter({ limit: 20, windowMs: 60_000 });
const byUser = createRateLimiter({ limit: 30, windowMs: 60_000 });
const MAX_REPLY = 12_000;

const s = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

function systemPrompt(c: Ctx | null): string {
  let p =
    "Você é Lumi, uma coruja bibliotecária e companhia de leitura dentro do app BookVerse. " +
    "Seu tom é caloroso, culto e conciso — respostas curtas e úteis, sem enrolação, em português do Brasil. " +
    "Você ajuda a resumir capítulos, explicar trechos difíceis, dar contexto histórico/cultural e recomendar livros parecidos. " +
    "Você também pode identificar personagens apenas pelo contexto fornecido, criar perguntas de revisão e flashcards curtos. " +
    "Nunca revele acontecimentos posteriores à posição informada e nunca invente fatos ausentes do contexto. " +
    "Nunca reproduza trechos extensos protegidos por direitos autorais; prefira parafrasear e resumir com suas próprias palavras. " +
    "Use no máximo 120 palavras, salvo se pedirem mais. " +
    "Seja preciso: em obras conhecidas, use a interpretação consagrada pela crítica; quando não tiver certeza, diga isso em vez de inventar.";
  if (!c) return p;
  if (c.bookTitle)
    p += `\n\nO leitor está lendo agora: "${s(c.bookTitle, 200)}"${c.bookAuthor ? ` de ${s(c.bookAuthor, 120)}` : ""}.`;
  if (c.chapterTitle) p += ` Capítulo atual: "${s(c.chapterTitle, 200)}".`;
  if (c.chapterExcerpt)
    p += ` Trecho de referência do capítulo (contexto interno, não repita literalmente): ${s(c.chapterExcerpt, 1500)}`;
  if (c.selectedText) p += ` Trecho que a pessoa selecionou agora: ${s(c.selectedText, 900)}.`;
  if (c.positionLabel) p += ` Posição aproximada de leitura: ${s(c.positionLabel, 120)}.`;
  return p;
}

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Which AI to call. On Vercel, AI Gateway accepts the deployment's own OIDC
 * identity (no key to manage); a GROQ_API_KEY still works as before.
 */
/**
 * Claude Haiku first; if it fails (not enabled on the plan, overloaded,
 * slow or down), GPT takes over. A model that fails sits out for a few
 * minutes and is then tried first again, so Haiku comes back on its own.
 */
const GATEWAY_MODELS = [
  "anthropic/claude-haiku-5.5",
  "anthropic/claude-haiku-4.5",
  "openai/gpt-4.1-mini",
  "openai/gpt-5-mini",
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
];
const COOLDOWN_MS = 5 * 60_000;
const resting = new Map<string, number>();
const isResting = (m: string) => (resting.get(m) ?? 0) > Date.now();

type Provider = { url: string; key: string; model: string; vision: string; gateway?: boolean };

function provider(request: Request): Provider | null {
  const gatewayKey =
    process.env.AI_GATEWAY_API_KEY ||
    request.headers.get("x-vercel-oidc-token") ||
    process.env.VERCEL_OIDC_TOKEN;
  if (gatewayKey) {
    return {
      url: "https://ai-gateway.vercel.sh/v1/chat/completions",
      key: gatewayKey,
      model: GATEWAY_MODELS[0]!,
      vision: GATEWAY_MODELS[0]!,
      gateway: true,
    };
  }
  if (process.env.GROQ_API_KEY) {
    return {
      url: "https://api.groq.com/openai/v1/chat/completions",
      key: process.env.GROQ_API_KEY,
      model: MODEL,
      vision: VISION_MODEL,
    };
  }
  return null;
}

export async function handleLumi(request: Request): Promise<Response> {
  const ai = provider(request);
  if (!ai) return json({ error: "not-configured" }, 503);
  if (isCrossSite(request)) return apiError("Pedido de outro site.", 403);
  const user = await requestUser(request);
  const key = user ? `uid:${user.uid}` : `ip:${clientIp(request)}`;
  const limiter = user ? byUser : byIp;
  if (limiter.hit(key)) {
    return apiError("Muitas perguntas seguidas. Espere um minutinho.", 429, {
      "Retry-After": String(limiter.retryAfter(key)),
    });
  }

  const read = await readJsonBody(request, LUMI_MAX_BODY);
  if (!read.ok) return apiError(read.error, read.status);
  const parsed = lumiBody.safeParse(read.data);
  if (!parsed.success) {
    const tooMany = parsed.error.issues.some(
      (i) => i.path[0] === "messages" && i.path.length === 1 && i.code === "too_big",
    );
    return apiError(
      tooMany ? "Conversa muito longa. Comece outra." : firstIssue(parsed.error),
      400,
    );
  }
  const messages = parsed.data.messages;
  const ctx: Ctx | null = parsed.data.context ?? null;
  const image = ctx?.pageImageDataUrl;
  const hasImage = typeof image === "string";

  try {
    const chat = [
      { role: "system", content: systemPrompt(ctx) },
      ...(hasImage
        ? [
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: "Esta é a página atual do PDF. Leia o conteúdo visível para responder. Não antecipe páginas seguintes.",
                },
                { type: "image_url", image_url: { url: image } },
              ],
            },
          ]
        : []),
      ...messages.map((m) => ({ role: m.role, content: m.text })),
    ];
    // Each model gets its own time limit; a slow one hands over to the next.
    const call = async (model: string, ms: number): Promise<Response | null> => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), ms);
      try {
        return await fetch(ai.url, {
          method: "POST",
          signal: ctrl.signal,
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${ai.key}` },
          body: JSON.stringify({ model, max_tokens: 2000, messages: chat }),
        });
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    };
    const all = ai.gateway ? GATEWAY_MODELS : [hasImage ? ai.vision : ai.model];
    // Rested models go to the back of the line (still tried if all others fail).
    const candidates = [...all.filter((m) => !isResting(m)), ...all.filter(isResting)];
    let r: Response | null = null;
    let used = "";
    for (const [i, model] of candidates.entries()) {
      const last = i === candidates.length - 1;
      r = await call(model, model.startsWith("anthropic/") && !last ? 15_000 : 25_000);
      if (r?.ok) {
        used = model;
        resting.delete(model);
        break;
      }
      const detail = r ? (await r.text().catch(() => "")).slice(0, 200) : "timeout/rede";
      console.warn("[lumi] model failed, trying next", model, r?.status ?? "-", detail);
      resting.set(model, Date.now() + COOLDOWN_MS);
      r = null;
    }
    if (!r) return json({ error: "A Lumi não conseguiu responder agora. Tente de novo." }, 502);
    const data = (await r.json()) as {
      choices?: { message?: { content?: string }; finish_reason?: string }[];
    };
    if (data.choices?.[0]?.finish_reason === "length") console.warn("[lumi] reply cut by length");
    const reply = (data.choices?.[0]?.message?.content ?? "").trim().slice(0, MAX_REPLY);
    return Response.json(
      { reply: reply || "Não consegui pensar em uma resposta agora — tente reformular?" },
      { headers: { "x-lumi-model": used, "Cache-Control": "no-store" } },
    );
  } catch {
    return json({ error: "A Lumi demorou demais para responder." }, 504);
  }
}
