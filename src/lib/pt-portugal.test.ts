import { describe, expect, it } from "vitest";

import { isPortugueseAuthor } from "./pt-portugal";

describe("isPortugueseAuthor", () => {
  it("recognises Portuguese authors in either name order", () => {
    expect(isPortugueseAuthor("Queirós, Eça de")).toBe(true);
    expect(isPortugueseAuthor("Eça de Queirós")).toBe(true);
    expect(isPortugueseAuthor("Castelo Branco, Camilo")).toBe(true);
    expect(isPortugueseAuthor("Fernando Pessoa")).toBe(true);
  });

  it("does not tag Brazilian authors", () => {
    expect(isPortugueseAuthor("Machado de Assis")).toBe(false);
    expect(isPortugueseAuthor("Alencar, José Martiniano de")).toBe(false);
    expect(isPortugueseAuthor("Coelho Netto, Henrique")).toBe(false);
    expect(isPortugueseAuthor(null)).toBe(false);
  });
});
