import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

import {
  MOVE_BOOT_SCRIPT,
  MOVED_KEY,
  hasGuestProgress,
  isExempt,
  isLeavingHost,
  mergeSetting,
  newAddressFor,
  parseToNew,
  readMoved,
  travels,
} from "./address-move";
import { LEGACY_HOST, SITE_URL } from "./site";

const own = new URL(SITE_URL).hostname;

function boot(over: {
  host?: string;
  keys?: string[];
  online?: boolean;
  search?: string;
  stay?: boolean;
}) {
  const replace = vi.fn();
  const attrs = new Set<string>();
  const session = new Map<string, string>(over.stay ? [["bookverse:move-stay", "later"]] : []);
  const keys = over.keys ?? [];
  runInNewContext(MOVE_BOOT_SCRIPT, {
    location: {
      hostname: over.host ?? LEGACY_HOST,
      pathname: "/livro/dom-casmurro",
      search: over.search ?? "?a=1",
      hash: "#b",
      replace,
    },
    navigator: { onLine: over.online ?? true },
    localStorage: { length: keys.length, key: (i: number) => keys[i] },
    sessionStorage: {
      getItem: (k: string) => session.get(k) ?? null,
      setItem: (k: string, v: string) => session.set(k, v),
    },
    document: {
      documentElement: {
        setAttribute: (k: string) => attrs.add(k),
        removeAttribute: (k: string) => attrs.delete(k),
      },
    },
    setTimeout: () => 0,
  });
  return { replace, covered: attrs.has("data-moving") };
}

describe("saindo do endereço antigo", () => {
  it("quem nunca usou vai direto para a mesma página no novo", () => {
    const r = boot({ keys: ["outra-coisa"] });
    expect(r.replace).toHaveBeenCalledWith(`${SITE_URL}/livro/dom-casmurro?a=1#b`);
  });

  it("quem já usou não é mandado embora antes da conferência", () => {
    const r = boot({ keys: ["bookverse:theme"] });
    expect(r.replace).not.toHaveBeenCalled();
    expect(r.covered).toBe(true);
  });

  it("não faz nada no novo endereço, nas prévias, sem internet ou com arquivo compartilhado", () => {
    for (const o of [
      { host: own },
      { host: "bookverse-abc.vercel.app" },
      { host: "localhost" },
      { online: false },
      { search: "?compartilhado=1" },
      { stay: true, keys: ["bookverse:theme"] },
    ]) {
      const r = boot(o);
      expect(r.replace).not.toHaveBeenCalled();
      expect(r.covered).toBe(false);
    }
  });

  it("reconhece o endereço antigo e mantém o caminho", () => {
    expect(isLeavingHost(LEGACY_HOST)).toBe(true);
    expect(isLeavingHost(own)).toBe(false);
    expect(isExempt("?compartilhado=1")).toBe(true);
    expect(newAddressFor({ pathname: "/", search: "", hash: "" })).toBe(`${SITE_URL}/`);
    // "//evil.com" can't turn into another site.
    expect(newAddressFor({ pathname: "//evil.com", search: "", hash: "" })).toBe(
      `${SITE_URL}/evil.com`,
    );
  });
});

describe("o que vai junto", () => {
  it("leva preferências e progresso, não a sessão nem as notificações", () => {
    expect(travels("bookverse:theme")).toBe(true);
    expect(travels("bookverse:reader:progress:epub-1")).toBe(true);
    for (const k of ["bookverse:push-token", "bookverse:had-session", MOVED_KEY, "firebase:x"]) {
      expect(travels(k)).toBe(false);
    }
    expect(hasGuestProgress(["bookverse:theme"])).toBe(false);
    expect(hasGuestProgress(["bookverse:reader:progress:a"])).toBe(true);
  });

  it("não passa por cima do que já existe no novo endereço", () => {
    expect(mergeSetting("bookverse:theme", null, "sepia")).toBe("sepia");
    expect(mergeSetting("bookverse:theme", "escuro", "sepia")).toBeNull();
    expect(mergeSetting("firebase:x", null, "1")).toBeNull();
  });

  it("junta a lista de livros sem repetir", () => {
    const got = mergeSetting(
      "bookverse:device-books",
      JSON.stringify([{ id: "a", t: "daqui" }]),
      JSON.stringify([{ id: "a", t: "de lá" }, { id: "b" }]),
    );
    expect(JSON.parse(got!)).toEqual([{ id: "a", t: "daqui" }, { id: "b" }]);
  });

  it("fica com a leitura mais recente", () => {
    const k = "bookverse:reader:progress:x";
    const at = (updatedAt: number) => JSON.stringify({ updatedAt });
    expect(mergeSetting(k, at(1), at(2))).toBe(at(2));
    expect(mergeSetting(k, at(3), at(2))).toBeNull();
    expect(mergeSetting(k, at(3), "lixo")).toBeNull();
  });

  it("lembra o que já foi", () => {
    expect(readMoved(null)).toEqual({ books: [], progress: false });
    expect(readMoved("{")).toEqual({ books: [], progress: false });
    expect(readMoved('{"books":["a",1],"progress":true}')).toEqual({
      books: ["a"],
      progress: true,
    });
  });
});

describe("mensagens entre os endereços", () => {
  it("aceita só o que conhece", () => {
    expect(parseToNew(null)).toBeNull();
    expect(parseToNew({ type: "outra" })).toBeNull();
    const book = { type: "bookverse-move:book", n: 1, of: 2 };
    expect(parseToNew({ ...book, store: "epub", record: { id: "epub-1" } })).toMatchObject({
      store: "epub",
      of: 2,
    });
    expect(parseToNew({ ...book, store: "pdf", record: { id: "epub-1" } })).toBeNull();
    expect(parseToNew({ ...book, store: "outro", record: { id: "outro-1" } })).toBeNull();
    expect(
      parseToNew({
        type: "bookverse-move:settings",
        entries: [["bookverse:theme", "sepia"], ["firebase:x", "1"], ["bookverse:theme"], 3],
      }),
    ).toEqual({ type: "bookverse-move:settings", entries: [["bookverse:theme", "sepia"]] });
  });
});
