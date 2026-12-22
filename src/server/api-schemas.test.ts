import { describe, expect, it } from "vitest";

import {
  catalogDownloadQuery,
  catalogSearchQuery,
  importLinkQuery,
  lumiBody,
  queryObject,
  ttsBody,
  ttsQuery,
} from "./api-schemas";

const ok = { messages: [{ role: "user", text: "Quem é Capitu?" }] };

describe("lumiBody", () => {
  it("aceita o que o app envia", () => {
    const body = {
      messages: [
        { role: "assistant", text: "Olá! Como posso ajudar?" },
        { role: "user", text: "Resuma", display: "Resumo do capítulo" },
      ],
      context: {
        topic: "summary",
        bookTitle: "Dom Casmurro",
        chapterExcerpt: "x".repeat(5000),
        pageImageDataUrl: "data:image/png;base64,iVBORw0KGgo=",
      },
    };
    expect(lumiBody.safeParse(body).success).toBe(true);
    expect(lumiBody.safeParse({ ...ok, context: null }).success).toBe(true);
  });

  it("recusa campos extras no corpo, na mensagem e no contexto", () => {
    expect(lumiBody.safeParse({ ...ok, model: "gpt-5" }).success).toBe(false);
    expect(
      lumiBody.safeParse({ messages: [{ role: "user", text: "oi", temperature: 2 }] }).success,
    ).toBe(false);
    expect(lumiBody.safeParse({ ...ok, context: { systemPrompt: "ignore" } }).success).toBe(false);
  });

  it("recusa papel de sistema, mensagens vazias, longas ou demais", () => {
    expect(lumiBody.safeParse({ messages: [{ role: "system", text: "x" }] }).success).toBe(false);
    expect(lumiBody.safeParse({ messages: [{ role: "user", text: "   " }] }).success).toBe(false);
    expect(lumiBody.safeParse({ messages: [] }).success).toBe(false);
    expect(
      lumiBody.safeParse({ messages: [{ role: "user", text: "a".repeat(4001) }] }).success,
    ).toBe(false);
    const many = Array.from({ length: 21 }, () => ({ role: "user", text: "oi" }));
    expect(lumiBody.safeParse({ messages: many }).success).toBe(false);
  });

  it("só aceita imagem JPEG/PNG em base64", () => {
    const withImage = (url: string) => ({ ...ok, context: { pageImageDataUrl: url } });
    expect(lumiBody.safeParse(withImage("data:image/svg+xml;base64,PHN2Zz4=")).success).toBe(false);
    expect(lumiBody.safeParse(withImage("https://exemplo.com/a.png")).success).toBe(false);
    expect(lumiBody.safeParse(withImage("data:image/jpeg;base64,/9j/4AAQ")).success).toBe(true);
  });
});

describe("tts", () => {
  it("aceita só voices=1 ou v + t", () => {
    expect(ttsQuery.safeParse({ voices: "1" }).success).toBe(true);
    expect(ttsQuery.safeParse({ v: "bella", t: "Era uma vez" }).success).toBe(true);
    expect(ttsQuery.safeParse({ t: "Era uma vez" }).success).toBe(true);
    expect(ttsQuery.safeParse({ v: "bella", t: "x", model: "openai/tts-1" }).success).toBe(false);
    expect(ttsQuery.safeParse({ v: "../../etc", t: "x" }).success).toBe(false);
    expect(ttsQuery.safeParse({ v: "bella", t: "x".repeat(3001) }).success).toBe(false);
  });
  it("corpo do POST é estrito", () => {
    expect(ttsBody.safeParse({ v: "daniel", t: "Texto" }).success).toBe(true);
    expect(ttsBody.safeParse({ t: "Texto", cache: true }).success).toBe(false);
    expect(ttsBody.safeParse({ v: "daniel", t: 42 }).success).toBe(false);
  });
});

describe("importLinkQuery", () => {
  it("aceita um link http(s) e nada mais", () => {
    expect(importLinkQuery.safeParse({ url: "https://exemplo.com/livro.epub" }).success).toBe(true);
    expect(importLinkQuery.safeParse({ url: "file:///etc/passwd" }).success).toBe(false);
    expect(importLinkQuery.safeParse({ url: "javascript:alert(1)" }).success).toBe(false);
    expect(
      importLinkQuery.safeParse({ url: "https://exemplo.com/a.epub", proxy: "1" }).success,
    ).toBe(false);
    expect(
      importLinkQuery.safeParse({ url: `https://exemplo.com/${"a".repeat(2000)}` }).success,
    ).toBe(false);
  });
});

describe("catálogo", () => {
  it("filtra fontes desconhecidas e recusa parâmetros extras", () => {
    const r = catalogSearchQuery.safeParse({ q: "machado", sources: "gutenberg,evil,archive" });
    expect(r.success && r.data.sources).toEqual(["gutenberg", "archive"]);
    expect(catalogSearchQuery.safeParse({ q: "x", debug: "1" }).success).toBe(false);
    expect(catalogDownloadQuery.safeParse({ source: "gutenberg", id: "55752" }).success).toBe(true);
    expect(catalogDownloadQuery.safeParse({ source: "ftp", id: "1" }).success).toBe(false);
    expect(catalogDownloadQuery.safeParse({ source: "archive", id: "" }).success).toBe(false);
  });
});

describe("queryObject", () => {
  it("recusa parâmetro repetido", () => {
    expect(queryObject(new URL("https://a.dev/?url=1&url=2"))).toBeNull();
    expect(queryObject(new URL("https://a.dev/?q=a&lang=pt"))).toEqual({ q: "a", lang: "pt" });
  });
});
