#!/usr/bin/env node
/**
 * Share cards for link previews (WhatsApp, Facebook, X, iMessage…), 1200 × 630
 * PNG. Those crawlers don't read SVG and we don't ship an image renderer on
 * the server, so the cards are made here, ahead of time, with the app's own
 * cover art (FauxCover), fonts and colours:
 *
 *   public/og/bookverse.png          the site's card (Dom Casmurro)
 *   public/og/livros/<slug>.png      one per curated book (collections + Lumi picks)
 *   src/lib/og-cards.gen.ts          the slugs that have a card
 *
 * Run after adding books to src/lib/collections.ts or src/lib/editorial.ts:
 *
 *   NODE_PATH=$(npm root -g) node scripts/og-images.mjs        (Playwright, global is fine)
 *   … node scripts/og-images.mjs --only=dom-casmurro-machado-de-assis,iracema-jose-de-alencar
 *
 * A book without a card falls back to its cover or the site's card, so a
 * missing run never breaks a page.
 */
import { createRequire } from "node:module";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import tsConfigPaths from "vite-tsconfig-paths";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const only = (process.argv.find((a) => a.startsWith("--only=")) ?? "")
  .slice("--only=".length)
  .split(",")
  .filter(Boolean);

const font = (pkg, file) => pathToFileURL(join(ROOT, "node_modules", pkg, "files", file)).href;

const FONTS = `
@font-face { font-family: "Bricolage"; font-weight: 200 800; src: url("${font("@fontsource-variable/bricolage-grotesque", "bricolage-grotesque-latin-wght-normal.woff2")}") format("woff2"); }
@font-face { font-family: "Bricolage"; font-weight: 200 800; src: url("${font("@fontsource-variable/bricolage-grotesque", "bricolage-grotesque-latin-ext-wght-normal.woff2")}") format("woff2"); unicode-range: U+0100-024F, U+1E00-1EFF; }
@font-face { font-family: "Bricolage Grotesque Variable"; font-weight: 200 800; src: url("${font("@fontsource-variable/bricolage-grotesque", "bricolage-grotesque-latin-wght-normal.woff2")}") format("woff2"); }
@font-face { font-family: "Instrument Serif"; font-style: normal; src: url("${font("@fontsource/instrument-serif", "instrument-serif-latin-400-normal.woff2")}") format("woff2"); }
@font-face { font-family: "Instrument Serif"; font-style: italic; src: url("${font("@fontsource/instrument-serif", "instrument-serif-latin-400-italic.woff2")}") format("woff2"); }
@font-face { font-family: "Inter Variable"; font-weight: 100 900; src: url("${font("@fontsource-variable/inter", "inter-latin-wght-normal.woff2")}") format("woff2"); }
`;

/** Light theme tokens from src/styles.css. */
const INK = "#f4f3ef";
const PARCHMENT = "#131313";
const MUTED = "#5c5b56";
const GOLD = "#ff4d1a";

const LOGO = `<svg viewBox="0 0 40 40" width="46" height="46" aria-hidden="true">
  <rect width="40" height="40" rx="12" fill="${PARCHMENT}"/>
  <path d="M10 12.5c3.6-1.4 7-.9 10 1.6v15.2c-3-2.5-6.4-3-10-1.6V12.5Z" fill="${INK}"/>
  <path d="M30 12.5c-3.6-1.4-7-.9-10 1.6v15.2c3-2.5 6.4-3 10-1.6V12.5Z" fill="${GOLD}"/>
</svg>`;

const PAGE = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>
${FONTS}
* { box-sizing: border-box; margin: 0; }
html, body { width: 1200px; height: 630px; overflow: hidden; background: ${INK}; }
body { font-family: "Inter Variable", sans-serif; color: ${PARCHMENT}; -webkit-font-smoothing: antialiased; }
#card { position: relative; width: 1200px; height: 630px; }
.panel { position: absolute; inset: 0 auto 0 0; width: 500px; }
.cover { position: absolute; left: 100px; top: 63px; width: 336px; height: 504px;
  border-radius: 6px 12px 12px 6px; overflow: hidden; box-shadow: 16px 16px 0 rgb(19 19 19 / .12); }
