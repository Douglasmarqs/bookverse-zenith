import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { openLumiPanel } from "@/lib/lumi-panel-store";
import { DISCOVER_SEARCH } from "@/lib/nav";
import { FAUX_BOOKS } from "@/lib/faux-books";
import { LogoMark, Wordmark } from "@/components/brand/logo";

/**
 * Site footer (visitors' landing). Its signature is a short shelf of real
 * classics drawn in CSS: on desktop a spine leans out under the pointer,
 * and the ribbon bookmark of Dom Casmurro slides down when the reader
 * reaches the end of the page.
 */

/** Spine sizes, varied by hand so the row looks shelved, not generated. */
const SPINES: { w: number; h: number }[] = [
  { w: 26, h: 96 },
  { w: 22, h: 88 },
  { w: 30, h: 104 },
  { w: 20, h: 84 },
  { w: 24, h: 94 },
  { w: 28, h: 90 },
  { w: 21, h: 100 },
  { w: 25, h: 86 },
  { w: 32, h: 98 },
  { w: 22, h: 92 },
  { w: 27, h: 106 },
  { w: 20, h: 82 },
  { w: 26, h: 96 },
  { w: 23, h: 88 },
  { w: 29, h: 102 },
  { w: 22, h: 90 },
];

/** Short spine labels for the longer titles. */
const SHORT: Record<string, string> = {
  "Memórias Póstumas de Brás Cubas": "Brás Cubas",
  "Triste Fim de Policarpo Quaresma": "Policarpo",
  "Alice no País das Maravilhas": "Alice",
  "Orgulho e Preconceito": "Orgulho",
  "Contos Fluminenses": "Contos",
  "O Grande Gatsby": "Gatsby",
};

const link = "inline-flex min-h-[40px] items-center transition-colors hover:text-gold";

export function SiteFooter() {
  const endRef = useRef<HTMLDivElement>(null);
  const [atEnd, setAtEnd] = useState(false);

  // The ribbon comes down only when the very end of the page is on screen
  // and goes back up if the reader scrolls away again.
  useEffect(() => {
    const el = endRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => setAtEnd(!!entry?.isIntersecting), {
      threshold: 0,
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <footer className="site-footer relative mt-12 bg-card/40" data-end={atEnd || undefined}>
      <div className="relative mx-auto max-w-7xl px-5 md:px-8">
        <div aria-hidden className="footer-shelf">
          {FAUX_BOOKS.map((b, i) => {
            const s = SPINES[i % SPINES.length]!;
            return (
              <span
                key={b.title}
                className="footer-spine"
                style={{
                  width: s.w,
                  height: s.h,
                  ["--s-bg" as string]: b.bg,
                  ["--s-fg" as string]: b.fg,
                }}
              >
                <span className="spine h-full w-full text-[9.5px]">
                  <span className="truncate">{SHORT[b.title] ?? b.title}</span>
                </span>
              </span>
            );
          })}
        </div>
        {/* Dom Casmurro's ribbon, hanging from the first spine. */}
        <span aria-hidden className="footer-ribbon" style={{ background: FAUX_BOOKS[0]!.accent }} />
      </div>
      <div className="footer-plank" aria-hidden />

      <div className="mx-auto grid max-w-7xl grid-cols-2 gap-x-6 gap-y-10 px-5 pb-12 pt-20 md:grid-cols-12 md:px-8">
        <div className="col-span-2 md:col-span-5">
          <Link to="/" className="inline-flex items-center gap-2.5">
            <LogoMark size={34} />
            <Wordmark className="text-xl" />
          </Link>
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-muted-foreground">
            Clássicos de domínio público, seus EPUBs e PDFs e um leitor feito para horas seguidas de
            leitura. Quando um trecho ficar difícil, a Lumi explica.
          </p>
          <button
            type="button"
            onClick={() => openLumiPanel()}
            className="press mt-5 inline-flex h-11 items-center rounded-[12px] px-4 text-sm font-semibold shadow-[inset_0_0_0_1px_var(--border)] hover:bg-surface-2"
          >
            Fale com a Lumi
          </button>
        </div>
        <FooterCol title="Ler">
          <li>
            <Link to="/descobrir" search={DISCOVER_SEARCH} className={link}>
              Explorar
            </Link>
          </li>
          <li>
            <Link to="/descobrir" search={{ categoria: "classicos-brasileiros" }} className={link}>
              Clássicos brasileiros
            </Link>
          </li>
          <li>
            <Link to="/descobrir" search={{ categoria: "uma-noite" }} className={link}>
              Para ler em uma noite
            </Link>
          </li>
          <li>
            <Link to="/descobrir" search={{ categoria: "poesia" }} className={link}>
              Poesia
            </Link>
          </li>
        </FooterCol>
        <FooterCol title="Comunidade">
          <li>
            <Link to="/comunidade" className={link}>
              Comunidade
            </Link>
          </li>
          <li>
            <Link to="/desafios" className={link}>
              Desafios
            </Link>
          </li>
          <li>
            <Link to="/ranking" className={link}>
              Ranking
            </Link>
          </li>
        </FooterCol>
        <FooterCol title="BookVerse">
          <li>
            <Link to="/sobre" className={link}>
              Sobre
            </Link>
          </li>
          <li>
            <Link to="/privacidade" className={link}>
              Privacidade
            </Link>
          </li>
          <li>
            <Link to="/termos" className={link}>
              Termos
            </Link>
          </li>
          <li>
            <Link to="/contato" className={link}>
              Contato
            </Link>
          </li>
        </FooterCol>
      </div>
      <div ref={endRef} className="border-t border-border/60">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6 text-xs text-muted-foreground md:px-8">
          <p>© {new Date().getFullYear()} BookVerse. Feito para quem ama ler.</p>
          <p>
            Obras de domínio público via Project Gutenberg, Wikisource, Standard Ebooks e Internet
            Archive.
          </p>
        </div>
      </div>
    </footer>
  );
}

function FooterCol({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="md:col-span-2 md:last:col-span-3">
      <h2 className="font-sans text-[11px] font-semibold uppercase tracking-[0.2em] text-faint">
        {title}
      </h2>
      <ul className="mt-2 text-sm text-muted-foreground">{children}</ul>
    </div>
  );
}
