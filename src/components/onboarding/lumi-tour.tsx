import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "@tanstack/react-router";

import { Lumi, type LumiPose } from "@/components/brand/lumi";
import { afterIntro } from "@/lib/intro";
import { markTourSeen, takeTourReplay, tourSeen } from "@/lib/tour";

interface Step {
  /** `data-tour` of the thing to light up; none = a centred card. */
  target?: string;
  pose: LumiPose;
  title: string;
  body: string;
  tips?: string[];
  /** The last step for guests: create an account or carry on without. */
  ask?: boolean;
}

const STEPS: Step[] = [
  {
    pose: "hello",
    title: "Oi! Eu sou a Lumi",
    body: "Vou te mostrar o BookVerse em meio minuto. Dá para pular quando quiser.",
  },
  {
    target: "nav/descobrir",
    pose: "explaining",
    title: "Explorar",
    body: "Clássicos em domínio público, gratuitos e legais, em português e em outros idiomas. Toque em um e comece a ler na hora.",
  },
  {
    target: "search",
    pose: "thinking",
    title: "Busca",
    body: "Procure por título, autor ou assunto. Se não souber o que ler, eu ajudo a escolher.",
  },
  {
    target: "nav/biblioteca",
    pose: "reading",
    title: "Sua Biblioteca",
    body: "Seus livros numa estante. Importe EPUB, PDF, TXT, MOBI e outros: ficam na sua conta e abrem em qualquer aparelho.",
  },
  {
    target: "nav/perfil",
    pose: "celebrating",
    title: "Você",
    body: "Metas, diário de leitura, desafios e ranking. E a Comunidade: conversas sobre livros com outros leitores.",
  },
  {
    pose: "listening",
    title: "Ouvir o livro",
    body: "Toque em Ouvir dentro de qualquer livro:",
    tips: [
      "Vozes naturais, que narram como gente — nada de voz robótica",
      "Ler junto: o texto acompanha a narração, frase a frase",
      "Seus arquivos usam a voz do aparelho; a natural, só se você permitir",
    ],
  },
  {
    pose: "reading",
    title: "Na hora de ler",
    body: "Alguns gestos que valem ouro:",
    tips: [
      "Toque nas bordas (ou deslize) para virar a página",
      "Segure uma palavra para marcar, anotar ou me perguntar",
      "Puxe a barrinha de baixo: ajustes e eu, sempre à mão",
    ],
  },
  {
    pose: "hello",
    title: "Quer criar sua conta?",
    body: "Tudo o que mostrei funciona sem conta. Com uma conta grátis, você ainda ganha:",
    tips: [
      "Livros, marcações e progresso salvos em todos os aparelhos",
      "A Comunidade e as indicações entre leitores",
      "Metas, sequência e lembretes que te acompanham",
    ],
    ask: true,
  },
];

type Box = { x: number; y: number; w: number; h: number };

/** The visible element for a step (dock on phones, sidebar on desktop). */
function findTarget(id?: string): HTMLElement | null {
  if (!id) return null;
  const all = document.querySelectorAll<HTMLElement>(`[data-tour="${id}"]`);
  for (const el of all) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden") return el;
  }
  return null;
}

/**
 * Lumi's first-run tour: a short, skippable walk through the app that
 * lights up each place it talks about. Shown once per account (saved in
 * Firestore), and again from Ajustes → "Rever o tour".
 */
