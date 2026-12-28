import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import { BookOpen, CornerDownRight, LogOut, Send, Share, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import type { User } from "firebase/auth";

import { BookArt } from "@/components/book-art";
import { LumiMascot } from "@/components/lumi-mascot";
import { TopBar } from "@/components/shell/top-bar";
import { useRequireAuth } from "@/hooks/use-require-auth";
import { describeFirestoreError } from "@/lib/async-utils";
import {
  addComment,
  COMMENT_MAX,
  deleteComment,
  deleteShare,
  joinShare,
  leaveShare,
  MAX_PARTICIPANTS,
  subscribeComments,
  subscribeShare,
  type Share as ShareDoc,
  type ShareComment,
} from "@/lib/shares";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/indicacao/$id")({
  head: () =>
    pageHead({
      name: "Indicação",
      description: "Uma indicação de livro feita para você no BookVerse.",
      path: "/indicacoes",
      noindex: true,
    }),
  component: GuardedSharePage,
});

function GuardedSharePage() {
  const { state, user, waited } = useRequireAuth();
  const { id } = Route.useParams();
  if (state !== "authenticated" || !user) {
    return (
      <div className="fade-late mx-auto grid min-h-[calc(100vh-8rem)] max-w-md place-items-center px-6 text-center">
        <div>
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-gold/30 border-t-gold" />
          <p className="mt-4 text-sm text-muted-foreground">
            {state === "loading" ? "Abrindo a indicação…" : "Entre para ver a indicação…"}
          </p>
        </div>
      </div>
    );
  }
  const page = <SharePage user={user} id={id} />;
  // After a cold start's spinner the content fades in instead of popping.
  return waited ? <div className="page-enter">{page}</div> : page;
}

function when(ms: number) {
  const diff = Date.now() - ms;
  if (diff < 60_000) return "agora";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} min`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} h`;
  return new Date(ms).toLocaleDateString("pt-BR", { day: "numeric", month: "short" });
}

function Initial({
  name,
  photo,
  size = 34,
}: {
  name: string;
  photo?: string | null;
  size?: number;
}) {
  return photo ? (
    <img
      src={photo}
      alt=""
      referrerPolicy="no-referrer"
      className="shrink-0 rounded-full object-cover"
      style={{ width: size, height: size }}
    />
  ) : (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-full bg-accent-soft font-bold text-gold"
      style={{ width: size, height: size, fontSize: size * 0.42 }}
    >
      {(name.trim()[0] || "L").toUpperCase()}
    </span>
  );
}

