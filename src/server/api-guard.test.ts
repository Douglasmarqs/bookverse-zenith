import { describe, expect, it } from "vitest";

import {
  clientIp,
  createRateLimiter,
  isCrossSite,
  readJsonBody,
  verifyFirebaseIdToken,
} from "./api-guard";

const req = (headers: Record<string, string>, body?: BodyInit) =>
  new Request("https://bookverse.test/api/lumi", {
    method: body === undefined ? "GET" : "POST",
    headers,
    body,
    // Node needs this to send a stream body.
    ...(body instanceof ReadableStream ? { duplex: "half" } : {}),
  } as RequestInit);

describe("readJsonBody", () => {
  it("lê JSON dentro do limite", async () => {
    const r = await readJsonBody(req({ "content-type": "application/json" }, '{"a":1}'), 100);
    expect(r).toEqual({ ok: true, data: { a: 1 } });
  });
  it("recusa outro tipo de conteúdo", async () => {
    const r = await readJsonBody(req({ "content-type": "text/plain" }, '{"a":1}'), 100);
    expect(r.ok ? 0 : r.status).toBe(415);
  });
  it("recusa pelo Content-Length declarado", async () => {
    const r = await readJsonBody(
      req({ "content-type": "application/json", "content-length": "5000" }, "{}"),
      100,
    );
    expect(r.ok ? 0 : r.status).toBe(413);
  });
  it("para de ler quando o corpo passa do limite, mesmo sem Content-Length", async () => {
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(c) {
        pulled++;
        if (pulled > 1000) c.close();
        else c.enqueue(new Uint8Array(64).fill(32));
      },
    });
    const r = await readJsonBody(req({ "content-type": "application/json" }, stream), 256);
    expect(r.ok ? 0 : r.status).toBe(413);
    expect(pulled).toBeLessThan(20);
  });
  it("recusa JSON quebrado", async () => {
    const r = await readJsonBody(req({ "content-type": "application/json" }, "{oi"), 100);
    expect(r.ok ? 0 : r.status).toBe(400);
  });
});

describe("isCrossSite", () => {
  it("bloqueia outro site e libera o próprio", () => {
    expect(isCrossSite(req({ "sec-fetch-site": "cross-site" }))).toBe(true);
    expect(isCrossSite(req({ origin: "https://malicioso.dev" }))).toBe(true);
    expect(isCrossSite(req({ origin: "null" }))).toBe(true);
    expect(
      isCrossSite(req({ origin: "https://bookverse.test", "sec-fetch-site": "same-origin" })),
    ).toBe(false);
    expect(isCrossSite(req({}))).toBe(false);
  });
});

describe("clientIp", () => {
  it("prefere o cabeçalho do provedor", () => {
    expect(clientIp(req({ "x-real-ip": "1.2.3.4", "x-forwarded-for": "9.9.9.9" }))).toBe("1.2.3.4");
    expect(clientIp(req({ "x-forwarded-for": "5.6.7.8, 10.0.0.1" }))).toBe("5.6.7.8");
    expect(clientIp(req({}))).toBe("anon");
  });
});

describe("createRateLimiter", () => {
  it("janela deslizante por chave", () => {
    let now = 0;
    const l = createRateLimiter({ limit: 3, windowMs: 1000, now: () => now });
    expect([l.hit("a"), l.hit("a"), l.hit("a")]).toEqual([false, false, false]);
    expect(l.hit("a")).toBe(true);
    expect(l.hit("b")).toBe(false);
    expect(l.retryAfter("a")).toBeGreaterThan(0);
    now = 1001;
    expect(l.hit("a")).toBe(false);
  });
  it("não cresce além do número de chaves", () => {
    const l = createRateLimiter({ limit: 1, windowMs: 1000, maxKeys: 2, now: () => 0 });
    l.hit("a");
    l.hit("b");
    l.hit("c"); // "a" sai
    expect(l.hit("a")).toBe(false);
  });
});

describe("verifyFirebaseIdToken", () => {
  const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  async function setup() {
    const pair = (await crypto.subtle.generateKey(
      {
        name: "RSASSA-PKCS1-v1_5",
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: "SHA-256",
      },
      true,
      ["sign", "verify"],
    )) as CryptoKeyPair;
    const jwk = { ...(await crypto.subtle.exportKey("jwk", pair.publicKey)), kid: "k1" };
    const sign = async (claims: Record<string, unknown>, kid = "k1") => {
      const h = enc({ alg: "RS256", kid, typ: "JWT" });
      const p = enc(claims);
      const sig = await crypto.subtle.sign(
        "RSASSA-PKCS1-v1_5",
        pair.privateKey,
        new TextEncoder().encode(`${h}.${p}`),
      );
      return `${h}.${p}.${Buffer.from(sig).toString("base64url")}`;
    };
    const jwks = async () => ({ keys: [jwk], maxAgeMs: 60_000 });
    return { sign, jwks };
  }
  const now = 1_800_000_000_000;
  const t = now / 1000;
  const good = {
    aud: "proj",
    iss: "https://securetoken.google.com/proj",
    sub: "uid-1",
    iat: t - 10,
    exp: t + 3000,
    auth_time: t - 10,
    firebase: { sign_in_provider: "google.com" },
  };

  it("aceita um token válido", async () => {
    const { sign, jwks } = await setup();
    const user = await verifyFirebaseIdToken(await sign(good), { projectId: "proj", now, jwks });
    expect(user).toEqual({ uid: "uid-1", anonymous: false });
  });
  it("recusa projeto, emissor, validade, chave e assinatura erradas", async () => {
    const { sign, jwks } = await setup();
    const o = { projectId: "proj", now, jwks };
    expect(await verifyFirebaseIdToken(await sign({ ...good, aud: "outro" }), o)).toBeNull();
    expect(await verifyFirebaseIdToken(await sign({ ...good, iss: "https://x" }), o)).toBeNull();
    expect(await verifyFirebaseIdToken(await sign({ ...good, exp: t - 3600 }), o)).toBeNull();
    expect(await verifyFirebaseIdToken(await sign({ ...good, sub: "" }), o)).toBeNull();
    expect(await verifyFirebaseIdToken(await sign(good, "k2"), o)).toBeNull();
    const forged = (await sign(good)).split(".");
    forged[1] = enc({ ...good, sub: "admin" });
    expect(await verifyFirebaseIdToken(forged.join("."), o)).toBeNull();
    const none = `${enc({ alg: "none", kid: "k1" })}.${enc(good)}.`;
    expect(await verifyFirebaseIdToken(none, o)).toBeNull();
    expect(await verifyFirebaseIdToken("lixo", o)).toBeNull();
  });
});