export function LumiTour({ uid, guest, ready }: { uid: string; guest: boolean; ready: boolean }) {
  const reduce = useReducedMotion();
  const navigate = useNavigate();
  // Members already have an account: no "criar conta" question for them.
  const steps = guest ? STEPS : STEPS.filter((s) => !s.ask);
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const [vw, setVw] = useState(0);
  const [vh, setVh] = useState(0);

  useEffect(() => {
    if (!ready) return;
    let alive = true;
    let stop = () => {};
    const replay = takeTourReplay();
    void (replay ? Promise.resolve(false) : tourSeen(uid, guest)).then((seen) => {
      if (!alive || seen) return;
      stop = afterIntro(() => {
        // Let the home screen settle first.
        const t = setTimeout(() => alive && setOpen(true), 900);
        stop = () => clearTimeout(t);
      });
    });
    return () => {
      alive = false;
      stop();
    };
  }, [uid, guest, ready]);

  const step = steps[i];
  const measure = useCallback(() => {
    setVw(window.innerWidth);
    setVh(window.innerHeight);
    const el = findTarget(step?.target);
    if (!el) return setBox(null);
    const r = el.getBoundingClientRect();
    const pad = 8;
    setBox({ x: r.left - pad, y: r.top - pad, w: r.width + pad * 2, h: r.height + pad * 2 });
  }, [step?.target]);

  // Each step: bring its target on screen once (instantly), then measure.
  // The page is frozen during the tour (below), so there's no per-scroll
  // re-measuring and nothing to chase while the reader scrolls.
  useLayoutEffect(() => {
    if (!open) return;
    const el = findTarget(step?.target);
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.top < 0 || r.bottom > window.innerHeight)
        el.scrollIntoView({ block: "center", behavior: "instant" as ScrollBehavior });
    }
    measure();
    let raf = 0;
    const onResize = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    };
    window.addEventListener("resize", onResize);
    window.visualViewport?.addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      window.visualViewport?.removeEventListener("resize", onResize);
    };
  }, [open, measure, step?.target]);

  // Freeze the page under the tour: no scroll (touch, wheel or keys)
  // behind the dimmed screen. iOS ignores `overflow: hidden` for touch,
  // hence the non-passive touchmove guard on the overlay.
  const overlayRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const html = document.documentElement;
    const body = document.body;
    const gap = window.innerWidth - html.clientWidth;
    const prev = [html.style.overflow, body.style.overflow, body.style.paddingRight] as const;
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    if (gap > 0) body.style.paddingRight = `${gap}px`;
    const el = overlayRef.current;
    const block = (e: Event) => e.preventDefault();
    el?.addEventListener("touchmove", block, { passive: false });
    el?.addEventListener("wheel", block, { passive: false });
    return () => {
      html.style.overflow = prev[0];
      body.style.overflow = prev[1];
      body.style.paddingRight = prev[2];
      el?.removeEventListener("touchmove", block);
      el?.removeEventListener("wheel", block);
    };
  }, [open]);

  const finish = useCallback(
    (status: "done" | "skipped") => {
      setOpen(false);
      void markTourSeen(uid, guest, status);
    },
    [uid, guest],
  );

  // Guests who skip still get Lumi's one question: account or not.
  const askAt = steps.findIndex((s) => s.ask);
  const skip = useCallback(() => {
    if (askAt >= 0 && i < askAt) setI(askAt);
    else finish("skipped");
  }, [askAt, i, finish]);

  const signUp = useCallback(() => {
    finish("done");
    void navigate({ to: "/auth", search: { redirect: "/", modo: "criar" } });
  }, [finish, navigate]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") skip();
      if (e.key === "ArrowRight") setI((n) => Math.min(steps.length - 1, n + 1));
      if (e.key === "ArrowLeft") setI((n) => Math.max(0, n - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, skip, steps.length]);

  if (typeof document === "undefined") return null;
  const last = i === steps.length - 1;

  // Card goes on the side of the screen away from the lit-up target.
  const below = box ? box.y + box.h / 2 < vh / 2 : false;
  // Desktop sidebar: the card sits right beside the lit-up item.
  const beside = !!box && vw >= 1024 && box.x + box.w < vw * 0.3;
  const cardStyle: React.CSSProperties = beside
    ? {
        left: box.x + box.w + 18,
        right: "auto",
        width: 380,
        margin: 0,
        top: Math.max(16, Math.min(vh - 320, box.y - 24)),
      }
    : box
      ? below
        ? { top: Math.min(vh - 300, box.y + box.h + 14) }
        : { bottom: Math.max(16, vh - box.y + 14) }
      : { top: "50%", translate: "0 -50%" };

  const hole = box ?? { x: vw / 2, y: vh / 2, w: 0, h: 0 };
  const spring = reduce
    ? { duration: 0 }
    : ({ type: "spring", stiffness: 420, damping: 38 } as const);

  return createPortal(
    <AnimatePresence>
      {open && step && (
        <motion.div
          key="tour"
          ref={overlayRef}
          role="dialog"
          aria-modal="true"
          aria-label="Tour da Lumi"
          className="fixed inset-0 z-[90] touch-none overscroll-none"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.22 } }}
        >
          {/* Dim everything but the spotlight: one element whose huge
              shadow is the dimming, moved with transforms (GPU) — no
              full-screen mask to repaint. No target: a zero-size hole in
              the middle, i.e. the whole screen dimmed. */}
          <motion.div
            aria-hidden
            className="pointer-events-none absolute left-0 top-0 will-change-transform"
            initial={false}
            animate={{
              x: hole.x,
              y: hole.y,
              width: hole.w,
              height: hole.h,
              borderRadius: box ? 20 : 0,
            }}
            transition={spring}
            style={{ boxShadow: "0 0 0 200vmax rgba(8,8,10,.62)" }}
          />
          {box && (
            <motion.div
              aria-hidden
              className="pointer-events-none absolute left-0 top-0 rounded-[20px] will-change-transform"
              initial={{ opacity: 0, x: box.x, y: box.y, width: box.w, height: box.h }}
              animate={{ opacity: 1, x: box.x, y: box.y, width: box.w, height: box.h }}
              transition={spring}
              style={{
                boxShadow: "0 0 0 2px var(--gold, #FF4D1A), 0 0 24px 4px rgba(255,77,26,.35)",
              }}
            >
              {!reduce && (
                <motion.span
                  className="absolute inset-0 rounded-[20px]"
                  style={{ boxShadow: "0 0 0 2px rgba(255,77,26,.6)" }}
                  animate={{ scale: [1, 1.12], opacity: [0.8, 0] }}
                  transition={{ duration: 1.4, repeat: Infinity, ease: "easeOut" }}
                />
              )}
            </motion.div>
          )}

          {/* Clicks on the dim area do nothing (no accidental exits). */}
          <div className="absolute inset-0" onClick={(e) => e.stopPropagation()} />

          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={i}
              className="absolute inset-x-4 mx-auto max-w-[400px]"
              style={cardStyle}
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: below ? -10 : 10, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={
                reduce
                  ? { opacity: 0, transition: { duration: 0.1 } }
                  : { opacity: 0, scale: 0.98, transition: { duration: 0.12 } }
              }
              transition={{ type: "spring", stiffness: 480, damping: 36 }}
            >
              <div className="relative rounded-[26px] bg-card p-4 pt-3 text-foreground shadow-[0_24px_60px_-20px_rgba(0,0,0,.55)]">
                <div className="flex items-start gap-3">
                  <motion.div
                    className="-mt-9 shrink-0"
                    initial={reduce ? false : { scale: 0.6, rotate: -12, y: 10 }}
                    animate={{ scale: 1, rotate: 0, y: 0 }}
                    transition={{ type: "spring", stiffness: 360, damping: 14, delay: 0.05 }}
                  >
                    <Lumi pose={step.pose} size={72} shadow={false} />
                  </motion.div>
                  <div className="min-w-0 flex-1 pt-1.5">
                    <p className="font-display text-[19px] leading-tight">{step.title}</p>
                    <p className="mt-1 text-[14px] leading-snug text-muted-foreground">
                      {step.body}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={skip}
                    aria-label={step.ask ? "Continuar sem conta" : "Pular tour"}
                    className="-mr-1 grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-secondary"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                {step.tips && (
                  <ul className="mt-3 space-y-1.5">
                    {step.tips.map((t, k) => (
                      <motion.li
                        key={t}
                        initial={reduce ? false : { opacity: 0, x: 8 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: 0.12 + k * 0.07 }}
                        className="flex gap-2 rounded-[14px] bg-secondary px-3 py-2 text-[13.5px] leading-snug"
                      >
                        <span className="text-gold">•</span>
                        {t}
                      </motion.li>
                    ))}
                  </ul>
                )}
                {step.ask ? (
                  <div className="mt-4 flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={signUp}
                      className="press flex h-11 items-center justify-center gap-1.5 rounded-full bg-foreground px-4 text-[14.5px] font-semibold text-background"
                    >
                      Criar conta grátis
                      <ArrowRight className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => finish("done")}
                      className="press h-11 rounded-full bg-secondary px-4 text-[14.5px] font-semibold"
                    >
                      Continuar sem conta
                    </button>
                  </div>
                ) : (
                  <div className="mt-4 flex items-center gap-2">
                    <div
                      className="flex flex-1 gap-1.5"
                      aria-label={`Passo ${i + 1} de ${steps.length}`}
                    >
                      {steps.map((_, k) => (
                        <span
                          key={k}
                          className="h-1.5 rounded-full transition-all duration-300"
                          style={{
                            width: k === i ? 18 : 6,
                            background: k <= i ? "var(--gold, #FF4D1A)" : "var(--border)",
                          }}
                        />
                      ))}
                    </div>
                    {i > 0 ? (
                      <button
                        type="button"
                        onClick={() => setI(i - 1)}
                        aria-label="Voltar"
                        className="press grid h-10 w-10 place-items-center rounded-full bg-secondary"
                      >
                        <ArrowLeft className="h-4 w-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={skip}
                        className="press h-10 rounded-full px-3 text-[13.5px] font-semibold text-muted-foreground"
                      >
                        Pular
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => (last ? finish("done") : setI(i + 1))}
                      className="press flex h-10 items-center gap-1.5 rounded-full bg-foreground px-4 text-[14px] font-semibold text-background"
                    >
                      {last ? "Começar a ler" : i === 0 ? "Vamos lá" : "Próximo"}
                      {!last && <ArrowRight className="h-4 w-4" />}
                    </button>
                  </div>
                )}
              </div>
            </motion.div>
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
