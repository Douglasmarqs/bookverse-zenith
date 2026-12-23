/**
 * Small guards shared by the API routes (server only):
 *  - the caller's address, from the host's own header (not one a client
 *    can invent when the host overwrites it);
 *  - refusing browser requests made from other sites;
 *  - reading a JSON body with a hard size cap, before parsing;
 *  - a sliding-window rate limit per key;
 *  - verifying a Firebase ID token with Google's public keys (Web Crypto,
 *    no extra dependency), so a signed-in reader can get their own quota.
 */

/* ------------------------------- caller ------------------------------- */

/**
 * Vercel overwrites `x-real-ip` and `x-forwarded-for` with the real client
 * address, so on the host these cannot be spoofed. Elsewhere (local dev)
 * they are only a best effort.
 */
export function clientIp(request: Request): string {
  const h = request.headers;
  const raw =
    h.get("x-vercel-forwarded-for") ??
    h.get("x-real-ip") ??
    h.get("x-forwarded-for")?.split(",")[0] ??
    "";
  const ip = raw.trim().slice(0, 64);
  return ip || "anon";
}

/**
 * True for a browser request sent by another website (CSRF, someone else's
 * page spending our AI quota). Scripts without these headers pass; the rate
 * limit is what holds them back.
 */
export function isCrossSite(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site === "cross-site") return true;
  const origin = request.headers.get("origin");
  if (!origin) return false;
  if (origin === "null") return true;
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return true;
  }
  const host =
    request.headers.get("x-forwarded-host") ??
    request.headers.get("host") ??
    new URL(request.url).host;
  return originHost !== host;
}

/* --------------------------------- body --------------------------------- */

export type BodyResult =
  { ok: true; data: unknown } | { ok: false; status: 400 | 413 | 415; error: string };

/**
 * Reads at most `maxBytes` of a JSON body. Refuses other content types (a
 * plain HTML form cannot send JSON cross-site without a preflight) and
 * stops reading as soon as the cap is passed, whatever Content-Length says.
 */
export async function readJsonBody(request: Request, maxBytes: number): Promise<BodyResult> {
  const type = (request.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
  if (type !== "application/json") {
    return { ok: false, status: 415, error: "Envie JSON (Content-Type: application/json)." };
  }
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > maxBytes) return { ok: false, status: 413, error: "Pedido grande demais." };
  if (!request.body) return { ok: false, status: 400, error: "Pedido vazio." };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => {});
      return { ok: false, status: 413, error: "Pedido grande demais." };
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.byteLength;
  }
  try {
    return { ok: true, data: JSON.parse(new TextDecoder().decode(bytes)) as unknown };
  } catch {
    return { ok: false, status: 400, error: "Pedido inválido." };
  }
}

/* ------------------------------ rate limit ------------------------------ */

export interface RateLimiter {
  /** Counts one request for `key`; true when it is over the limit. */
  hit(key: string): boolean;
  /** Seconds until `key` may try again (0 when it may now). */
  retryAfter(key: string): number;
}

/**
 * Sliding window in memory. Each server instance keeps its own count, so
 * this is a brake, not a wall: the host's firewall (rate-limit rules) is
 * the wall. Old keys are dropped so memory stays bounded.
 */
export function createRateLimiter(opts: {
  limit: number;
  windowMs: number;
  maxKeys?: number;
  now?: () => number;
}): RateLimiter {
  const { limit, windowMs, maxKeys = 5000, now = Date.now } = opts;
  const hits = new Map<string, number[]>();
  const recent = (key: string, t: number) =>
    (hits.get(key) ?? []).filter((at) => t - at < windowMs);
  return {
    hit(key) {
      const t = now();
      const list = recent(key, t);
      list.push(t);
      // Re-inserting keeps the Map in least-recently-used order, so the
      // first keys are the ones to drop when it grows too big.
      hits.delete(key);
      hits.set(key, list);
      while (hits.size > maxKeys) hits.delete(hits.keys().next().value!);
      return list.length > limit;
    },
    retryAfter(key) {
      const t = now();
      const list = recent(key, t);
      if (list.length < limit) return 0;
      const oldest = list[list.length - limit]!;
      return Math.max(1, Math.ceil((oldest + windowMs - t) / 1000));
    },
  };
}

/* ---------------------------- Firebase token ---------------------------- */

export const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || "bookverse-8147a";
const JWKS_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