.cover > div, .cover svg { width: 100%; height: 100%; display: block; }
.text { position: absolute; left: 560px; right: 72px; top: 64px; bottom: 60px; display: flex; flex-direction: column; }
.brand { display: flex; align-items: center; gap: 14px; }
.brand b { font-family: "Bricolage", sans-serif; font-weight: 760; font-size: 34px; letter-spacing: -0.045em; }
.main { flex: 1; display: flex; flex-direction: column; justify-content: center; min-height: 0; padding: 24px 0; }
.title { font-family: "Bricolage", sans-serif; font-weight: 720; letter-spacing: -0.04em; line-height: 0.98; overflow: hidden; }
.title em { font-style: normal; color: ${GOLD}; }
.author { margin-top: 22px; font-family: "Instrument Serif", serif; font-style: italic; font-size: 46px; line-height: 1.05; color: ${MUTED}; }
.foot { display: flex; align-items: center; gap: 16px; font-size: 23px; font-weight: 500; color: ${MUTED}; }
.pill { background: ${GOLD}; color: #fff; font-weight: 700; padding: 10px 22px; border-radius: 999px; font-size: 23px; }
</style></head><body><div id="card"></div></body></html>`;

function cardHtml({ coverSvg, panel, title, author, foot, pill = "Grátis" }) {
  return `
    <div class="panel" style="background:${panel}"></div>
    <div class="cover">${coverSvg}</div>
    <div class="text">
      <div class="brand">${LOGO}<b>bookverse</b></div>
      <div class="main">
        <h1 class="title">${title}</h1>
        ${author ? `<p class="author">${author}</p>` : ""}
      </div>
      <div class="foot">${pill ? `<span class="pill">${pill}</span>` : ""}<span>${foot}</span></div>
    </div>`;
}

const esc = (s) =>
  String(s).replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
  );

/** Fit the title in its box: as large as it goes, at most three lines. */
async function fitTitle(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    const t = document.querySelector(".title");
    const main = document.querySelector(".main");
    const author = document.querySelector(".author");
    const room = main.clientHeight - 48 - (author ? author.offsetHeight + 22 : 0);
    for (let size = 92; size >= 40; size -= 2) {
      t.style.fontSize = `${size}px`;
      const lines = Math.round(t.scrollHeight / (size * 0.98));
      if (t.scrollHeight <= room && lines <= 3 && t.scrollWidth <= t.clientWidth) break;
    }
  });
}

/**
 * 256-colour PNG via Pillow when it's installed: the cards are flat colour,
 * so this keeps them visually identical (PSNR ≈ 50 dB) at about a third of
 * the size. Without Pillow the full-colour PNG stays.
 */
function optimizePng(file) {
  const py = spawnSync(
    "python3",
    [
      "-I",
      "-c",
      [
        "import sys",
        "from PIL import Image",
        "f = sys.argv[1]",
        "im = Image.open(f).convert('RGB')",
        "im.quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).save(f, optimize=True)",
      ].join("\n"),
      file,
    ],
    { stdio: "ignore" },
  );
  return py.status === 0;
}

async function main() {
  const { chromium } = require("playwright");
  const vite = await createServer({
    root: ROOT,
    configFile: false,
    logLevel: "error",
    appType: "custom",
    server: { middlewareMode: true, hmr: false, watch: null },
    // One React for the script and the component (useId needs it).
    ssr: { external: ["react", "react-dom"] },
    plugins: [tsConfigPaths({ projects: ["./tsconfig.json"] }), react()],
  });
  try {
    const { FauxCover } = await vite.ssrLoadModule("/src/components/faux-cover.tsx");
    const { fauxBookFor } = await vite.ssrLoadModule("/src/lib/faux-books.ts");
    const { knownBooks } = await vite.ssrLoadModule("/src/lib/book-seo.ts");

    const cover = (title, author) => {
      const book = fauxBookFor(title, author);
      const svg = renderToStaticMarkup(createElement(FauxCover, { book }));
      return { svg, panel: `color-mix(in oklab, ${book.bg} 30%, ${INK})` };
    };

    const dir = mkdtempSync(join(tmpdir(), "bookverse-og-"));
    const pageFile = join(dir, "card.html");
    writeFileSync(pageFile, PAGE);
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
    await page.goto(pathToFileURL(pageFile).href);

    const shoot = async (html, out) => {
      await page.evaluate((h) => (document.getElementById("card").innerHTML = h), html);
      await fitTitle(page);
      await page.screenshot({ path: out, type: "png" });
      optimizePng(out);
    };

    mkdirSync(join(ROOT, "public", "og", "livros"), { recursive: true });

    // The site's card: a real classic, not a slogan.
    if (!only.length) {
      const dc = cover("Dom Casmurro", "Machado de Assis");
      await shoot(
        cardHtml({
          coverSvg: dc.svg,
          panel: dc.panel,
          title: "Dom Casmurro, <em>grátis</em> no BookVerse",
          author: "de Machado de Assis",
          foot: "Clássicos em domínio público, para ler ou ouvir",
          pill: "",
        }),
        join(ROOT, "public", "og", "bookverse.png"),
      );
      console.log("public/og/bookverse.png");
    }

    const books = knownBooks().filter((b) => !only.length || only.includes(b.slug));
    for (const b of books) {
      const c = cover(b.title, b.author);
      await shoot(
        cardHtml({
          coverSvg: c.svg,
          panel: c.panel,
          title: esc(b.title),
          author: `de ${esc(b.author)}`,
          foot: b.lang === "pt" ? "Domínio público, em português" : "Domínio público, em inglês",
        }),
        join(ROOT, "public", "og", "livros", `${b.slug}.png`),
      );
      console.log(`public/og/livros/${b.slug}.png`);
    }
    await browser.close();
    rmSync(dir, { recursive: true, force: true });

    // The list the pages read, from what is on disk.
    const slugs = readdirSync(join(ROOT, "public", "og", "livros"))
      .filter((f) => f.endsWith(".png"))
      .map((f) => f.slice(0, -4))
      .filter((s) => knownBooks().some((b) => b.slug === s))
      .sort();
    writeFileSync(
      join(ROOT, "src", "lib", "og-cards.gen.ts"),
      `// Generated by scripts/og-images.mjs. Do not edit by hand.\n` +
        `/** Curated books with a share card at public/og/livros/<slug>.png. */\n` +
        `export const OG_BOOK_CARDS: ReadonlySet<string> = new Set<string>([\n` +
        slugs.map((s) => `  ${JSON.stringify(s)},\n`).join("") +
        `]);\n`,
    );
    console.log(`src/lib/og-cards.gen.ts (${slugs.length} cards)`);
  } finally {
    await vite.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
