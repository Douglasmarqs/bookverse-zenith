import { createFileRoute, Link } from "@tanstack/react-router";
import { BookOpen, PenLine } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { User } from "firebase/auth";

import { BookArt } from "@/components/book-art";
import { ComposerSheet } from "@/components/community/composer-sheet";
import { KIND_ICON } from "@/components/community/kinds";
import { PostCard } from "@/components/community/post-card";
import { useLiked, useMe } from "@/components/community/use-me";
import { LumiMascot } from "@/components/lumi-mascot";
import { TopBar } from "@/components/shell/top-bar";
import { ReadingProgressLine } from "@/components/reading-progress-line";
import { useRequireAuth } from "@/hooks/use-require-auth";
import {
  hiddenPosts,
  KIND_LABEL,
  subscribeWork,
  subscribeWorkPosts,
  type CommunityPost,
  type CommunityWork,
  type PostKind,
} from "@/lib/community";
import { slugFor } from "@/lib/library";
import { pageHead } from "@/lib/seo";

interface WorkSearch {
  title?: string;
  author?: string;
  cover?: string;
  /** From the reader: open the composer already filled in. */
  escrever?: PostKind;
  texto?: string;
  cap?: string;
}

const KINDS: PostKind[] = ["comentario", "pergunta", "trecho", "recomendacao"];
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : undefined);

export const Route = createFileRoute("/comunidade/$key")({
  head: () =>
    pageHead({
      name: "Conversa",
      description: "Leitores conversando sobre um livro no BookVerse.",
      path: "/comunidade",
      noindex: true,
    }),
  validateSearch: (s: Record<string, unknown>): WorkSearch => ({
    title: str(s.title, 200),
    author: str(s.author, 120),
    cover: typeof s.cover === "string" && /^https:\/\//.test(s.cover) ? s.cover : undefined,
    escrever: KINDS.includes(s.escrever as PostKind) ? (s.escrever as PostKind) : undefined,
    texto: str(s.texto, 1500),
    cap: str(s.cap, 80),
  }),
  component: GuardedWork,
});

function GuardedWork() {
  const { state, user, waited } = useRequireAuth();
  if (state !== "authenticated" || !user) {
    return (
      <div className="fade-late mx-auto grid min-h-[calc(100vh-8rem)] max-w-md place-items-center px-6 text-center">
        <div>
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-gold/30 border-t-gold" />
          <p className="mt-4 text-sm text-muted-foreground">
            {state === "loading" ? "Abrindo a conversa…" : "Entre para ver a conversa…"}
          </p>
        </div>
      </div>
    );
  }
  const page = <WorkPage user={user} />;
  // After a cold start's spinner the content fades in instead of popping.
  return waited ? <div className="page-enter">{page}</div> : page;
}

