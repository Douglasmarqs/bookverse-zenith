import { describe, expect, it } from "vitest";

import { buildDataExport, exportFileName, toPlain, type RawExport } from "./data-export";

const ts = (iso: string) => ({ toDate: () => new Date(iso) });

function raw(): RawExport {
  return {
    account: {
      uid: "u1",
      email: "ana@teste.dev",
      displayName: "Ana",
      providers: ["password"],
      createdAt: "2026-01-02T00:00:00.000Z",
      lastSignInAt: null,
    },
    profile: { displayName: "Ana", xp: 30, createdAt: ts("2026-01-02T10:00:00Z") },
    library: [
      { id: "b2", data: { title: "Iracema", addedAt: ts("2026-02-01T00:00:00Z") } },
      { id: "b1", data: { title: "Dom Casmurro", status: "lendo" } },
    ],
    progress: [{ id: "b1", data: { chapter: 3, percent: 0.4 } }],
    annotations: [{ id: "b1", data: { items: [{ text: "Capitu", note: "olhos de ressaca" }] } }],
    diary: [{ id: "d1", data: { text: "Li no ônibus." } }],
    goals: [{ id: "2026", data: { target: 12 } }],
    preferences: [{ id: "reader", data: { fontSize: 18 } }],
    lumi: [],
    importedFiles: { epub: [{ id: "e1", data: { title: "Meu livro" } }], pdf: [] },
    reviews: [{ id: "b1", data: { rating: 5, text: "Ótimo" } }],
    posts: [{ id: "p1", data: { text: "Oi", createdAt: { seconds: 10, nanoseconds: 0 } } }],
    replies: [{ id: "r1", data: { postId: "p9", text: "Concordo" } }],
    shares: [],
    shareComments: [],
    reminder: { enabled: true, hour: 20, tokens: ["segredo-1", "segredo-2"] },
  };
}

describe("buildDataExport", () => {
  it("reúne cada parte da conta com nomes em português", () => {
    const out = buildDataExport(raw(), new Date("2026-03-01T12:00:00Z"));
    expect(out.formato).toBe("bookverse-meus-dados");
    expect(out.geradoEm).toBe("2026-03-01T12:00:00.000Z");
    expect(out.conta.email).toBe("ana@teste.dev");
    expect(out.biblioteca.map((b) => b.id)).toEqual(["b1", "b2"]);
    expect(out.destaquesENotas[0]).toMatchObject({ id: "b1" });
    expect(out.metas[0]).toMatchObject({ id: "2026", target: 12 });
    expect(out.comunidade.respostas[0]).toMatchObject({ postId: "p9" });
    expect(out.arquivosImportados.epub).toHaveLength(1);
  });

  it("converte datas do Firestore em texto ISO", () => {
    const out = buildDataExport(raw());
    expect((out.perfil as Record<string, unknown>).createdAt).toBe("2026-01-02T10:00:00.000Z");
    expect(out.biblioteca[1]).toMatchObject({ addedAt: "2026-02-01T00:00:00.000Z" });
    expect(out.comunidade.publicacoes[0]).toMatchObject({ createdAt: "1970-01-01T00:00:10.000Z" });
  });

  it("não exporta os tokens de notificação do aparelho", () => {
    const text = JSON.stringify(buildDataExport(raw()));
    expect(text).not.toContain("segredo-1");
    expect(buildDataExport(raw()).lembrete?.tokens).toBe("2 aparelho(s) cadastrado(s)");
  });

  it("gera JSON válido e estável", () => {
    const a = JSON.stringify(buildDataExport(raw(), new Date(0)));
    const b = JSON.stringify(buildDataExport(raw(), new Date(0)));
    expect(a).toBe(b);
    expect(() => JSON.parse(a)).not.toThrow();
  });
});

describe("toPlain", () => {
  it("lida com valores especiais", () => {
    expect(toPlain(undefined)).toBeNull();
    expect(toPlain(Number.NaN)).toBeNull();
    expect(toPlain(BigInt(5))).toBe("5");
    expect(toPlain({ b: 1, a: () => 1 })).toEqual({ b: 1 });
    expect(toPlain({ path: "users/u1", firestore: {} })).toBe("users/u1");
  });
});

describe("exportFileName", () => {
  it("usa a data local", () => {
    expect(exportFileName(new Date(2026, 0, 5))).toBe("bookverse-meus-dados-2026-01-05.json");
  });
});
