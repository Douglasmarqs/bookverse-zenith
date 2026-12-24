/**
 * Estante viva: a small shelf at the top of Início that follows the time
 * of day and the current reading.
 *
 * - The light changes with the hour (morning sun through a window, warm
 *   afternoon, a lamp at night) and is tinted by the app theme.
 * - The book being read stands pulled out of the row with a ribbon that
 *   reaches further down as the reading advances. Tapping it opens the
 *   reader where the person stopped.
 * - With nothing in progress there is a gap in the row and three real
 *   suggestions leaning beside it.
 * - A book finished since the last visit slides back into place once and
 *   gets its "Lido" seal.
 *
 * Drawn in CSS (styles.css, "Estante viva"); with reduced motion every
 * state is the same, only nothing moves.
 */
import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";

import { bookPalette } from "@/lib/faux-books";
import type { LumiPick } from "@/lib/editorial";
import type { LibraryEntry } from "@/lib/library";
import {
  arrangeShelf,
  dayPhase,
  justFinished,
  ribbonReach,
  type ShelfBook,
  type ShelfSlot,
} from "@/lib/living-shelf";
import { gutenbergReaderId } from "@/lib/public-domain";

const LAST_CURRENT_KEY = "bookverse:shelf:last-current";
const RIBBON_SEEN_KEY = "bookverse:shelf:ribbon-seen";

function readStore(store: "local" | "session", key: string): string | null {
  try {
    return (store === "local" ? localStorage : sessionStorage).getItem(key);
  } catch {
    return null;
  }
}
function writeStore(store: "local" | "session", key: string, value: string) {
  try {
    (store === "local" ? localStorage : sessionStorage).setItem(key, value);
  } catch {
    /* private mode: the scene simply skips the one-time motion */
  }
}

const toShelfBook = (e: LibraryEntry): ShelfBook => ({
  id: e.id,
  title: e.title,
  author: e.author,
  readerId: e.readerId,
  done: e.status === "concluido",
});

export function LivingShelf({
  hour,
  library,
  current,
  ratio,
  picks,
}: {
  hour: number;
  /** null while the library is loading. */
  library: LibraryEntry[] | null;
  current?: LibraryEntry;
  /** Share of the current book already read (0–1). */
  ratio: number;
  picks: LumiPick[];
}) {
  const phase = dayPhase(hour);
  const pct = Math.round(Math.min(1, Math.max(0, ratio)) * 100);

  const others = useMemo(
    () =>
      (library ?? [])
        .filter((e) => e.status !== "abandonado" && e.id !== current?.id)
        .slice(0, 16)
        .map(toShelfBook),
    [library, current],
  );
  const pickBooks = useMemo(
    () =>
      picks.slice(0, 3).map((p): ShelfBook => ({
        id: `pick-${p.gutenbergId}`,
        title: p.title,
        author: p.author,
        readerId: gutenbergReaderId(p.gutenbergId),
      })),
    [picks],
  );
  const row = useMemo(
    () =>
      arrangeShelf({
        current: current ? toShelfBook(current) : null,
        others,
        picks: pickBooks,
        total: 40,
      }),
    [current, others, pickBooks],
  );

  // One-time motions, decided after mount so server and client agree.
  const [returning, setReturning] = useState<string | null>(null);
  const [ribbonIn, setRibbonIn] = useState(false);
  const checkedReturn = useRef(false);
  useEffect(() => {
    if (library === null) return;
    // Decide once per visit; later library updates only keep the memory fresh.
    if (!checkedReturn.current) {
      checkedReturn.current = true;
      setReturning(justFinished(readStore("local", LAST_CURRENT_KEY), others, current?.id));
    }
    writeStore("local", LAST_CURRENT_KEY, current?.id ?? "");
  }, [library, others, current]);
  useEffect(() => {
    if (!current) return;
    if (readStore("session", RIBBON_SEEN_KEY) === current.id) return;
    writeStore("session", RIBBON_SEEN_KEY, current.id);
    setRibbonIn(true);
  }, [current]);

  if (library === null) {
    return <div aria-hidden className={`living-shelf ls-${phase} ls-loading`} />;
  }

  return (
    <section
      aria-label={current ? `Sua estante: lendo ${current.title}` : "Sua estante"}
      className={`living-shelf ls-${phase}`}
      data-phase={phase}
    >
      <span aria-hidden className="ls-light" />
      {phase === "manha" || phase === "tarde" ? (
        <span aria-hidden className="ls-window" />
      ) : (
        <span aria-hidden className="ls-lamp">
          <span className="ls-lamp-shade" />
        </span>
      )}

      <div className="ls-caption">
        {current ? (
          <Link
            to="/reader/$bookId"
            params={{ bookId: current.readerId! }}
            className="ls-caption-link"
            aria-label={`Continuar ${current.title}, ${pct}% lido`}
          >
            <span className="ls-eyebrow">Lendo agora</span>
            <span className="ls-title">
              <span className="truncate">{current.title}</span>
              <span className="ls-pct num">{pct}%</span>
            </span>
          </Link>
        ) : (
          <Link to="/descobrir" className="ls-caption-link">
            <span className="ls-eyebrow">Sua estante</span>
            <span className="ls-title">Qual vai ser o próximo?</span>
          </Link>
        )}
      </div>

      <div className="ls-row">
        {row.map((slot) => (
          <Spine
            key={slotKey(slot)}
            slot={slot}
            ratio={ratio}
            pct={pct}
            ribbonIn={ribbonIn}
            returning={slot.kind === "book" && slot.book.id === returning}
          />
        ))}
      </div>
      <span aria-hidden className="ls-plank" />
    </section>
  );
}