function WorkPage({ user }: { user: User }) {
  const me = useMe(user);
  const { key } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const [work, setWork] = useState<CommunityWork | null | undefined>(undefined);
  const [posts, setPosts] = useState<CommunityPost[] | null>(null);
  const [filter, setFilter] = useState<PostKind | "tudo">("tudo");
  const [composer, setComposer] = useState(!!search.escrever);
  const [hidden, setHidden] = useState<Set<string>>(() => hiddenPosts());

  useEffect(() => subscribeWork(key, setWork), [key]);
  useEffect(() => subscribeWorkPosts(key, setPosts, () => setPosts([])), [key]);

  const book = useMemo(() => {
    const title = search.title || work?.title || posts?.[0]?.book.title || "";
    const author = search.author || work?.author || posts?.[0]?.book.author || "";
    const cover = search.cover || work?.cover || posts?.[0]?.book.cover || null;
    return title ? { title, author, cover } : null;
  }, [search.title, search.author, search.cover, work, posts]);

  const visible = useMemo(
    () =>
      (posts ?? []).filter((p) => !hidden.has(p.id) && (filter === "tudo" || p.kind === filter)),
    [posts, hidden, filter],
  );
  const liked = useLiked(posts === null ? null : visible, user.uid);
  const readers = useMemo(() => new Set((posts ?? []).map((p) => p.uid)).size, [posts]);
  const counts = useMemo(() => {
    const c: Partial<Record<PostKind, number>> = {};
    for (const p of posts ?? []) c[p.kind] = (c[p.kind] ?? 0) + 1;
    return c;
  }, [posts]);
  // "Quem leu também indica": the pairs readers recommended from here.
  const alsoRead = useMemo(() => {
    const seen = new Map<string, { title: string; author: string; slug: string; n: number }>();
    for (const p of posts ?? [])
      if (p.pair) {
        const k = p.pair.slug;
        const prev = seen.get(k);
        seen.set(k, { ...p.pair, n: (prev?.n ?? 0) + 1 });
      }
    return [...seen.values()].sort((a, b) => b.n - a.n).slice(0, 8);
  }, [posts]);

  if (!book && (work === undefined || posts === null)) {
    return (
      <div className="mx-auto max-w-xl px-4 pt-24">
        <div className="h-40 animate-pulse rounded-[28px] bg-secondary" />
      </div>
    );
  }

  const title = book?.title ?? "Livro";
  const author = book?.author ?? "";
  const bookLink = {
    to: "/livro/$slug" as const,
    params: { slug: work?.slug || slugFor(title, author) },
    search: {
      title,
      ...(author ? { author } : {}),
      ...(book?.cover ? { cover: book.cover } : {}),
    },
  };

  return (
    <div className="mx-auto max-w-xl px-4 pb-40 lg:pb-16">
      {/* Long conversations: a thin line shows how far down you are. */}
      <ReadingProgressLine label="Progresso nesta conversa" />
      <TopBar titleAs="p" title="Conversa" fallback="/comunidade" />

      <section className="surface-card mt-2 flex gap-4 rounded-[28px] p-4">
        <Link {...bookLink} className="press w-[86px] shrink-0">
          <BookArt title={title} author={author} cover={book?.cover} />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-gold">
            {posts?.length
              ? `${posts.length} ${posts.length === 1 ? "publicação" : "publicações"} · ${readers} ${
                  readers === 1 ? "leitor" : "leitores"
                }`
              : "Conversa dos leitores"}
          </p>
          <h1 className="mt-1 font-display text-[22px] leading-tight">{title}</h1>
          {author && <p className="truncate text-[13.5px] text-muted-foreground">{author}</p>}
          <p className="mt-1.5 text-[12px] leading-snug text-faint">
            Todas as edições e formatos (catálogo, EPUB e PDF) conversam aqui.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setComposer(true)}
              className="press inline-flex h-9 items-center gap-1.5 rounded-full bg-foreground px-3.5 text-[13px] font-semibold text-background"
            >
              <PenLine className="h-4 w-4" /> Escrever
            </button>
            <Link
              {...bookLink}
              className="press inline-flex h-9 items-center gap-1.5 rounded-full bg-secondary px-3.5 text-[13px] font-semibold"
            >
              <BookOpen className="h-4 w-4" /> Ver o livro
            </Link>
          </div>
        </div>
      </section>

      {alsoRead.length > 0 && (
        <section className="mt-5">
          <p className="px-1 text-[12px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            Quem leu também indica
          </p>
          <div className="-mx-4 mt-2 flex gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
            {alsoRead.map((b) => (
              <Link
                key={b.slug}
                to="/livro/$slug"
                params={{ slug: b.slug }}
                search={{ title: b.title, ...(b.author ? { author: b.author } : {}) }}
                className="press w-[92px] shrink-0"
              >
                <BookArt title={b.title} author={b.author} />
                <p className="mt-1.5 line-clamp-2 text-[12px] font-semibold leading-tight">
                  {b.title}
                </p>
                {b.n > 1 && <p className="text-[11px] text-faint">{b.n} indicações</p>}
              </Link>
            ))}
          </div>
        </section>
      )}

      {(posts?.length ?? 0) > 0 && (
        <div
          role="tablist"
          aria-label="Filtrar publicações"
          className="-mx-4 mt-5 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]"
        >
          {(["tudo", ...KINDS] as const).map((k) => {
            if (k !== "tudo" && !counts[k]) return null;
            const Icon = k === "tudo" ? null : KIND_ICON[k];
            return (
              <button
                key={k}
                role="tab"
                aria-selected={filter === k}
                onClick={() => setFilter(k)}
                className={`press inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold ${
                  filter === k
                    ? "bg-foreground text-background"
                    : "bg-secondary text-muted-foreground"
                }`}
              >
                {Icon && <Icon className="h-3.5 w-3.5" />}
                {k === "tudo" ? "Tudo" : `${KIND_LABEL[k]} · ${counts[k]}`}
              </button>
            );
          })}
        </div>
      )}

      <div className="mt-3">
        {posts === null ? (
          <div className="space-y-3">
            {[0, 1].map((i) => (
              <div key={i} className="h-[160px] animate-pulse rounded-[24px] bg-secondary" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <div className="surface-card grid place-items-center rounded-[24px] px-6 py-8 text-center">
            <LumiMascot size={72} />
            <p className="mt-3 font-display text-[20px]">Ninguém falou deste livro ainda</p>
            <p className="mt-1 max-w-xs text-[13.5px] text-muted-foreground">
              Seja o primeiro: toque em Escrever, lá em cima, e conte o que está achando: uma
              pergunta, um trecho, uma indicação…
            </p>
          </div>
        ) : (
          <ul className="space-y-3">
            {visible.map((p) => (
              <li key={p.id}>
                <PostCard
                  post={p}
                  me={me}
                  liked={liked.has(p.id)}
                  showBook={false}
                  onHidden={(id) => setHidden((h) => new Set(h).add(id))}
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      {book && (
        <ComposerSheet
          open={composer}
          onClose={() => setComposer(false)}
          me={me}
          book={book}
          initial={{
            kind: search.escrever,
            text: search.texto,
            chapter: search.cap,
          }}
          onPosted={() =>
            // The passage brought from the reader is used: don't offer it again.
            search.escrever &&
            void navigate({
              search: { title: search.title, author: search.author, cover: search.cover },
              replace: true,
            })
          }
        />
      )}
    </div>
  );
}
