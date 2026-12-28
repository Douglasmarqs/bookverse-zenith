import { Link } from "@tanstack/react-router";
import { motion, useReducedMotion } from "motion/react";
import { ArrowRight, MessagesSquare } from "lucide-react";
import { useEffect, useState } from "react";

import { BookArt } from "@/components/book-art";
import { hiddenPosts, subscribeFeed, type CommunityPost } from "@/lib/community";
import { KIND_ICON, KIND_TINT } from "./kinds";

/** "Na comunidade" on Início: the latest posts, a tap away from the talk. */
export function CommunityTeaser({ delay = 0 }: { delay?: number }) {
  const reduce = useReducedMotion();
  const [posts, setPosts] = useState<CommunityPost[] | null>(null);
  useEffect(
    () =>
      subscribeFeed(
        (p) => {
          const hidden = hiddenPosts();
          setPosts(p.filter((x) => !hidden.has(x.id)).slice(0, 3));
        },
        () => setPosts([]),
        6,
      ),
    [],
  );
  if (posts === null) return null;

  return (
    <motion.section
      initial={reduce ? false : { opacity: 0.55, transform: "translateY(14px)" }}
      animate={{ opacity: 1, transform: "none" }}
      transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1], delay }}
      className="mt-8 lg:mt-10"
      aria-label="Na comunidade"
    >
      <div className="mb-3.5 flex items-center justify-between gap-3 px-1">
        <h2 className="min-w-0 truncate text-[21px] lg:text-[26px]">Na comunidade</h2>
        <Link
          to="/comunidade"
          className="rounded-full px-1 text-[13.5px] font-semibold text-muted-foreground transition-colors hover:text-foreground"
        >
          Ver tudo
        </Link>
      </div>
      {posts.length === 0 ? (
        <Link
          to="/comunidade"
          className="press surface-card flex items-center gap-3.5 rounded-[24px] p-4"
        >
          <span
            className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] text-[#131313] dark:text-foreground"
            style={{ background: "var(--mint)" }}
          >
            <MessagesSquare className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold">Converse com outros leitores</span>
            <span className="block text-[12.5px] text-muted-foreground">
              Comente o que está lendo, pergunte, recomende
            </span>
          </span>
          <ArrowRight className="h-4 w-4 shrink-0 text-faint" />
        </Link>
      ) : (
        <ul className="surface-card divide-y divide-border rounded-[24px] px-4">
          {posts.map((p) => {
            const Icon = KIND_ICON[p.kind];
            return (
              <li key={p.id}>
                <Link
                  to="/comunidade/$key"
                  params={{ key: p.workKey }}
                  search={{
                    title: p.book.title,
                    ...(p.book.author ? { author: p.book.author } : {}),
                    ...(p.book.cover ? { cover: p.book.cover } : {}),
                  }}
                  className="press flex items-center gap-3 py-3"
                >
                  <span className="w-[34px] shrink-0">
                    <BookArt
                      title={p.book.title}
                      author={p.book.author}
                      cover={p.book.cover}
                      showText={false}
                    />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-[12px] font-semibold text-muted-foreground">
                      <span
                        className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full text-[#131313] dark:text-foreground"
                        style={{ background: KIND_TINT[p.kind] }}
                      >
                        <Icon className="h-2.5 w-2.5" strokeWidth={2.6} />
                      </span>
                      <span className="truncate">
                        {p.name.split(" ")[0]} · {p.book.title}
                      </span>
                    </span>
                    <span className="mt-0.5 block truncate text-[14px] leading-snug">
                      {p.spoiler ? "Contém spoiler. Toque para ver" : p.text}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </motion.section>
  );
}
