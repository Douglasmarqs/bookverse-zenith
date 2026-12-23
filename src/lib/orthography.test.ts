import { describe, expect, it } from "vitest";

import { looksOldSpelling, modernize, toModernOffset, toOriginalOffset } from "./orthography";

const table = new Map([
  ["elle", "ele"],
  ["chapéo", "chapéu"],
  ["comprimentou", "cumprimentou"],
  ["póde", "pode"],
  ["d'elle", "dele"],
]);

describe("modernize", () => {
  it("updates spelling word by word and keeps capitalisation", () => {
    expect(modernize("Elle disse que póde ser.", table).text).toBe("Ele disse que pode ser.");
    expect(modernize("ELLE", table).text).toBe("ELE");
  });

  it("handles contractions with an apostrophe", () => {
    expect(modernize("a casa d'elle", table).text).toBe("a casa dele");
  });

  it("leaves text without old words untouched", () => {
    const m = modernize("Nada muda aqui.", table);
    expect(m.text).toBe("Nada muda aqui.");
    expect(m.spans).toEqual([]);
  });
});

describe("offsets", () => {
  const src = "de vista e de chapéo. Comprimentou-me, sentou-se";
  const m = modernize(src, table);

  it("carries a highlight to the updated text and back", () => {
    const start = src.indexOf("chapéo");
    const end = src.indexOf("-me") + 3;
    const ms = toModernOffset(m, start, "start");
    const me = toModernOffset(m, end, "end");
    expect(m.text.slice(ms, me)).toBe("chapéu. Cumprimentou-me");
    expect(toOriginalOffset(m, ms, "start")).toBe(start);
    expect(toOriginalOffset(m, me, "end")).toBe(end);
  });

  it("snaps an offset inside a changed word to the word's edge", () => {
    const inside = src.indexOf("chapéo") + 3;
    expect(toModernOffset(m, inside, "start")).toBe(m.text.indexOf("chapéu"));
    expect(toModernOffset(m, inside, "end")).toBe(m.text.indexOf("chapéu") + 6);
  });
});

describe("looksOldSpelling", () => {
  it("spots an 1899 edition and not a modern text", () => {
    const old = Array(60)
      .fill("Elle disse que aquella cousa póde ser verdade, e elle ficou")
      .join(" ");
    const modern = Array(60)
      .fill("Ele disse que aquela coisa pode ser verdade, e ele ficou")
      .join(" ");
    expect(looksOldSpelling([old])).toBe(true);
    expect(looksOldSpelling([modern])).toBe(false);
  });
});
