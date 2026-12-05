import { Link } from "@tanstack/react-router";
import { ArrowRight, MessagesSquare, PenLine } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { User } from "firebase/auth";

import { communityBook, subscribeWorkPosts, type CommunityPost } from "@/lib/community";
import { ComposerSheet } from "./composer-sheet";
import { PostCard } from "./post-card";
import { useLiked, useMe } from "./use-me";

/** The community conversation about a book, on its page. */
export function BookConversation({
  user,
  title,
  author,
  cover,
}: {
  user: User | null;
  title: string;
  author: string;
  cover: string | null;
}) {
  if (!user || user.isAnonymous)
    return (
      <div className="surface-card mt-2 rounded-[24px] p-5 text-center">
        <MessagesSquare className="mx-auto h-7 w-7 text-gold" />
        <p className="mt-2 font-display text-[19px]">Converse com outros leitores</p>
        <p className="mt-1 text-[13.5px] text-muted-foreground">
          Comentários, perguntas, trechos e recomendações sobre este livro — em qualquer formato.
        </p>
        <Link
          to="/auth"
          search={{ redirect: "/comunidade" }}
          className="btn-primary mx-auto mt-4 inline-flex h-11 items-center px-6 text-[14px]"
        >
          Entrar para participar
        </Link>
      </div>
    );
  return <Conversation user={user} title={title} author={author} cover={cover} />;
}

function Conversation({
  user,
  title,
  author,
  cover,
}: {
  user: User;
  title: string;
  author: string;
  cover: string | null;
}) {
  const me = useMe(user);
  const book = useMemo(() => communityBook({ title, author, cover }), [title, author, cover]);
  const [posts, setPosts] = useState<CommunityPost[] | null>(null);
  const [composer, setComposer] = useState(false);
  useEffect(() => subscribeWorkPosts(book.key, setPosts, () => setPosts([])), [book.key]);
  const top = useMemo(() => (posts ?? []).slice(0, 3), [posts]);
  const liked = useLiked(posts === null ? null : top, user.uid);
  const link = {
    to: "/comunidade/$key" as const,
    params: { key: book.key },
    search: {
      title: book.title,
      ...(book.author ? { author: book.author } : {}),
      ...(book.cover ? { cover: book.cover } : {}),
    },
  };

  return (
    <div className="mt-2">
      <div className="flex items-center gap-3">
        <p className="min-w-0 flex-1 text-[13.5px] text-muted-foreground">
          {posts === null
            ? "Carregando a conversa…"
            : posts.length
              ? `${posts.length} ${posts.length === 1 ? "publicação" : "publicações"} de leitores, em todas as edições`
              : "Ninguém falou deste livro ainda. Comece a conversa!"}
        </p>
        <button
          type="button"
          onClick={() => setComposer(true)}
          className="press inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-foreground px-3.5 text-[13px] font-semibold text-background"
        >
          <PenLine className="h-4 w-4" /> Escrever
        </button>
      </div>

      {posts === null ? (
        <div className="mt-3 h-[150px] animate-pulse rounded-[24px] bg-secondary" />
      ) : (
        <ul className="mt-3 space-y-3">
          {top.map((p) => (
            <li key={p.id}>
              <PostCard post={p} me={me} liked={liked.has(p.id)} showBook={false} />
            </li>
          ))}
        </ul>
      )}

      {(posts?.length ?? 0) > 0 && (
        <Link
          {...link}
          className="press mt-3 flex h-11 items-center justify-center gap-1.5 rounded-full bg-secondary text-[14px] font-semibold"
        >
          {posts!.length > 3 ? "Ver toda a conversa" : "Abrir a conversa"}{" "}
          <ArrowRight className="h-4 w-4" />
        </Link>
      )}

      <ComposerSheet
        open={composer}
        onClose={() => setComposer(false)}
        me={me}
        book={{ title, author, cover }}
      />
    </div>
  );
}