function slotKey(slot: ShelfSlot): string {
  if (slot.kind === "blank") return slot.key;
  if (slot.kind === "gap") return "gap";
  return `${slot.kind}-${slot.book.id}`;
}

function Spine({
  slot,
  ratio,
  pct,
  ribbonIn,
  returning,
}: {
  slot: ShelfSlot;
  ratio: number;
  pct: number;
  ribbonIn: boolean;
  returning: boolean;
}) {
  const size = {
    width: `calc(${slot.width}px * var(--ls-k))`,
    height: `${Math.round(slot.height * 100)}%`,
  };

  if (slot.kind === "blank") {
    return <span aria-hidden className="ls-spine ls-blank" style={size} />;
  }

  if (slot.kind === "gap") {
    return (
      <Link
        to="/descobrir"
        className="ls-spine ls-gap"
        style={size}
        // Same place as the caption link: one stop for keyboards and readers.
        tabIndex={-1}
        aria-hidden
      />
    );
  }

  const pal = bookPalette(slot.book.title, slot.book.author);
  const colors = { ["--s-bg" as string]: pal.bg, ["--s-fg" as string]: pal.fg };
  const label = (
    <span className="spine ls-spine-face">
      <span className="truncate">{slot.book.title}</span>
    </span>
  );

  if (slot.kind === "current") {
    return (
      <Link
        to="/reader/$bookId"
        params={{ bookId: slot.book.readerId! }}
        className="ls-spine ls-current press"
        style={{ ...size, ...colors }}
        // The caption already announces this link; the spine is the big target.
        tabIndex={-1}
        aria-hidden
      >
        {label}
        <span
          aria-hidden
          className={`ls-ribbon${ribbonIn ? " ls-ribbon-in" : ""}`}
          style={{ ["--reach" as string]: ribbonReach(ratio), background: pal.accent }}
        />
      </Link>
    );
  }

  if (slot.kind === "pick") {
    return slot.book.readerId ? (
      <Link
        to="/reader/$bookId"
        params={{ bookId: slot.book.readerId }}
        className="ls-spine ls-pick press"
        style={{ ...size, ...colors }}
        aria-label={`Começar ${slot.book.title}${slot.book.author ? `, de ${slot.book.author}` : ""}`}
      >
        {label}
      </Link>
    ) : null;
  }

  return (
    <span
      aria-hidden
      className={`ls-spine ls-book${slot.book.done ? " ls-done" : ""}${returning ? " ls-returning" : ""}`}
      style={{ ...size, ...colors }}
    >
      {label}
      {slot.book.done && <span className="ls-seal" />}
    </span>
  );
}
