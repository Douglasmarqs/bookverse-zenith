import { Link } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight,
  Eye,
  Flag,
  Heart,
  MessageCircle,
  MoreHorizontal,
  Send,
  Trash2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { BookArt } from "@/components/book-art";
import { describeFirestoreError } from "@/lib/async-utils";
import { formatTone } from "@/lib/book-format";
import { KIND_ICON, KIND_TINT } from "./kinds";
import {
  addReply,
  deletePost,
  deleteReply,
  hidePost,
  KIND_LABEL,
  REPLY_MAX,
  reportPost,
  setLike,
  subscribeReplies,
  type CommunityPost,
  type CommunityReply,
  type Me,
  type PostKind,
} from "@/lib/community";

function when(ms: number) {
  const diff = Date.now() - ms;
  if (diff < 60_000) return "agora";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} min`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} h`;
  if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)} d`;
  return new Date(ms).toLocaleDateString("pt-BR", { day: "numeric", month: "short" });
}

/** Photo, else the reader's emoji, else their initial. */
export function ReaderAvatar({
  name,
  photo,
  emoji,
  size = 36,
}: {
  name: string;
  photo?: string | null;
  emoji?: string | null;
  size?: number;
}) {
  if (photo)
    return (
      <img
        src={photo}
        alt=""
        referrerPolicy="no-referrer"
        className="shrink-0 rounded-full object-cover"
        style={{ width: size, height: size }}
      />
    );
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-full bg-accent-soft font-bold text-gold"
      style={{ width: size, height: size, fontSize: emoji ? size * 0.5 : size * 0.42 }}
    >
      {emoji || (name.trim()[0] || "L").toUpperCase()}
    </span>
  );
}

export function KindBadge({ kind }: { kind: PostKind }) {
  const Icon = KIND_ICON[kind];
  return (
    <span
      className="inline-flex h-[22px] items-center gap-1 rounded-full px-2 text-[11px] font-bold text-[#131313] dark:text-foreground"
      style={{ background: KIND_TINT[kind] }}
    >
      <Icon className="h-3 w-3" strokeWidth={2.4} />
      {KIND_LABEL[kind]}
    </span>
  );
}

const FORMAT_WORDS: Record<string, string> = {
  ONLINE: "no app",
  EPUB: "em EPUB",
  PDF: "em PDF",
  TXT: "em TXT",
  MOBI: "em MOBI",
  FB2: "em FB2",
  CBZ: "em CBZ",
};

/** "Lendo em EPUB · 45% · Cap. 3" — how this reader met the book. */
export function ReadingTag({ post }: { post: CommunityPost }) {
  const bits: string[] = [];
  const done = post.progress !== null && post.progress >= 100;
  if (post.format && FORMAT_WORDS[post.format])
    bits.push(`${done ? "Leu" : "Lendo"} ${FORMAT_WORDS[post.format]}`);
  else if (done) bits.push("Leu o livro");
  if (post.progress !== null && !done && post.progress > 0) bits.push(`${post.progress}%`);
  if (post.chapter) bits.push(post.chapter);
  if (!bits.length) return null;
  return (
    <p className="mt-2 flex items-center gap-1.5 text-[12px] font-semibold text-muted-foreground">
      {post.format && FORMAT_WORDS[post.format] && (
        <span
          aria-hidden
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ background: formatTone(post.format) }}
        />
      )}
      <span className="truncate">{bits.join(" · ")}</span>
    </p>
  );
}

function bookSearch(b: { title: string; author: string; cover?: string | null }) {
  return {
    title: b.title,
    ...(b.author ? { author: b.author } : {}),
    ...(b.cover ? { cover: b.cover } : {}),
  };
}

export function PostCard({
  post,
  me,
  liked,
  showBook = true,
  onHidden,
}: {
  post: CommunityPost;
  me: Me;
  liked: boolean;
  showBook?: boolean;
  onHidden?: (id: string) => void;
}) {
  const mine = post.uid === me.user.uid;
  const [reveal, setReveal] = useState(!post.spoiler || mine);
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  // Optimistic like: the counter answers the tap at once.
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  const isLiked = optimistic ?? liked;
  const likes = Math.max(
    0,
    post.likes + (optimistic === null ? 0 : (optimistic ? 1 : 0) - (liked ? 1 : 0)),
  );
  useEffect(() => setOptimistic(null), [liked, post.likes]);

  async function toggleLike() {
    const next = !isLiked;
    setOptimistic(next);
    try {
      await setLike(post.id, me.user.uid, next);
    } catch (err) {
      setOptimistic(null);
      toast.error(describeFirestoreError(err, "Não foi possível curtir agora."));
    }
  }

  async function remove() {
    setMenu(false);
    if (!window.confirm("Apagar esta publicação e as respostas?")) return;
    try {
      await deletePost(post);
      toast("Publicação apagada.");
    } catch (err) {
      toast.error(describeFirestoreError(err, "Não foi possível apagar agora."));
    }
  }

  async function report() {
    setMenu(false);
    try {
      await reportPost(me.user.uid, post.id, "conteúdo impróprio");
    } catch {
      // Hiding still helps the reader even if the report didn't go.
    }
    hidePost(post.id);
    onHidden?.(post.id);
    toast("Obrigado. Escondemos esta publicação para você.");
  }

  const quote = post.kind === "trecho";

  return (
    <article className="surface-card relative rounded-[24px] p-4">
      <header className="flex items-start gap-2.5">
        <ReaderAvatar name={post.name} photo={post.photo} emoji={post.emoji} />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-[14px] font-semibold leading-tight">
            <span className="truncate">{mine ? "Você" : post.name}</span>
            <span className="shrink-0 font-normal text-faint">· {when(post.createdAt)}</span>
          </p>
          <div className="mt-1">
            <KindBadge kind={post.kind} />
          </div>
        </div>
        <button
          type="button"
          aria-label="Mais opções"
          aria-expanded={menu}
          onClick={() => setMenu((m) => !m)}
          className="press -mr-1.5 -mt-1 grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-secondary"
        >
          <MoreHorizontal className="h-[18px] w-[18px]" />
        </button>
        <AnimatePresence>
          {menu && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setMenu(false)} aria-hidden />
              <motion.div
                role="menu"
                initial={{ opacity: 0, scale: 0.95, y: -4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.14 }}
                className="absolute right-3 top-12 z-20 min-w-[180px] origin-top-right overflow-hidden rounded-[16px] bg-card p-1 shadow-[0_16px_40px_-12px_rgba(0,0,0,.35),0_0_0_1px_var(--border)]"
              >
                {mine ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void remove()}
                    className="flex w-full items-center gap-2.5 rounded-[12px] px-3 py-2.5 text-left text-[14px] font-semibold text-destructive hover:bg-secondary"
                  >
                    <Trash2 className="h-4 w-4" /> Apagar
                  </button>
                ) : (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void report()}
                    className="flex w-full items-center gap-2.5 rounded-[12px] px-3 py-2.5 text-left text-[14px] font-semibold hover:bg-secondary"
                  >
                    <Flag className="h-4 w-4" /> Denunciar e esconder
                  </button>
                )}
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </header>

      {showBook && (
        <Link
          to="/comunidade/$key"
          params={{ key: post.workKey }}
          search={bookSearch(post.book)}
          className="press mt-3 flex items-center gap-2.5 rounded-[16px] bg-secondary p-2 pr-3"
        >
          <span className="w-[30px] shrink-0">
            <BookArt
              title={post.book.title}
              author={post.book.author}
              cover={post.book.cover}
              showText={false}
            />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13.5px] font-semibold leading-tight">
              {post.book.title}
            </span>
            <span className="block truncate text-[12px] text-muted-foreground">
              {post.book.author || "Autor desconhecido"}
            </span>
          </span>
          <ArrowRight className="h-4 w-4 shrink-0 text-faint" />
        </Link>
      )}

      <ReadingTag post={post} />

      <div className="relative mt-2">
        <p
          className={`whitespace-pre-wrap break-words ${
            quote
              ? "border-l-[3px] border-gold pl-3 font-display text-[17px] italic leading-snug"
              : "text-[15px] leading-relaxed"
          } ${reveal ? "" : "select-none blur-[6px]"}`}
          aria-hidden={!reveal}
        >
          {quote ? `“${post.text}”` : post.text}
        </p>
        {!reveal && (
          <button
            type="button"
            onClick={() => setReveal(true)}
            className="press absolute inset-0 m-auto flex h-10 w-fit items-center gap-2 rounded-full bg-foreground px-4 text-[13px] font-semibold text-background"
          >
            <Eye className="h-4 w-4" /> Tem spoiler · mostrar
          </button>
        )}
      </div>

      {post.pair && (
        <Link
          to="/livro/$slug"
          params={{ slug: post.pair.slug }}
          search={bookSearch(post.pair)}
          className="press mt-3 flex items-center gap-3 rounded-[18px] p-2.5 pr-3 text-[#131313] dark:text-foreground"
          style={{ background: "var(--mint)" }}
        >
          <span className="w-[34px] shrink-0">
            <BookArt title={post.pair.title} author={post.pair.author} showText={false} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[11px] font-bold uppercase tracking-[0.08em] opacity-70">
              Se gostou, leia também
            </span>
            <span className="block truncate text-[14px] font-semibold leading-tight">
              {post.pair.title}
            </span>
            {post.pair.author && (
              <span className="block truncate text-[12px] opacity-75">{post.pair.author}</span>
            )}
          </span>
          <ArrowRight className="h-4 w-4 shrink-0 opacity-60" />
        </Link>
      )}

      <footer className="mt-3 flex items-center gap-1 border-t border-border pt-2">
        <button
          type="button"
          onClick={() => void toggleLike()}
          aria-pressed={isLiked}
          aria-label={isLiked ? "Descurtir" : "Curtir"}
          className="press inline-flex h-9 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-semibold text-muted-foreground hover:bg-secondary"
        >
          <motion.span
            key={isLiked ? "on" : "off"}
            initial={{ scale: 0.6 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 600, damping: 18 }}
          >
            <Heart className={`h-[18px] w-[18px] ${isLiked ? "fill-gold text-gold" : ""}`} />
          </motion.span>
          {likes > 0 && <span className={isLiked ? "text-gold" : ""}>{likes}</span>}
        </button>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="press inline-flex h-9 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-semibold text-muted-foreground hover:bg-secondary"
        >
          <MessageCircle className="h-[18px] w-[18px]" />
          {post.replies > 0
            ? `${post.replies} ${post.replies === 1 ? "resposta" : "respostas"}`
            : "Responder"}
        </button>
      </footer>

      {open && <Replies post={post} me={me} />}
    </article>
  );
}

function Replies({ post, me }: { post: CommunityPost; me: Me }) {
  const [replies, setReplies] = useState<CommunityReply[] | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => subscribeReplies(post.id, setReplies), [post.id]);
  useEffect(() => {
    // Opened to answer: the keyboard comes up when there's nothing to read yet.
    if (replies && replies.length === 0) inputRef.current?.focus({ preventScroll: true });
  }, [replies]);

  async function send() {
    const t = text.trim();
    if (!t || sending) return;
    setSending(true);
    try {
      await addReply(me, post.id, t);
      setText("");
    } catch (err) {
      toast.error(describeFirestoreError(err, "Não foi possível responder agora."));
    } finally {
      setSending(false);
    }
  }

  async function remove(r: CommunityReply) {
    try {
      await deleteReply(post.id, r);
    } catch (err) {
      toast.error(describeFirestoreError(err, "Não foi possível apagar agora."));
    }
  }

  return (
    <div className="mt-2">
      {replies === null ? (
        <div className="h-10 animate-pulse rounded-[16px] bg-secondary" />
      ) : (
        <ul className="space-y-2" aria-label="Respostas">
          {replies.map((r) => {
            const mine = r.uid === me.user.uid;
            return (
              <li key={r.id} className="flex gap-2">
                <ReaderAvatar name={r.name} photo={r.photo} emoji={r.emoji} size={26} />
                <div className="min-w-0 flex-1">
                  <div
                    className={`rounded-[16px] px-3 py-2 ${mine ? "bg-accent-soft" : "bg-secondary"}`}
                  >
                    <p className="text-[12px] font-semibold">
                      {mine ? "Você" : r.name}
                      <span className="ml-1.5 font-normal text-faint">{when(r.createdAt)}</span>
                    </p>
                    <p className="mt-0.5 whitespace-pre-wrap break-words text-[14px] leading-snug">
                      {r.text}
                    </p>
                  </div>
                  {(mine || post.uid === me.user.uid) && (
                    <button
                      type="button"
                      onClick={() => void remove(r)}
                      className="mt-0.5 px-2 text-[11.5px] font-semibold text-muted-foreground hover:text-destructive"
                    >
                      Apagar
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-2 flex items-end gap-2 rounded-[18px] bg-secondary p-1.5">
        <textarea
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, REPLY_MAX))}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
          rows={1}
          placeholder="Escreva uma resposta…"
          aria-label="Resposta"
          className="max-h-28 min-h-[36px] flex-1 resize-none bg-transparent px-2 py-1.5 text-[16px] leading-snug outline-none placeholder:text-faint"
        />
        <button
          type="button"
          onClick={() => void send()}
          disabled={!text.trim() || sending}
          aria-label="Enviar resposta"
          className="press grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gold text-white disabled:opacity-40"
        >
          <Send className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
