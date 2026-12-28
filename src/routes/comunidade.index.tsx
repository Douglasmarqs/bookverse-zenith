import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Flame, MessagesSquare, PenLine, Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { User } from "firebase/auth";

import { BookArt } from "@/components/book-art";
import { ComposerSheet } from "@/components/community/composer-sheet";
import { PostCard } from "@/components/community/post-card";
import { useLiked, useMe } from "@/components/community/use-me";
import { LumiMascot } from "@/components/lumi-mascot";
import { TopBar } from "@/components/shell/top-bar";
import { useRequireAuth } from "@/hooks/use-require-auth";
import {
  hiddenPosts,
  subscribeFeed,
  subscribeRecommendations,
  subscribeTrendingWorks,
  type CommunityPost,
  type CommunityWork,
} from "@/lib/community";
import { pageHead } from "@/lib/seo";

type Tab = "agora" | "alta" | "recomendacoes";

export const Route = createFileRoute("/comunidade/")({
  head: () =>
    pageHead({
      name: "Comunidade",
      description: "Conversas, recomendações e trechos de leitores do BookVerse.",
      path: "/comunidade",
      noindex: true,
    }),
  validateSearch: (s: Record<string, unknown>): { aba?: Tab; escrever?: true } => ({
    aba: s.aba === "alta" || s.aba === "recomendacoes" ? s.aba : undefined,
    // Opened from the dock's shortcuts: start with the composer open.
    escrever: s.escrever === true || s.escrever === "1" ? true : undefined,
  }),
  component: GuardedCommunity,
});

function GuardedCommunity() {
  const { state, user, waited } = useRequireAuth();
  if (state !== "authenticated" || !user) {
    return (
      <div className="fade-late mx-auto grid min-h-[calc(100vh-8rem)] max-w-md place-items-center px-6 text-center">
        <div>
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-gold/30 border-t-gold" />
          <p className="mt-4 text-sm text-muted-foreground">
            {state === "loading" ? "Abrindo a comunidade…" : "Entre para ver a comunidade…"}
          </p>
        </div>
      </div>
    );
  }
  const page = <CommunityPage user={user} />;
  // After a cold start's spinner the content fades in instead of popping.
  return waited ? <div className="page-enter">{page}</div> : page;
}

const TABS: [Tab, string][] = [
  ["agora", "Agora"],
  ["alta", "Em alta"],
  ["recomendacoes", "Recomendações"],
];

function CommunityPage({ user }: { user: User }) {
  const me = useMe(user);
  const navigate = useNavigate();
  const { aba, escrever } = Route.useSearch();
  const tab: Tab = aba ?? "agora";
  const [composer, setComposer] = useState(Boolean(escrever));
  // The shortcut's flag is one-shot: drop it so a reload or "back" doesn't
  // open the composer again.
  useEffect(() => {
    if (escrever) void navigate({ to: "/comunidade", search: { aba }, replace: true });
  }, [escrever, aba, navigate]);
  const [feed, setFeed] = useState<CommunityPost[] | null>(null);
  const [recs, setRecs] = useState<CommunityPost[] | null>(null);
  const [works, setWorks] = useState<CommunityWork[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [hidden, setHidden] = useState<Set<string>>(() => hiddenPosts());

  useEffect(() => subscribeFeed(setFeed, () => setFailed(true)), []);
  useEffect(
    () =>
      tab === "recomendacoes"
        ? subscribeRecommendations(setRecs, () => setFailed(true))
        : undefined,
    [tab],
  );
  useEffect(() => subscribeTrendingWorks(setWorks, () => setFailed(true)), []);

  const list = (tab === "recomendacoes" ? recs : feed)?.filter((p) => !hidden.has(p.id)) ?? null;
  const liked = useLiked(tab === "alta" ? null : list, user.uid);
  const readers = useMemo(() => new Set((feed ?? []).map((p) => p.uid)).size, [feed]);

  // One "Escrever": the hero's. The floating pen only shows up once the
  // hero has scrolled away, so the two are never on screen together.
  const heroRef = useRef<HTMLElement>(null);
  const [heroGone, setHeroGone] = useState(false);
  useEffect(() => {
    const el = heroRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setHeroGone(!e.isIntersecting), {
      rootMargin: "-64px 0px 0px 0px",
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div className="mx-auto max-w-xl px-4 pb-40 lg:pb-16">
      <TopBar title="Comunidade" fallback="/perfil" />

      <section
        ref={heroRef}
        className="relative mt-2 overflow-hidden rounded-[28px] bg-gold px-5 pb-5 pt-4 text-white"
      >
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-[11.5px] font-bold uppercase tracking-[0.14em] text-white/85">
              <MessagesSquare className="h-3.5 w-3.5" /> Leitores do BookVerse
            </p>
            <p className="mt-1.5 font-display text-[25px] leading-[1.08] tracking-[-0.02em]">
              Converse sobre o livro que você está lendo
            </p>
          </div>
          <LumiMascot size={72} />
        </div>
        <p className="mt-2 text-[13.5px] leading-snug text-white/90">
          No app, em EPUB ou em PDF: cada livro tem uma só conversa, com comentários, perguntas,
          trechos e recomendações.
        </p>
        <div className="mt-4 flex items-center gap-3">
          <button
            type="button"
            onClick={() => setComposer(true)}
            className="press inline-flex h-11 items-center gap-2 rounded-full bg-white px-5 text-[14.5px] font-semibold text-[#131313]"
          >
            <PenLine className="h-4 w-4" /> Escrever
          </button>
          {readers > 0 && (
            <span className="text-[12.5px] font-semibold text-white/85">
              {readers} {readers === 1 ? "leitor" : "leitores"} conversando
            </span>
          )}
        </div>
      </section>

      <div
        role="tablist"
        aria-label="Seções da comunidade"
        className="sticky top-[calc(env(safe-area-inset-top)+3.4rem)] z-20 -mx-4 mt-4 flex gap-2 bg-background/85 px-4 py-2 backdrop-blur-md lg:static lg:bg-transparent"
      >
        {TABS.map(([k, l]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            onClick={() =>
              void navigate({
                to: "/comunidade",
                search: k === "agora" ? {} : { aba: k },
                replace: true,
              })
            }
            className={`press h-9 rounded-full px-4 text-[13.5px] font-semibold transition-colors ${
              tab === k ? "bg-foreground text-background" : "bg-secondary text-muted-foreground"
            }`}
          >
            {l}
          </button>
        ))}
      </div>

      {failed && (
        <p className="mt-3 rounded-[16px] bg-secondary px-4 py-3 text-[13px] text-muted-foreground">
          Não foi possível carregar tudo agora. Confira sua conexão.
        </p>
      )}

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={tab}
          initial={{ opacity: 0, transform: "translateY(8px)" }}
          animate={{ opacity: 1, transform: "none" }}
          exit={{ opacity: 0, transform: "translateY(-4px)" }}
          transition={{ duration: 0.2 }}
          className="mt-3"
        >
          {tab === "alta" ? (
            <Trending works={works} />
          ) : list === null ? (
            <Skeleton />
          ) : list.length === 0 ? (
            <Empty recs={tab === "recomendacoes"} />
          ) : (
            <ul className="space-y-3">
              {list.map((p) => (
                <li key={p.id}>
                  <PostCard
                    post={p}
                    me={me}
                    liked={liked.has(p.id)}
                    onHidden={(id) => setHidden((h) => new Set(h).add(id))}
                  />
                </li>
              ))}
            </ul>
          )}
        </motion.div>
      </AnimatePresence>

      {/* Quick "Escrever" above the dock on phones, once the hero's is gone. */}
      <AnimatePresence>
        {heroGone && !composer && (
          <motion.button
            key="fab"
            type="button"
            onClick={() => setComposer(true)}
            aria-label="Escrever na comunidade"
            initial={{ opacity: 0, scale: 0.6, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.6, y: 12 }}
            transition={{ type: "spring", stiffness: 420, damping: 30 }}
            className="press fixed bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+84px)] right-4 z-[41] grid h-14 w-14 place-items-center rounded-full bg-foreground text-background shadow-[0_14px_30px_-10px_rgba(0,0,0,.45)] lg:hidden"
          >
            <PenLine className="h-[22px] w-[22px]" />
          </motion.button>
        )}
      </AnimatePresence>

      <ComposerSheet
        open={composer}
        onClose={() => setComposer(false)}
        me={me}
        initial={tab === "recomendacoes" ? { kind: "recomendacao" } : undefined}
      />
    </div>
  );
}

function Skeleton() {
  return (
    <div className="space-y-3">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-[168px] animate-pulse rounded-[24px] bg-secondary" />
      ))}
    </div>
  );
}

