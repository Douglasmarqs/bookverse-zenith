import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

import { proxyFirebaseAuth } from "../server/firebase-auth-proxy";
import { LEGACY_HOST, SITE_URL } from "./site";
import { FIREBASE_AUTH_HOST, authDomainFor, shouldInviteToNewAddress } from "./site-address";

const OWN = "https://www.exemplo.com.br";

describe("endereço do site", () => {
  it.each(["public/robots.txt", "public/llms.txt"])("%s usa o mesmo endereço do app", (file) => {
    const text = readFileSync(file, "utf8");
    const origins = new Set(
      (text.match(/https:\/\/[^\s/)]+/g) ?? []).filter((o) => /bookverse/i.test(o)),
    );
    expect([...origins]).toEqual([SITE_URL]);
  });

  it("só o domínio próprio usa o login por dentro dele", () => {
    expect(authDomainFor("www.exemplo.com.br", OWN)).toBe("www.exemplo.com.br");
    for (const host of [LEGACY_HOST, "localhost", "www.exemplo.com.br.golpe.com", undefined]) {
      expect(authDomainFor(host, OWN)).toBe(FIREBASE_AUTH_HOST);
    }
    expect(authDomainFor(LEGACY_HOST, `https://${LEGACY_HOST}`)).toBe(FIREBASE_AUTH_HOST);
  });

  it("convida só no endereço antigo e poupa quem tem livros só no aparelho", () => {
    expect(shouldInviteToNewAddress(LEGACY_HOST, false, OWN)).toBe(true);
    expect(shouldInviteToNewAddress(LEGACY_HOST, true, OWN)).toBe(false);
    expect(shouldInviteToNewAddress("www.exemplo.com.br", false, OWN)).toBe(false);
    expect(shouldInviteToNewAddress(LEGACY_HOST, false, `https://${LEGACY_HOST}`)).toBe(false);
  });
});

describe("páginas de login do Firebase", () => {
  it("repassa o login, com a busca, para o Firebase", async () => {
    const fetcher = vi.fn(
      async () =>
        new Response("ok", {
          headers: { "content-type": "text/html", "content-encoding": "gzip" },
        }),
    );
    const res = await proxyFirebaseAuth(
      new Request(`${OWN}/__/auth/handler?code=a%2Fb`),
      fetcher as unknown as typeof fetch,
    );
    expect(fetcher).toHaveBeenCalledWith(
      `https://${FIREBASE_AUTH_HOST}/__/auth/handler?code=a%2Fb`,
      expect.objectContaining({ method: "GET", redirect: "manual" }),
    );
    expect(res?.headers.get("content-type")).toBe("text/html");
    expect(res?.headers.has("content-encoding")).toBe(false);
  });

  it("não repassa mais nada", async () => {
    const fetcher = vi.fn();
    const ask = (path: string, init?: RequestInit) =>
      proxyFirebaseAuth(new Request(`${OWN}${path}`, init), fetcher as unknown as typeof fetch);
    expect(await ask("/auth")).toBeNull();
    expect(await ask("/__/auth/../../descobrir")).toBeNull();
    expect((await ask("/__/auth/handler", { method: "POST" }))?.status).toBe(405);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
