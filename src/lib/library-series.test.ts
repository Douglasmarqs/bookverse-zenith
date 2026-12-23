import { describe, expect, it } from "vitest";

import { groupSeries, parseVolume, romanToInt } from "./library-series";

const book = (
  id: string,
  title: string,
  author = "Luís de Camões",
  progress = 0,
  status = "quero-ler",
) => ({
  id,
  title,
  author,
  progress,
  status,
});

describe("romanToInt", () => {
  it("converts well-formed numerals", () => {
    expect(romanToInt("I")).toBe(1);
    expect(romanToInt("iv")).toBe(4);
    expect(romanToInt("XII")).toBe(12);
  });
  it("rejects malformed ones", () => {
    expect(romanToInt("iiii")).toBeNaN();
    expect(romanToInt("vx")).toBeNaN();
    expect(romanToInt("abc")).toBeNaN();
  });
});

describe("parseVolume", () => {
  it.each([
    ["Os Lusíadas - Volume 1", "Os Lusíadas", 1],
    ["Os Lusíadas, vol. 2", "Os Lusíadas", 2],
    ["Os Maias (Volume II)", "Os Maias", 2],
    ["Memórias, Tomo III", "Memórias", 3],
    ["Les Misérables, v. 1/5: Fantine", "Les Misérables", 1],
    ["Dom Quixote - Livro 2", "Dom Quixote", 2],
    ["Os Sertões — Parte IV", "Os Sertões", 4],
    ["História do Brasil Volume 3 de 5", "História do Brasil", 3],
  ])("%s", (title, base, number) => {
    expect(parseVolume(title)).toEqual({ base, number });
  });

  it.each([
    "Dom Casmurro",
    "O Livro dos Espíritos",
    "Volume 1",
    "Vinte Mil Léguas Submarinas",
    "1984",
    "Os Lusíadas 2",
    "Parte de mim",
  ])("ignores %s", (title) => {
    expect(parseVolume(title)).toBeNull();
  });
});

describe("groupSeries", () => {
  it("groups volumes of the same work and author, where the first one was", () => {
    const out = groupSeries([
      book("a", "Iracema", "José de Alencar"),
      book("v2", "Os Lusíadas - Volume 2", undefined, 0),
      book("b", "O Cortiço", "Aluísio Azevedo"),
      book("v1", "Os Lusíadas - Volume 1", undefined, 0.5),
    ]);
    expect(out.map((e) => (e.kind === "book" ? e.book.id : `serie:${e.title}`))).toEqual([
      "a",
      "serie:Os Lusíadas",
      "b",
    ]);
    const g = out[1]!;
    if (g.kind !== "series") throw new Error("expected series");
    expect(g.volumes.map((v) => [v.book.id, v.number])).toEqual([
      ["v1", 1],
      ["v2", 2],
    ]);
    expect(g.progress).toBeCloseTo(0.25);
    expect(g.done).toBe(0);
  });

  it("counts a finished volume as complete", () => {
    const out = groupSeries([
      book("1", "Os Maias, Volume I", "Eça de Queirós", 0.2, "concluido"),
      book("2", "Os Maias, Volume II", "Eça de Queirós", 0.5, "lendo"),
    ]);
    expect(out).toHaveLength(1);
    const g = out[0]!;
    if (g.kind !== "series") throw new Error("expected series");
    expect(g.done).toBe(1);
    expect(g.progress).toBeCloseTo(0.75);
  });

  it("matches titles across accents/case but not across authors", () => {
    const out = groupSeries([
      book("1", "Os Lusiadas vol. 1", "Luis de Camoes"),
      book("2", "OS LUSÍADAS, Volume 2", "Luís de Camões"),
      book("3", "Os Lusíadas, Volume 3", "Outro Autor"),
    ]);
    expect(out.map((e) => e.kind)).toEqual(["series", "book"]);
  });

  it("does not group a single volume or two copies of the same volume", () => {
    expect(groupSeries([book("1", "Os Lusíadas - Volume 1")]).map((e) => e.kind)).toEqual(["book"]);
    expect(
      groupSeries([book("1", "Os Lusíadas - Volume 1"), book("2", "Os Lusíadas, vol. 1")]).map(
        (e) => e.kind,
      ),
    ).toEqual(["book", "book"]);
  });

  it("needs an author to be sure", () => {
    expect(
      groupSeries([book("1", "Contos - Volume 1", ""), book("2", "Contos - Volume 2", "")]).map(
        (e) => e.kind,
      ),
    ).toEqual(["book", "book"]);
  });
});
