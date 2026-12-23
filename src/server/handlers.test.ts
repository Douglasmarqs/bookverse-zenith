import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { handleLumi } from "./lumi";
import { handleTts } from "./tts";

// A fake key only gets the handlers past "not configured"; every request
// below is refused before anything is sent to the AI provider.
const fetchSpy = vi.fn(() => Promise.reject(new Error("rede desligada no teste")));
beforeAll(() => {
  process.env.AI_GATEWAY_API_KEY = "teste";
  vi.stubGlobal("fetch", fetchSpy);
});
afterAll(() => {
  delete process.env.AI_GATEWAY_API_KEY;
  vi.unstubAllGlobals();
});

const lumi = (body: unknown, headers: Record<string, string> = {}) =>
  handleLumi(
    new Request("https://bookverse.test/api/lumi", {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": "203.0.113.9", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

describe("POST /api/lumi", () => {
  it("recusa campo extra, papel de sistema e pedido de outro site sem chamar a IA", async () => {
    expect((await lumi({ messages: [{ role: "user", text: "oi" }], model: "x" })).status).toBe(400);
    expect((await lumi({ messages: [{ role: "system", text: "oi" }] })).status).toBe(400);
    expect(
      (await lumi({ messages: [{ role: "user", text: "oi" }] }, { origin: "https://outro.dev" }))
        .status,
    ).toBe(403);
    expect((await lumi("não é json")).status).toBe(400);
    const r = await lumi(
      { messages: [{ role: "user", text: "oi" }] },
      { "content-type": "text/plain" },
    );
    expect(r.status).toBe(415);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("limita perguntas por endereço", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 25; i++) {
      statuses.push((await lumi({ x: 1 }, { "x-real-ip": "198.51.100.77" })).status);
    }
    expect(statuses.filter((s) => s === 429).length).toBeGreaterThan(0);
  });
});

describe("/api/tts", () => {
  it("recusa parâmetros e campos extras", async () => {
    const get = await handleTts(new Request("https://bookverse.test/api/tts?v=bella&t=oi&x=1"));
    expect(get.status).toBe(400);
    const post = await handleTts(
      new Request("https://bookverse.test/api/tts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ v: "bella", t: "oi", cache: "public" }),
      }),
    );
    expect(post.status).toBe(400);
    const inUrl = await handleTts(
      new Request("https://bookverse.test/api/tts?t=segredo", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ t: "oi" }),
      }),
    );
    expect(inUrl.status).toBe(400);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
