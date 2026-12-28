import { createFileRoute, Link } from "@tanstack/react-router";
import { motion } from "motion/react";
import { ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";

import { BookArt } from "@/components/book-art";
import { LumiMascot } from "@/components/lumi-mascot";
import { TopBar } from "@/components/shell/top-bar";
import { useRequireAuth } from "@/hooks/use-require-auth";
import { subscribeMyShares, type Share } from "@/lib/shares";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/indicacoes")({
  head: () =>
    pageHead({
      name: "Indicações",
      description: "Livros que indicaram para você e que você indicou.",
      path: "/indicacoes",
      noindex: true,
    }),
  component: GuardedSharesPage,
});

function GuardedSharesPage() {
  const { state, user, waited } = useRequireAuth();
  if (state !== "authenticated" || !user) {
    return (
      <div className="fade-late mx-auto grid min-h-[calc(100vh-8rem)] max-w-md place-items-center px-6 text-center">
        <div>
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-gold/30 border-t-gold" />
          <p className="mt-4 text-sm text-muted-foreground">
            {state === "loading" ? "Verificando sua sessão…" : "Redirecionando para o login…"}
          </p>
        </div>
      </div>
    );
  }
  const page = <SharesPage uid={user.uid} />;
  // After a cold start's spinner the content fades in instead of popping.
  return waited ? <div className="page-enter">{page}</div> : page;
}

function ago(ms: number) {
  const diff = Date.now() - ms;
  if (diff < 3_600_000) return "agora há pouco";
  if (diff < 86_400_000) return `há ${Math.floor(diff / 3_600_000)} h`;
  const days = Math.floor(diff / 86_400_000);
  if (days < 7) return days === 1 ? "ontem" : `há ${days} dias`;
  return new Date(ms).toLocaleDateString("pt-BR", { day: "numeric", month: "short" });
}

function SharesPage({ uid }: { uid: string }) {
  const [shares, setShares] = useState<Share[] | null>(null);
  useEffect(() => subscribeMyShares(uid, setShares), [uid]);

  return (
    <div className="mx-auto max-w-xl px-4 pb-32 lg:pb-16">
      <TopBar title="Indicações" fallback="/perfil" />
      <p className="mt-1 px-1 text-[13.5px] leading-snug text-muted-foreground">
        Livros que você indicou ou que te indicaram, cada um com uma conversa só entre quem
        participa. Para indicar, toque em Compartilhar na página de um livro.
      </p>

      {shares === null ? (
        <div className="mt-5 space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-[92px] animate-pulse rounded-[22px] bg-secondary" />
          ))}
        </div>
      ) : shares.length === 0 ? (
        <div className="mt-10 grid place-items-center text-center">
          <LumiMascot size={88} />
          <p className="mt-4 font-display text-[21px]">Nenhuma indicação ainda</p>
          <p className="mt-1 max-w-xs text-[13.5px] text-muted-foreground">
            Gostou de um livro? Indique para alguém e conversem sobre ele aqui.
          </p>
          <Link
            to="/descobrir"
            search={{}}
            className="press mt-5 h-11 rounded-full bg-foreground px-5 text-[14px] font-semibold leading-[44px] text-background"
          >
            Descobrir livros
          </Link>
        </div>
      ) : (
        <ul className="mt-5 space-y-3">
          {shares.map((s, i) => (
            <motion.li
              key={s.id}
              initial={{ opacity: 0, transform: "translateY(8px)" }}
              animate={{ opacity: 1, transform: "none" }}
              transition={{ delay: Math.min(i, 8) * 0.03 }}
            >
              <Link
                to="/indicacao/$id"
                params={{ id: s.id }}
                className="surface-card press flex items-center gap-3.5 px-3.5 py-3"
              >
                <div className="w-[46px] shrink-0">
                  <BookArt title={s.book.title} author={s.book.author} cover={s.book.cover} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold">{s.book.title}</p>
                  <p className="truncate text-[12.5px] text-muted-foreground">
                    {s.by === uid
                      ? `Você indicou · ${s.participants.length - 1} na conversa`
                      : `Indicado por ${s.byName.split(" ")[0]}`}
                  </p>
                  <p className="mt-0.5 text-[11.5px] text-faint">{ago(s.lastAt)}</p>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-faint" />
              </Link>
            </motion.li>
          ))}
        </ul>
      )}
    </div>
  );
}