function Empty({ recs }: { recs: boolean }) {
  return (
    <div className="surface-card grid place-items-center rounded-[24px] px-6 py-8 text-center">
      <LumiMascot size={72} />
      <p className="mt-3 font-display text-[20px]">
        {recs ? "Nenhuma recomendação ainda" : "A conversa começa com você"}
      </p>
      <p className="mt-1 max-w-xs text-[13.5px] text-muted-foreground">
        {recs
          ? "Toque em Escrever, lá em cima, e indique um livro: “se gostou de Dom Casmurro, leia…”."
          : "Toque em Escrever, lá em cima, para comentar o livro que está lendo, perguntar ou compartilhar um trecho."}
      </p>
    </div>
  );
}

function Trending({ works }: { works: CommunityWork[] | null }) {
  if (works === null) return <Skeleton />;
  if (works.length === 0)
    return (
      <div className="surface-card rounded-[24px] px-6 py-8 text-center text-[13.5px] text-muted-foreground">
        Quando os leitores começarem a conversar, os livros mais comentados aparecem aqui.
      </div>
    );
  return (
    <ul className="space-y-2.5">
      {works.map((w, i) => (
        <li key={w.key}>
          <Link
            to="/comunidade/$key"
            params={{ key: w.key }}
            search={{
              title: w.title,
              ...(w.author ? { author: w.author } : {}),
              ...(w.cover ? { cover: w.cover } : {}),
            }}
            className="press surface-card flex items-center gap-3.5 rounded-[22px] p-3 pr-4"
          >
            <span className="w-[52px] shrink-0">
              <BookArt title={w.title} author={w.author} cover={w.cover} showText={false} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-[11.5px] font-bold uppercase tracking-[0.08em] text-gold">
                {i < 3 ? <Flame className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
                {w.posts} {w.posts === 1 ? "conversa" : "conversas"}
              </span>
              <span className="mt-0.5 block truncate font-display text-[17px] leading-tight">
                {w.title}
              </span>
              <span className="block truncate text-[12.5px] text-muted-foreground">
                {w.author || "Autor desconhecido"}
              </span>
              {w.lastText && (
                <span className="mt-1 block truncate text-[12.5px] text-faint">
                  <b className="font-semibold text-muted-foreground">{w.lastName.split(" ")[0]}:</b>{" "}
                  {w.lastText}
                </span>
              )}
            </span>
            <ArrowRight className="h-4 w-4 shrink-0 text-faint" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