function SharePage({ user, id }: { user: User; id: string }) {
  const navigate = useNavigate();
  const [share, setShare] = useState<ShareDoc | null | undefined>(undefined);
  const [comments, setComments] = useState<ShareComment[]>([]);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<ShareComment | null>(null);
  const [sending, setSending] = useState(false);
  const [joining, setJoining] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => subscribeShare(id, (s) => setShare(s)), [id]);
  const member = !!share?.participants.includes(user.uid);
  // Listen to the comments only once the server has our membership: a
  // listener opened on the optimistic join would be refused for good.
  const [canRead, setCanRead] = useState(false);
  useEffect(() => {
    if (share === undefined) return;
    if (!member) setCanRead(false);
    else if (share?.confirmed !== false) setCanRead(true);
  }, [share, member]);
  useEffect(() => (canRead ? subscribeComments(id, setComments) : setComments([])), [id, canRead]);

  // Top-level comments, each followed by its replies.
  const threads = useMemo(() => {
    const top = comments.filter((c) => !c.parentId);
    const known = new Set(top.map((c) => c.id));
    return top
      .map((c) => ({
        c,
        replies: comments.filter((r) => r.parentId === c.id),
      }))
      .concat(
        // A reply whose parent was deleted stays visible on its own.
        comments
          .filter((r) => r.parentId && !known.has(r.parentId))
          .map((c) => ({ c, replies: [] as ShareComment[] })),
      );
  }, [comments]);

  async function join() {
    setJoining(true);
    try {
      await joinShare(user, id);
      toast.success("Você entrou na conversa.");
    } catch (err) {
      toast.error(
        share && share.participants.length >= MAX_PARTICIPANTS
          ? "Esta indicação já está cheia."
          : describeFirestoreError(err, "Não foi possível entrar agora."),
      );
    } finally {
      setJoining(false);
    }
  }

  async function send() {
    const t = text.trim();
    if (!t || sending) return;
    setSending(true);
    try {
      await addComment(user, id, t, replyTo ? (replyTo.parentId ?? replyTo.id) : null);
      setText("");
      setReplyTo(null);
    } catch (err) {
      toast.error(describeFirestoreError(err, "Não foi possível enviar agora."));
    } finally {
      setSending(false);
    }
  }

  async function remove(c: ShareComment) {
    try {
      await deleteComment(id, c.id);
      toast("Comentário apagado.");
    } catch (err) {
      toast.error(describeFirestoreError(err, "Não foi possível apagar agora."));
    }
  }

  async function invite() {
    const url = `${window.location.origin}/indicacao/${id}`;
    const msg = share
      ? `Te indiquei “${share.book.title}” no BookVerse. Vem conversar sobre ele:`
      : "";
    try {
      if (navigator.share) await navigator.share({ title: "BookVerse", text: msg, url });
      else {
        await navigator.clipboard.writeText(`${msg} ${url}`);
        toast.success("Link copiado.");
      }
    } catch {
      // cancelled
    }
  }

  async function leaveOrDelete() {
    if (!share) return;
    const mine = share.by === user.uid;
    if (!window.confirm(mine ? "Apagar esta indicação e a conversa?" : "Sair desta conversa?"))
      return;
    try {
      if (mine) await deleteShare(id);
      else await leaveShare(user.uid, id);
      void navigate({ to: "/indicacoes" });
    } catch (err) {
      toast.error(describeFirestoreError(err, "Não foi possível agora."));
    }
  }

  if (share === undefined) {
    return (
      <div className="mx-auto max-w-xl px-4 pt-24">
        <div className="h-40 animate-pulse rounded-[28px] bg-secondary" />
      </div>
    );
  }

  if (share === null) {
    return (
      <div className="mx-auto max-w-xl px-4 pb-16">
        <TopBar title="Indicação" fallback="/indicacoes" />
        <div className="mt-10 grid place-items-center text-center">
          <LumiMascot size={88} />
          <p className="mt-4 font-display text-[22px]">Indicação não encontrada</p>
          <p className="mt-1 max-w-xs text-[14px] text-muted-foreground">
            Ela pode ter sido apagada por quem indicou, ou o link está incompleto.
          </p>
          <Link
            to="/indicacoes"
            className="press mt-5 h-11 rounded-full bg-foreground px-5 text-[14px] font-semibold leading-[44px] text-background"
          >
            Minhas indicações
          </Link>
        </div>
      </div>
    );
  }

  const b = share.book;
  const others = share.participants.filter((u) => u !== user.uid);
  const bookLink = {
    to: "/livro/$slug" as const,
    params: { slug: b.slug },
    search: {
      title: b.title,
      author: b.author,
      ...(b.source ? { source: b.source as never } : {}),
      ...(b.id ? { id: b.id } : {}),
      ...(b.cover ? { cover: b.cover } : {}),
    },
  };

  return (
    <div className="mx-auto max-w-xl px-4 pb-40 lg:pb-16">
      <TopBar
        title="Indicação"
        fallback="/indicacoes"
        right={
          member ? (
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => void invite()}
                aria-label="Convidar mais gente"
                className="press grid h-10 w-10 place-items-center rounded-full"
              >
                <Share className="h-[19px] w-[19px]" />
              </button>
              <button
                type="button"
                onClick={() => void leaveOrDelete()}
                aria-label={share.by === user.uid ? "Apagar indicação" : "Sair da conversa"}
                className="press grid h-10 w-10 place-items-center rounded-full text-muted-foreground"
              >
                {share.by === user.uid ? (
                  <Trash2 className="h-[18px] w-[18px]" />
                ) : (
                  <LogOut className="h-[18px] w-[18px]" />
                )}
              </button>
            </div>
          ) : undefined
        }
      />

      {/* The book and who recommended it. */}
      <section className="mt-2 flex gap-4 rounded-[28px] bg-card p-4 shadow-[0_1px_0_var(--border)]">
        <Link {...bookLink} className="press w-[86px] shrink-0">
          <BookArt title={b.title} author={b.author} cover={b.cover} />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-gold">
            {share.by === user.uid ? "Você indicou" : `${share.byName.split(" ")[0]} indicou`}
          </p>
          <p className="mt-1 font-display text-[21px] leading-tight">{b.title}</p>
          <p className="truncate text-[13.5px] text-muted-foreground">{b.author}</p>
          {share.note && (
            <p className="mt-2 rounded-[14px] bg-secondary px-3 py-2 text-[13.5px] leading-snug">
              “{share.note}”
            </p>
          )}
          <Link
            {...bookLink}
            className="press mt-3 inline-flex h-9 items-center gap-1.5 rounded-full bg-foreground px-3.5 text-[13px] font-semibold text-background"
          >
            <BookOpen className="h-4 w-4" /> Ver o livro
          </Link>
        </div>
      </section>

      <div className="mt-3 flex items-center gap-2 px-1 text-[12.5px] text-muted-foreground">
        <div className="flex -space-x-2">
          {share.participants.slice(0, 5).map((u) => (
            <span key={u} className="rounded-full ring-2 ring-background">
              <Initial name={share.names[u] ?? "L"} size={24} />
            </span>
          ))}
        </div>
        {others.length === 0
          ? "Só você por enquanto. Convide alguém pelo link."
          : `${share.participants.length} na conversa`}
      </div>

      {!member ? (
        <div className="mt-6 rounded-[24px] bg-card p-5 text-center">
          <p className="font-display text-[19px]">Entre na conversa</p>
          <p className="mt-1 text-[13.5px] text-muted-foreground">
            Só quem participa vê e escreve os comentários desta indicação.
          </p>
          <button
            type="button"
            onClick={() => void join()}
            disabled={joining}
            className="btn-primary mx-auto mt-4 h-11 px-6 text-[14px] disabled:opacity-60"
          >
            {joining ? "Entrando…" : "Participar"}
          </button>
        </div>
      ) : (
        <>
          <ul className="mt-5 space-y-4" aria-label="Comentários">
            {threads.length === 0 && (
              <li className="flex items-center gap-3 rounded-[20px] bg-card p-4 text-[13.5px] text-muted-foreground">
                <LumiMascot size={40} blink={false} />
                Comece a conversa: o que te fez indicar (ou querer ler) este livro?
              </li>
            )}
            <AnimatePresence initial={false}>
              {threads.map(({ c, replies }) => (
                <motion.li
                  key={c.id}
                  layout
                  initial={{ opacity: 0, transform: "translateY(8px)" }}
                  animate={{ opacity: 1, transform: "none" }}
                  exit={{ opacity: 0, height: 0 }}
                >
                  <CommentRow
                    c={c}
                    mine={c.uid === user.uid}
                    onReply={() => {
                      setReplyTo(c);
                      inputRef.current?.focus();
                    }}
                    onDelete={() => void remove(c)}
                  />
                  {replies.length > 0 && (
                    <ul className="ml-11 mt-2 space-y-2 border-l border-border pl-3">
                      {replies.map((r) => (
                        <li key={r.id}>
                          <CommentRow
                            c={r}
                            small
                            mine={r.uid === user.uid}
                            onReply={() => {
                              setReplyTo(r);
                              inputRef.current?.focus();
                            }}
                            onDelete={() => void remove(r)}
                          />
                        </li>
                      ))}
                    </ul>
                  )}
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>

          {/* Composer, above the dock on phones. */}
          <div className="fixed inset-x-0 bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+74px)] z-[41] px-3 lg:static lg:mt-6 lg:px-0">
            <div className="mx-auto max-w-xl rounded-[24px] bg-card p-2 shadow-[0_12px_40px_-16px_rgba(0,0,0,.35),0_0_0_1px_var(--border)]">
              {replyTo && (
                <div className="flex items-center gap-2 px-2 pb-1.5 pt-0.5 text-[12px] text-muted-foreground">
                  <CornerDownRight className="h-3.5 w-3.5" />
                  <span className="min-w-0 flex-1 truncate">
                    Respondendo a <b className="text-foreground">{replyTo.name.split(" ")[0]}</b>
                  </span>
                  <button
                    type="button"
                    aria-label="Cancelar resposta"
                    onClick={() => setReplyTo(null)}
                    className="grid h-6 w-6 place-items-center rounded-full hover:bg-secondary"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
              <div className="flex items-end gap-2">
                <textarea
                  ref={inputRef}
                  value={text}
                  onChange={(e) => setText(e.target.value.slice(0, COMMENT_MAX))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void send();
                    }
                  }}
                  rows={1}
                  placeholder={replyTo ? "Sua resposta…" : "Escreva um comentário…"}
                  aria-label="Comentário"
                  className="max-h-32 min-h-[40px] flex-1 resize-none bg-transparent px-2.5 py-2 text-[16px] leading-snug outline-none placeholder:text-faint"
                />
                <button
                  type="button"
                  onClick={() => void send()}
                  disabled={!text.trim() || sending}
                  aria-label="Enviar comentário"
                  className="press grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gold text-white disabled:opacity-40"
                >
                  <Send className="h-[17px] w-[17px]" />
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function CommentRow({
  c,
  mine,
  small = false,
  onReply,
  onDelete,
}: {
  c: ShareComment;
  mine: boolean;
  small?: boolean;
  onReply: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex gap-2.5">
      <Initial name={c.name} photo={c.photo} size={small ? 26 : 34} />
      <div className="min-w-0 flex-1">
        <div className={`rounded-[18px] ${mine ? "bg-accent-soft" : "bg-card"} px-3.5 py-2.5`}>
          <p className="text-[12.5px] font-semibold">
            {mine ? "Você" : c.name}
            <span className="ml-1.5 font-normal text-faint">{when(c.createdAt)}</span>
          </p>
          <p className="mt-0.5 whitespace-pre-wrap break-words text-[14.5px] leading-snug">
            {c.text}
          </p>
        </div>
        <div className="mt-1 flex gap-3 px-2 text-[12px] font-semibold text-muted-foreground">
          <button type="button" onClick={onReply} className="hover:text-foreground">
            Responder
          </button>
          {mine && (
            <button type="button" onClick={onDelete} className="hover:text-destructive">
              Apagar
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