export interface VerifiedUser {
  uid: string;
  anonymous: boolean;
}

type Jwk = JsonWebKey & { kid?: string };
export type JwksFetcher = () => Promise<{ keys: Jwk[]; maxAgeMs: number }>;

let jwksCache: { keys: Jwk[]; until: number; fetchedAt: number } | null = null;

const defaultJwks: JwksFetcher = async () => {
  const r = await fetch(JWKS_URL, { signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`jwks ${r.status}`);
  const maxAge = Number(/max-age=(\d+)/.exec(r.headers.get("cache-control") ?? "")?.[1] ?? 3600);
  const body = (await r.json()) as { keys?: Jwk[] };
  return { keys: body.keys ?? [], maxAgeMs: maxAge * 1000 };
};

function b64urlBytes(s: string): Uint8Array {
  const pad = s.length % 4 ? "=".repeat(4 - (s.length % 4)) : "";
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function b64urlJson(s: string): Record<string, unknown> | null {
  try {
    const value = JSON.parse(new TextDecoder().decode(b64urlBytes(s))) as unknown;
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Verifies a Firebase Auth ID token (RS256, Google's rotating keys) and its
 * claims: audience and issuer are this project, not expired, issued in the
 * past, with a subject. Returns null for anything else. Never throws.
 */
export async function verifyFirebaseIdToken(
  token: string,
  opts: { projectId?: string; now?: number; jwks?: JwksFetcher } = {},
): Promise<VerifiedUser | null> {
  const projectId = opts.projectId ?? FIREBASE_PROJECT_ID;
  const nowSec = Math.floor((opts.now ?? Date.now()) / 1000);
  if (!token || token.length > 4096) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [h, p, sig] = parts as [string, string, string];
  const header = b64urlJson(h);
  const claims = b64urlJson(p);
  if (!header || !claims) return null;
  if (header.alg !== "RS256" || typeof header.kid !== "string") return null;

  const skew = 60;
  if (claims.aud !== projectId) return null;
  if (claims.iss !== `https://securetoken.google.com/${projectId}`) return null;
  if (typeof claims.exp !== "number" || claims.exp + skew < nowSec) return null;
  if (typeof claims.iat !== "number" || claims.iat - skew > nowSec) return null;
  if (typeof claims.auth_time === "number" && claims.auth_time - skew > nowSec) return null;
  if (typeof claims.sub !== "string" || !claims.sub || claims.sub.length > 128) return null;

  try {
    const fetchJwks = opts.jwks ?? defaultJwks;
    const cached = opts.jwks ? null : jwksCache;
    // An unknown key id (or a failed download) refreshes the set at most
    // once a minute, so made-up tokens cannot flood Google or slow us down.
    const mayRefresh = !cached || Date.now() - cached.fetchedAt > 60_000;
    let keys = cached && (cached.until > Date.now() || !mayRefresh) ? cached.keys : null;
    if (!keys || (!keys.some((k) => k.kid === header.kid) && mayRefresh)) {
      try {
        const fresh = await fetchJwks();
        keys = fresh.keys;
        if (!opts.jwks) {
          jwksCache = { keys, until: Date.now() + fresh.maxAgeMs, fetchedAt: Date.now() };
        }
      } catch {
        if (!opts.jwks) jwksCache = { keys: [], until: 0, fetchedAt: Date.now() };
        return null;
      }
    }
    const jwk = keys.find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey(
      "jwk",
      { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const ok = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      key,
      b64urlBytes(sig) as BufferSource,
      new TextEncoder().encode(`${h}.${p}`),
    );
    if (!ok) return null;
  } catch {
    return null;
  }
  const firebase = claims.firebase as { sign_in_provider?: unknown } | undefined;
  return { uid: claims.sub, anonymous: firebase?.sign_in_provider === "anonymous" };
}

/** `Authorization: Bearer <id token>` → the verified reader, or null. */
export async function requestUser(
  request: Request,
  opts?: Parameters<typeof verifyFirebaseIdToken>[1],
): Promise<VerifiedUser | null> {
  const auth = request.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(\S+)$/i.exec(auth);
  return m ? verifyFirebaseIdToken(m[1]!, opts) : null;
}

/* -------------------------------- answers -------------------------------- */

export const apiError = (error: string, status: number, headers: Record<string, string> = {}) =>
  Response.json({ error }, { status, headers: { "Cache-Control": "no-store", ...headers } });
