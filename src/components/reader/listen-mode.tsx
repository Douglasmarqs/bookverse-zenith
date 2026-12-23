/**
 * Ouvir — any book becomes audio, and you can read along while it plays.
 *
 * Two views share one engine:
 *  - "Capa": the cover with the chapter's text running underneath.
 *  - "Ler junto": the whole chapter on screen, the passage being read
 *    highlighted and filling word by word, the page following the voice.
 *    Tap any sentence to listen from there.
 *
 * Two voices:
 *  - "Vozes naturais": neural voices from /api/tts, played as MP3. The
 *    chapter is cut into long passages (~1½ min of audio each) so a
 *    listener needs well under one request a minute; playback starts with
 *    a short lead-in so the first words come fast. When the provider is
 *    busy the device voice covers that passage only, then the natural
 *    voice returns.
 *  - "Vozes do aparelho": the device's own voice (Web Speech API, offline).
 */
import { AnimatePresence, motion } from "motion/react";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  BookOpenText,
  Check,
  ChevronDown,
  Disc3,
  Gauge,
  LocateFixed,
  MicVocal,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  Sparkles,
  Smartphone,
  Timer,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { BookArt } from "@/components/book-art";
import { bookPalette } from "@/lib/faux-books";
import { backdropClose } from "@/lib/backdrop";
import { useSheetDrag } from "@/hooks/use-sheet-drag";

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  author?: string;
  cover?: string | null;
  chapterLabel: string;
  paragraphs: string[];
  /** Paragraph to start from (where the reader is). */
  startParagraph: number;
  /** Called when the chapter ends and listening should continue. */
  onChapterEnd: () => void;
  /** Paragraph the voice reached, so the reader can open there on close. */
  onPosition?: (paragraph: number) => void;
  /** The reader's own file (imported EPUB/PDF): natural voices only with
   * permission for this book, and its text is never cached anywhere. */
  privateText?: boolean;
  /** Identifies the book for that permission. */
  bookKey?: string;
}

const RATES = [0.8, 1, 1.25, 1.5, 2];
const TIMERS = ["off", "chapter", 15, 30] as const;
type SleepTimer = (typeof TIMERS)[number];
type View = "capa" | "texto";
const VOICE_KEY = "bookverse:listen-voice";
const VIEW_KEY = "bookverse:listen-view";
/** Imported books whose owner allowed natural voices (on this device). */
const CONSENT_KEY = "bookverse:tts-consent";

function consentList(): string[] {
  const v = load<unknown>(CONSENT_KEY);
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}
function setConsent(book: string, allowed: boolean) {
  const rest = consentList().filter((b) => b !== book);
  save(CONSENT_KEY, allowed ? [...rest, book].slice(-200) : rest);
}
/** Longest single sentence piece; longer ones are split at commas. */
const MAX_PIECE = 600;
/** Natural-voice passage: about 1½ minutes of audio per request. */
const CLIP = 1300;
/** First passage after (re)starting: short, so the voice starts quickly. */
const LEAD = 300;
/** Speaking speed used for times and seeking: characters per second at 1×. */
const CPS = 14;
/** How long to let the natural voice rest after the provider said "busy". */
const BUSY_REST = 45_000;

interface Sentence {
  text: string;
  para: number;
  /** Characters before this sentence in the chapter (for time and seeking). */
  start: number;
}

interface NaturalVoiceInfo {
  id: string;
  label: string;
  hint: string;
}

type VoiceChoice = { kind: "natural"; id: string } | { kind: "device"; uri: string };

function splitLong(text: string): string[] {
  if (text.length <= MAX_PIECE) return [text];
  const out: string[] = [];
  let rest = text;
  while (rest.length > MAX_PIECE) {
    const window = rest.slice(0, MAX_PIECE);
    const cut = Math.max(
      window.lastIndexOf("; "),
      window.lastIndexOf(", "),
      window.lastIndexOf(": "),
      window.lastIndexOf(" — "),
    );
    const at = cut > MAX_PIECE * 0.4 ? cut + 1 : window.lastIndexOf(" ") || MAX_PIECE;
    out.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) out.push(rest);
  return out;
}

function splitSentences(paragraphs: string[]): Sentence[] {
  const out: Sentence[] = [];
  let at = 0;
  paragraphs.forEach((p, para) => {
    const parts = p.match(/[^.!?…]+[.!?…]+["”»)\]]*\s*|[^.!?…]+$/g) ?? [p];
    for (const part of parts) {
      const t = part.replace(/\s+/g, " ").trim();
      if (!t) continue;
      for (const piece of splitLong(t)) {
        out.push({ text: piece, para, start: at });
        at += piece.length + 1;
      }
    }
  });
  return out;
}

/** For each sentence, the last sentence of its natural-voice passage.
 * Passages are cut the same way for everyone, so the CDN cache is shared. */
function passageEnds(s: Sentence[]): number[] {
  const end = new Array<number>(s.length);
  let i = 0;
  while (i < s.length) {
    let j = i;
    let len = s[i]!.text.length;
    while (j + 1 < s.length && len + 1 + s[j + 1]!.text.length <= CLIP) {
      j++;
      len += 1 + s[j]!.text.length;
    }
    for (let k = i; k <= j; k++) end[k] = j;
    i = j + 1;
  }
  return end;
}

/** Best-sounding device voices first: Portuguese, then "premium",
 * "enhanced", "natural"/"neural" (Edge, Android) and Google voices. */
function rankDeviceVoices(all: SpeechSynthesisVoice[]): SpeechSynthesisVoice[] {
  const score = (v: SpeechSynthesisVoice) => {
    const lang = v.lang.toLowerCase().replace("_", "-");
    const name = v.name.toLowerCase();
    let s = 0;
    if (lang === "pt-br") s += 30;
    else if (lang.startsWith("pt")) s += 20;
    if (/premium|aprimorad|enhanced|melhorad/.test(name)) s += 12;
    if (/natural|neural|online/.test(name)) s += 12;
    if (/google/.test(name)) s += 6;
    if (!v.localService) s += 2;
    if (
      /eloquence|novelty|bad news|bells|bubbles|boing|jester|organ|trinoids|whisper|zarvox|superstar|cellos|wobble/.test(
        name,
      )
    )
      s -= 40;
    return s;
  };
  const pt = all.filter((v) => v.lang.toLowerCase().startsWith("pt"));
  const pool = pt.length ? pt : all;
  const seen = new Set<string>();
  return [...pool]
    .sort((a, b) => score(b) - score(a))
    .filter((v) => (seen.has(v.name) ? false : (seen.add(v.name), true)));
}

function prettyDeviceName(v: SpeechSynthesisVoice): { label: string; hint: string } {
  const raw = v.name.replace(/^(Microsoft|Google|Apple)\s*/i, "");
  const label =
    raw
      .split(/\s[-–(]/)[0]!
      .replace(/\s+Online.*$/i, "")
      .trim() || raw;
  const quality = /premium|neural|natural|online/i.test(v.name)
    ? "alta qualidade"
    : /enhanced|aprimorad|melhorad/i.test(v.name)
      ? "aprimorada"
      : /google/i.test(v.name)
        ? "Google"
        : "padrão";
  const region = v.lang.toLowerCase().includes("br")
    ? "Brasil"
    : v.lang.toLowerCase().startsWith("pt")
      ? "Portugal"
      : v.lang;
  return { label, hint: `${region} · ${quality}` };
}

function load<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage unavailable
  }
}

const clock = (s: number) => {
  const v = Math.max(0, Math.round(s));
  const h = Math.floor(v / 3600);
  const m = Math.floor((v % 3600) / 60);
  const ss = String(v % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${String(m).padStart(2, "0")}:${ss}`;
};

/** Start of the word that contains `ch`. */
const wordStart = (text: string, ch: number) =>
  ch <= 0 ? 0 : Math.min(text.length, text.lastIndexOf(" ", ch - 1) + 1);

const isApple =
  typeof navigator !== "undefined" &&
  (/iP(hone|ad|od)/.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && "ontouchend" in document));

interface Pos {
  s: number;
  ch: number;
}

export function ListenMode({
  open,
  onClose,
  title,
  author,
  cover,
  chapterLabel,
  paragraphs,
  startParagraph,
  onChapterEnd,
  onPosition,
  privateText = false,
  bookKey = "",
}: Props) {
  const pal = bookPalette(title, author);
  const speechOk = typeof window !== "undefined" && "speechSynthesis" in window;
  const [pos, setPosState] = useState<Pos>({ s: 0, ch: 0 });
  const posRef = useRef<Pos>({ s: 0, ch: 0 });
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rate, setRate] = useState(1);
  const [view, setView] = useState<View>(() =>
    load<View>(VIEW_KEY) === "texto" ? "texto" : "capa",
  );
  const [deviceVoices, setDeviceVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [naturalVoices, setNaturalVoices] = useState<NaturalVoiceInfo[] | null>(null);
  const [choice, setChoice] = useState<VoiceChoice | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [sleep, setSleep] = useState<SleepTimer>("off");
  /** Natural voices may read this book (always, unless it's the reader's own file). */
  const [allowed, setAllowed] = useState(true);
  const allowedRef = useRef(true);
  const [consentOpen, setConsentOpen] = useState(false);
  const pickerSheet = useSheetDrag(() => setPickerOpen(false));
  const consentSheet = useSheetDrag(() => setConsentOpen(false));
  const pendingFrom = useRef(0);
  useEffect(() => {
    const ok = !privateText || consentList().includes(bookKey);
    allowedRef.current = ok;
    setAllowed(ok);
  }, [privateText, bookKey]);
  const [drag, setDrag] = useState<number | null>(null);
  const sleepAt = useRef<number | null>(null);
  const playingRef = useRef(false);
  /** Bumped on every (re)start so stale async work can bail out. */
  const tokenRef = useRef(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  /** The passage loaded in the audio element (to resume after a pause). */
  const audioSeg = useRef<{ from: number; to: number } | null>(null);
  const clips = useRef(new Map<string, Promise<string>>());
  const continueNext = useRef(false);
  const rafRef = useRef(0);
  /** Natural voice resting (provider busy) until this time. */
  const restUntil = useRef(0);
  const startSentence = useRef(0);

  const setPos = useCallback((s: number, ch: number) => {
    const p = posRef.current;
    if (p.s === s && p.ch === ch) return;
    posRef.current = { s, ch };
    setPosState({ s, ch });
  }, []);

  // Voices: natural ones from the server, the device's own as fallback.
  useEffect(() => {
    if (!open || naturalVoices) return;
    fetch("/api/tts?voices=1")
      .then((r) => (r.ok ? r.json() : { voices: [] }))
      .then((d: { voices?: NaturalVoiceInfo[] }) => setNaturalVoices(d.voices ?? []))
      .catch(() => setNaturalVoices([]));
  }, [open, naturalVoices]);

  useEffect(() => {
    if (!speechOk) return;
    const loadVoices = () => setDeviceVoices(rankDeviceVoices(window.speechSynthesis.getVoices()));
    loadVoices();
    window.speechSynthesis.addEventListener?.("voiceschanged", loadVoices);
    return () => window.speechSynthesis.removeEventListener?.("voiceschanged", loadVoices);
  }, [speechOk]);

  // Saved choice, or the best available voice. For the reader's own file
  // without permission, the device's voice comes first: nothing leaves the
  // phone unless they say so.
  useEffect(() => {
    if (choice || naturalVoices === null) return;
    const saved = load<VoiceChoice>(VOICE_KEY);
    if (!allowedRef.current) {
      if (saved?.kind === "device" && deviceVoices.some((v) => v.voiceURI === saved.uri))
        return setChoice(saved);
      if (deviceVoices[0]) return setChoice({ kind: "device", uri: deviceVoices[0].voiceURI });
    }
    if (saved?.kind === "natural" && naturalVoices.some((v) => v.id === saved.id))
      return setChoice(saved);
    if (saved?.kind === "device" && deviceVoices.some((v) => v.voiceURI === saved.uri))
      return setChoice(saved);
    if (naturalVoices[0]) return setChoice({ kind: "natural", id: naturalVoices[0].id });
    if (deviceVoices[0]) setChoice({ kind: "device", uri: deviceVoices[0].voiceURI });
  }, [choice, naturalVoices, deviceVoices]);

  const deviceVoice =
    choice?.kind === "device"
      ? deviceVoices.find((v) => v.voiceURI === choice.uri)
      : deviceVoices[0];
  const natural = choice?.kind === "natural" ? choice.id : null;
  const supported = !!natural || speechOk;
  const sentences = useMemo(() => splitSentences(paragraphs), [paragraphs]);
  const ends = useMemo(() => passageEnds(sentences), [sentences]);
  const totalChars = useMemo(() => {
    const last = sentences[sentences.length - 1];
    return last ? last.start + last.text.length : 0;
  }, [sentences]);
  /** Sentence indexes of each paragraph, for rendering. */
  const byPara = useMemo(() => {
    const m: number[][] = paragraphs.map(() => []);
    sentences.forEach((s, i) => m[s.para]?.push(i));
    return m;
  }, [paragraphs, sentences]);

  // Start where the reader is (or at the top of the next chapter).
  useEffect(() => {
    if (!open) return;
    const first = continueNext.current ? 0 : sentences.findIndex((s) => s.para >= startParagraph);
    const i = Math.max(0, first);
    startSentence.current = i;
    posRef.current = { s: i, ch: 0 };
    setPosState({ s: i, ch: 0 });
    audioSeg.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sentences]);

  const audio = () => {
    if (!audioRef.current) {
      const a = new Audio();
      a.preload = "auto";
      a.setAttribute("playsinline", "");
      audioRef.current = a;
    }
    return audioRef.current;
  };

  const passageText = useCallback(
    (from: number, to: number) =>
      sentences
        .slice(from, to + 1)
        .map((s) => s.text)
        .join(" "),
    [sentences],
  );

  /** The passage starting at sentence `s` (a short one when `lead`). */
  const passage = useCallback(
    (s: number, lead: boolean) => {
      const end = ends[s] ?? s;
      if (!lead) return { from: s, to: end };
      let to = s;
      let len = sentences[s]!.text.length;
      while (to + 1 <= end && len + 1 + sentences[to + 1]!.text.length <= LEAD) {
        to++;
        len += 1 + sentences[to]!.text.length;
      }
      return { from: s, to };
    },
    [ends, sentences],
  );

  const clipUrl = useCallback(
    (from: number, to: number, voice: string): Promise<string> => {
      const text = passageText(from, to);
      const key = `${voice}|${text}`;
      let p = clips.current.get(key);
      if (!p) {
        // Catalog (public domain): a GET the CDN can share between readers.
        // The reader's own file: the text goes in the body (never in a URL
        // or a log) and the answer is not cached anywhere.
        const req = privateText
          ? fetch("/api/tts", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ v: voice, t: text }),
              cache: "no-store",
            })
          : fetch(`/api/tts?v=${encodeURIComponent(voice)}&t=${encodeURIComponent(text)}`);
        p = req.then(async (r) => {
          if (!r.ok) throw new Error(String(r.status));
          return URL.createObjectURL(await r.blob());
        });
        p.catch(() => clips.current.delete(key));
        clips.current.set(key, p);
        if (clips.current.size > 12) {
          const oldest = clips.current.keys().next().value!;
          void clips.current
            .get(oldest)
            ?.then((u) => URL.revokeObjectURL(u))
            .catch(() => {});
          clips.current.delete(oldest);
        }
      }
      return p;
    },
    [passageText, privateText],
  );

  const halt = useCallback(() => {
    tokenRef.current++;
    cancelAnimationFrame(rafRef.current);
    audioRef.current?.pause();
    audioSeg.current = null;
    if (speechOk) window.speechSynthesis.cancel();
  }, [speechOk]);

  const stop = useCallback(() => {
    halt();
    playingRef.current = false;
    setPlaying(false);
    setLoading(false);
  }, [halt]);

  const finishChapter = useCallback(() => {
    stop();
    if (sleep === "chapter") return;
    continueNext.current = true;
    onChapterEnd();
  }, [sleep, stop, onChapterEnd]);

  /** Follows the MP3's playhead through the passage, word by word. Speech
   * pauses are given extra weight so the estimate stays on the word. */
  const track = useCallback(
    (from: number, to: number, token: number) => {
      const w: number[] = [];
      let total = 0;
      for (let i = from; i <= to; i++) {
        const t = sentences[i]!.text;
        const weight = t.length + 14 + (t.match(/[,;:—]/g)?.length ?? 0) * 4;
        w.push(weight);
        total += weight;
      }
      const loop = () => {
        if (tokenRef.current !== token) return;
        const a = audioRef.current;
        if (a && a.duration && Number.isFinite(a.duration)) {
          let at = (a.currentTime / a.duration) * total;
          let i = 0;
          while (i < w.length - 1 && at > w[i]!) at -= w[i++]!;
          const s = from + i;
          const text = sentences[s]!.text;
          const ch = Math.min(text.length, Math.round((at / w[i]!) * (text.length + 6)));
          setPos(s, wordStart(text, ch));
        }
        rafRef.current = requestAnimationFrame(loop);
      };
      cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(loop);
    },
    [sentences, setPos],
  );

  const runFrom = useCallback(
    (s: number, lead: boolean) => {
      halt();
      const token = tokenRef.current;
      if (s >= sentences.length) return finishChapter();
      if (sleepAt.current && Date.now() > sleepAt.current) return stop();
      setPos(s, 0);
      const valid = () => playingRef.current && tokenRef.current === token;

      // The reader's own file: ask before any of it goes to the voice provider.
      if (natural && !allowedRef.current) {
        playingRef.current = false;
        setPlaying(false);
        setLoading(false);
        pendingFrom.current = s;
        setConsentOpen(true);
        return;
      }

      // Natural voice (unless it's resting after "busy").
      if (natural && Date.now() >= restUntil.current) {
        const seg = passage(s, lead);
        const after = seg.to + 1 < sentences.length ? passage(seg.to + 1, false) : null;
        setLoading(true);
        const current = clipUrl(seg.from, seg.to, natural);
        // A short lead-in: fetch what follows right away so there's no gap.
        if (lead && after) void clipUrl(after.from, after.to, natural).catch(() => {});
        current
          .then(async (url) => {
            if (tokenRef.current !== token) return;
            const a = audio();
            a.src = url;
            a.playbackRate = rate;
            a.onended = () => valid() && runFrom(seg.to + 1, false);
            audioSeg.current = seg;
            setBusy(false);
            track(seg.from, seg.to, token);
            await a.play();
            setLoading(false);
            if (!lead && after) void clipUrl(after.from, after.to, natural).catch(() => {});
          })
          .catch((err: unknown) => {
            if (tokenRef.current !== token) return;
            setLoading(false);
            const status = err instanceof Error ? err.message : "";
            if (status === "503") {
              // Natural voices switched off on the server: use the device's.
              setNaturalVoices([]);
              const fallback = deviceVoices[0];
              setChoice(fallback ? { kind: "device", uri: fallback.voiceURI } : null);
              if (fallback)
                toast.message("Vozes naturais indisponíveis — usando a voz do aparelho.");
              else stop();
              return;
            }
            // Busy or a hiccup: rest the natural voice for a moment and let
            // the device voice carry on from the same sentence.
            restUntil.current = Date.now() + (status === "429" ? BUSY_REST : 15_000);
            if (!playingRef.current) return;
            if (speechOk) {
              setBusy(true);
              runFrom(s, true);
            } else {
              setLoading(true);
              setTimeout(() => valid() && runFrom(s, true), 5_000);
            }
          });
        return;
      }

      if (!speechOk) return stop();
      const text = sentences[s]!.text;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = deviceVoice?.lang ?? "pt-BR";
      if (deviceVoice) u.voice = deviceVoice;
      u.rate = rate;
      u.onboundary = (e) => {
        if (tokenRef.current === token && (!e.name || e.name === "word"))
          setPos(s, wordStart(text, e.charIndex));
      };
      u.onend = () => valid() && runFrom(s + 1, true);
      u.onerror = () => {
        if (!valid()) return;
        // Standing in for a resting natural voice: wait for it instead.
        if (natural) {
          setLoading(true);
          setTimeout(
            () => valid() && runFrom(s, true),
            Math.max(1_000, restUntil.current - Date.now()),
          );
        } else stop();
      };
      window.speechSynthesis.speak(u);
      setLoading(false);
    },

    [
      sentences,
      natural,
      deviceVoice,
      deviceVoices,
      rate,
      speechOk,
      passage,
      clipUrl,
      track,
      halt,
      stop,
      finishChapter,
      setPos,
    ],
  );

  const play = useCallback(() => {
    playingRef.current = true;
    setPlaying(true);
    // A paused natural passage resumes mid-sentence instead of restarting.
    const a = audioRef.current;
    const seg = audioSeg.current;
    const p = posRef.current;
    if (seg && a && a.src && a.paused && !a.ended && p.s >= seg.from && p.s <= seg.to) {
      const token = tokenRef.current;
      void a.play().catch(() => runFrom(p.s, true));
      track(seg.from, seg.to, token);
      return;
    }
    runFrom(p.s, true);
  }, [runFrom, track]);

  const pause = useCallback(() => {
    playingRef.current = false;
    setPlaying(false);
    setLoading(false);
    if (audioSeg.current && audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
      cancelAnimationFrame(rafRef.current);
    } else halt();
  }, [halt]);

  /** Move to a sentence; keeps playing if it was. */
  const goTo = useCallback(
    (s: number, startPlaying = false) => {
      const i = Math.max(0, Math.min(sentences.length - 1, s));
      if (startPlaying && !playingRef.current) {
        playingRef.current = true;
        setPlaying(true);
      }
      if (playingRef.current) runFrom(i, true);
      else {
        halt();
        setPos(i, 0);
      }
    },
    [sentences.length, runFrom, halt, setPos],
  );

  const pickSentence = useCallback((s: number) => goTo(s, true), [goTo]);

  const sentenceAtChar = useCallback(
    (c: number) => {
      let lo = 0;
      let hi = sentences.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (sentences[mid]!.start <= c) lo = mid;
        else hi = mid - 1;
      }
      return lo;
    },
    [sentences],
  );

  const jump = useCallback(
    (deltaSeconds: number) => {
      const p = posRef.current;
      const here = (sentences[p.s]?.start ?? 0) + p.ch;
      const target = here + deltaSeconds * CPS * rate;
      let s = sentenceAtChar(Math.max(0, target));
      // Past the middle of a sentence: start at the next one.
      const hit = sentences[s];
      if (deltaSeconds > 0 && hit && target - hit.start > hit.text.length / 2)
        s = Math.min(sentences.length - 1, s + 1);
      // Going back from the very start of a sentence lands on the previous one.
      if (deltaSeconds < 0 && s === p.s && p.ch < 8) s = Math.max(0, s - 1);
      goTo(s);
    },
    [sentences, rate, sentenceAtChar, goTo],
  );

  // Next chapter arrived while listening: keep going.
  useEffect(() => {
    if (!open || !continueNext.current) return;
    continueNext.current = false;
    const t = setTimeout(() => play(), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sentences, open]);

  // Speed applies at once; a new voice from the current sentence.
  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = rate;
    if (playingRef.current && !audioSeg.current) runFrom(posRef.current.s, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rate]);
  useEffect(() => {
    restUntil.current = 0;
    setBusy(false);
    if (playingRef.current) runFrom(posRef.current.s, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choice]);

  useEffect(() => {
    sleepAt.current = typeof sleep === "number" ? Date.now() + sleep * 60_000 : null;
  }, [sleep]);

  useEffect(() => {
    if (!open) stop();
  }, [open, stop]);
  useEffect(
    () => () => {
      stop();
      for (const p of clips.current.values())
        void p.then((u) => URL.revokeObjectURL(u)).catch(() => {});
    },
    [stop],
  );

  const close = useCallback(() => {
    const s = sentences[posRef.current.s];
    if (s && posRef.current.s !== startSentence.current) onPosition?.(s.para);
    onClose();
  }, [sentences, onPosition, onClose]);

  // Lock screen / headphones controls.
  useEffect(() => {
    if (!open || typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    try {
      ms.metadata = new MediaMetadata({
        title: chapterLabel,
        artist: author ?? "",
        album: title,
        artwork: cover ? [{ src: cover, sizes: "512x512" }] : [],
      });
      ms.setActionHandler("play", () => play());
      ms.setActionHandler("pause", () => pause());
      ms.setActionHandler("seekbackward", () => jump(-15));
      ms.setActionHandler("seekforward", () => jump(15));
      ms.setActionHandler("previoustrack", () => jump(-15));
      ms.setActionHandler("nexttrack", () => jump(15));
    } catch {
      // older browsers
    }
    return () => {
      for (const a of [
        "play",
        "pause",
        "seekbackward",
        "seekforward",
        "previoustrack",
        "nexttrack",
      ])
        try {
          ms.setActionHandler(a as MediaSessionAction, null);
        } catch {
          // ignore
        }
    };
  }, [open, title, author, cover, chapterLabel, play, pause, jump]);
  useEffect(() => {
    if (typeof navigator !== "undefined" && "mediaSession" in navigator)
      navigator.mediaSession.playbackState = playing ? "playing" : "paused";
  }, [playing]);

  const choose = (c: VoiceChoice) => {
    save(VOICE_KEY, c);
    setChoice(c);
    setPickerOpen(false);
  };
  const allowNatural = () => {
    setConsent(bookKey, true);
    allowedRef.current = true;
    setAllowed(true);
    setConsentOpen(false);
    playingRef.current = true;
    setPlaying(true);
    runFrom(pendingFrom.current, true);
  };
  const pickDeviceVoice = () => {
    setConsentOpen(false);
    const v = deviceVoices[0];
    if (!v) return;
    // Only for this book: the saved preference stays as it was.
    playingRef.current = true;
    setPlaying(true);
    setChoice({ kind: "device", uri: v.voiceURI });
  };
  const revoke = () => {
    setConsent(bookKey, false);
    allowedRef.current = false;
    setAllowed(false);
    if (natural) {
      stop();
      const v = deviceVoices[0];
      if (v) setChoice({ kind: "device", uri: v.voiceURI });
    }
    toast.message("Pronto: nenhum trecho deste livro será enviado.");
  };
  const switchView = () => {
    const v: View = view === "capa" ? "texto" : "capa";
    save(VIEW_KEY, v);
    setView(v);
  };

  const hereChars = (sentences[pos.s]?.start ?? 0) + pos.ch;
  const shownChars = drag ?? hereChars;
  const elapsed = shownChars / CPS / rate;
  const total = totalChars / CPS / rate;
  const voiceName = natural
    ? (naturalVoices?.find((v) => v.id === natural)?.label ?? "Natural")
    : deviceVoice
      ? prettyDeviceName(deviceVoice).label
      : "Voz";
  const reading = view === "texto";

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          data-reader-action="true"
          role="dialog"
          aria-label="Ouvir o livro"
          initial={{ y: "100%" }}
          animate={{ y: 0 }}
          exit={{ y: "100%" }}
          transition={{ type: "spring", stiffness: 300, damping: 36 }}
          className="fixed inset-0 z-[80] overflow-hidden"
          style={{
            background: `linear-gradient(180deg, ${pal.bg}, color-mix(in oklab, ${pal.bg} 62%, #000))`,
            color: pal.fg,
            fontFamily: "var(--font-sans)",
          }}
        >
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-[-40px] top-[60px] h-[360px]"
            style={{
              background: `radial-gradient(closest-side, color-mix(in oklab, ${pal.accent} 25%, transparent), transparent)`,
            }}
          />
          <div className="relative mx-auto flex h-full max-w-xl flex-col px-5 pb-[max(1.1rem,env(safe-area-inset-bottom))] pt-[calc(env(safe-area-inset-top)+0.6rem)]">
            {/* Header */}
            <div className="flex shrink-0 items-center justify-between">
              <button
                type="button"
                onClick={close}
                aria-label="Fechar"
                className="press grid h-[42px] w-[42px] place-items-center rounded-full"
              >
                <ChevronDown className="h-[26px] w-[26px]" />
              </button>
              <div className="min-w-0 px-2 text-center">
                <p className="text-[11px] font-semibold tracking-[0.14em] opacity-65">OUVINDO</p>
                <p className="truncate text-sm font-bold">{title}</p>
              </div>
              <button
                type="button"
                onClick={switchView}
                aria-label={reading ? "Mostrar a capa" : "Ler junto"}
                className="press grid h-[42px] w-[42px] place-items-center rounded-full bg-white/[.12]"
              >
                {reading ? (
                  <Disc3 className="h-[21px] w-[21px]" />
                ) : (
                  <BookOpenText className="h-[21px] w-[21px]" />
                )}
              </button>
            </div>

            {/* Cover (Capa) or compact book row (Ler junto) */}
            <AnimatePresence initial={false} mode="popLayout">
              {reading ? (
                <motion.div
                  key="row"
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.25 }}
                  className="mt-3 flex shrink-0 items-center gap-3 px-1"
                >
                  <span className="w-[38px] shrink-0">
                    <BookArt title={title} author={author} cover={cover} showText={false} eager />
                  </span>
                  <p className="min-w-0 truncate text-xs font-semibold uppercase tracking-[0.1em] opacity-70">
                    {chapterLabel}
                  </p>
                </motion.div>
              ) : (
                <motion.div
                  key="cover"
                  initial={{ opacity: 0, scale: 0.92 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.92 }}
                  transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                  className="shrink-0"
                >
                  <div className="mx-auto mt-[min(16px,1.6dvh)] w-[min(170px,21dvh)]">
                    <BookArt title={title} author={author} cover={cover} lift eager />
                  </div>
                  <p className="mt-[min(22px,2.4dvh)] truncate px-1 text-xs font-semibold uppercase tracking-[0.1em] opacity-60">
                    {chapterLabel}
                  </p>
                </motion.div>
              )}
            </AnimatePresence>

            {/* The chapter, following the voice */}
            {!supported ? (
              <p className="mt-3 flex-1 px-1 text-[15px] leading-relaxed opacity-80">
                Este navegador não tem leitura em voz alta. No celular, use o Chrome ou o Safari
                atualizados.
              </p>
            ) : (
              <ReadAlong
                byPara={byPara}
                sentences={sentences}
                pos={pos}
                accent={pal.accent}
                large={reading}
                onPick={pickSentence}
              />
            )}

            {/* Controls */}
            <div className="shrink-0 pt-2">
              <div className="px-1">
                <div className="relative h-6">
                  <div className="absolute inset-x-0 top-1/2 h-[5px] -translate-y-1/2 overflow-hidden rounded-full bg-white/20">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${(shownChars / Math.max(1, totalChars)) * 100}%`,
                        background: pal.fg,
                      }}
                    />
                  </div>
                  <span
                    aria-hidden
                    className="absolute top-1/2 h-[14px] w-[14px] -translate-x-1/2 -translate-y-1/2 rounded-full shadow"
                    style={{
                      left: `${(shownChars / Math.max(1, totalChars)) * 100}%`,
                      background: pal.fg,
                    }}
                  />
                  <input
                    type="range"
                    min={0}
                    max={Math.max(1, totalChars)}
                    value={shownChars}
                    aria-label="Posição no capítulo"
                    aria-valuetext={`${clock(elapsed)} de ${clock(total)}`}
                    onChange={(e) => setDrag(Number(e.target.value))}
                    onPointerUp={(e) => {
                      goTo(sentenceAtChar(Number((e.target as HTMLInputElement).value)));
                      setDrag(null);
                    }}
                    onKeyUp={(e) => {
                      goTo(sentenceAtChar(Number((e.target as HTMLInputElement).value)));
                      setDrag(null);
                    }}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                </div>
                <div className="flex justify-between text-xs font-semibold tabular-nums opacity-65">
                  <span>{clock(elapsed)}</span>
                  <span>−{clock(total - elapsed)}</span>
                </div>
              </div>

              <div className="mt-1.5 flex items-center justify-center gap-[34px]">
                <button
                  type="button"
                  aria-label="Voltar 15 segundos"
                  onClick={() => jump(-15)}
                  className="press"
                >
                  <RotateCcw className="h-[30px] w-[30px]" strokeWidth={1.8} />
                </button>
                <button
                  type="button"
                  aria-label={playing ? "Pausar" : "Ouvir"}
                  onClick={() => (playing ? pause() : play())}
                  disabled={!supported || !choice}
                  className="press relative grid h-[74px] w-[74px] place-items-center rounded-full disabled:opacity-50"
                  style={{ background: pal.fg, color: pal.bg }}
                >
                  {loading && (
                    <span
                      aria-hidden
                      className="absolute inset-[-5px] animate-spin rounded-full border-[3px] border-transparent"
                      style={{ borderTopColor: pal.fg }}
                    />
                  )}
                  {playing ? (
                    <Pause className="h-[32px] w-[32px]" fill="currentColor" />
                  ) : (
                    <Play className="ml-1 h-[32px] w-[32px]" fill="currentColor" />
                  )}
                </button>
                <button
                  type="button"
                  aria-label="Avançar 15 segundos"
                  onClick={() => jump(15)}
                  className="press"
                >
                  <RotateCw className="h-[30px] w-[30px]" strokeWidth={1.8} />
                </button>
              </div>

              <AnimatePresence initial={false}>
                {busy && natural && (
                  <motion.p
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden text-center text-[12px] font-medium opacity-75"
                  >
                    <span className="mt-2 inline-block">
                      Muita gente ouvindo agora — a voz do aparelho segue por instantes e a{" "}
                      {voiceName} volta sozinha.
                    </span>
                  </motion.p>
                )}
              </AnimatePresence>

              <div className="mt-3.5 flex justify-between gap-1.5 text-[12.5px] font-semibold">
                <button
                  type="button"
                  onClick={() => setRate(RATES[(RATES.indexOf(rate) + 1) % RATES.length]!)}
                  aria-label="Velocidade"
                  className="press inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full bg-white/[.12] px-2.5"
                >
                  <Gauge className="h-[15px] w-[15px]" />{" "}
                  {(Number.isInteger(rate) ? rate.toFixed(1) : String(rate)).replace(".", ",")}×
                </button>
                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  aria-label="Escolher voz"
                  className="press inline-flex h-9 min-w-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-white/[.12] px-2.5"
                >
                  {natural ? (
                    <Sparkles className="h-[15px] w-[15px] shrink-0" />
                  ) : (
                    <MicVocal className="h-[15px] w-[15px] shrink-0" />
                  )}{" "}
                  <span className="truncate">{voiceName}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSleep(TIMERS[(TIMERS.indexOf(sleep) + 1) % TIMERS.length]!)}
                  aria-label="Timer para parar"
                  className="press inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full bg-white/[.12] px-2.5"
                >
                  <Timer className="h-[15px] w-[15px]" />{" "}
                  {sleep === "off" ? "Timer" : sleep === "chapter" ? "Fim do cap." : `${sleep} min`}
                </button>
                <button
                  type="button"
                  onClick={switchView}
                  aria-pressed={reading}
                  className="press inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5"
                  style={
                    reading
                      ? { background: pal.fg, color: pal.bg }
                      : { background: "rgb(255 255 255 / .12)" }
                  }
                >
                  <BookOpenText className="h-[15px] w-[15px]" /> Ler junto
                </button>
              </div>
            </div>
          </div>

          <AnimatePresence>
            {pickerOpen && (
              <>
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="fixed inset-0 z-[81] bg-black/45"
                  {...backdropClose(() => setPickerOpen(false))}
                />
                <motion.div
                  ref={pickerSheet.sheetRef}
                  role="dialog"
                  aria-label="Escolher voz"
                  {...pickerSheet.presence}
                  style={{ y: pickerSheet.y }}
                  className="fixed inset-x-0 bottom-0 z-[82] mx-auto max-h-[78dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-[30px] bg-[#fbfaf7] px-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] text-[#1b1b1b] shadow-2xl dark:bg-[#1c1c1f] dark:text-[#f3f2ee]"
                >
                  <div
                    {...pickerSheet.handleProps}
                    className="-mx-5 -mb-3 flex h-11 cursor-grab items-start justify-center pt-3"
                  >
                    <span className="h-[5px] w-10 rounded-full bg-black/15 dark:bg-white/20" />
                  </div>
                  <div className="flex items-center justify-between">
                    <p className="font-display text-xl">Escolha a voz</p>
                    <button
                      type="button"
                      onClick={() => setPickerOpen(false)}
                      aria-label="Fechar"
                      className="grid h-9 w-9 place-items-center rounded-full bg-black/5 dark:bg-white/10"
                    >
                      <X className="h-[18px] w-[18px]" />
                    </button>
                  </div>

                  {naturalVoices && naturalVoices.length > 0 && (
                    <>
                      <p className="mb-1.5 mt-4 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] opacity-60">
                        <Sparkles className="h-3.5 w-3.5" /> Vozes naturais
                      </p>
                      <p className="mb-2 text-[12.5px] opacity-65">
                        Narração de audiolivro em português do Brasil (ElevenLabs). Precisa de
                        internet.
                      </p>
                      {privateText && (
                        <div className="mb-2 rounded-2xl bg-black/[.04] p-3 text-[12.5px] leading-relaxed dark:bg-white/[.06]">
                          <p className="opacity-80">
                            {allowed
                              ? "Você permitiu a voz natural neste arquivo: os trechos lidos vão ao provedor de voz e nada fica guardado em cache."
                              : "Este é um arquivo seu: a voz natural só é usada se você permitir, porque os trechos vão ao provedor de voz."}
                          </p>
                          {allowed && (
                            <button
                              type="button"
                              onClick={revoke}
                              className="mt-2 font-semibold underline underline-offset-2"
                            >
                              Não enviar mais trechos deste livro
                            </button>
                          )}
                        </div>
                      )}
                      {naturalVoices.map((v) => (
                        <VoiceRow
                          key={v.id}
                          label={v.label}
                          hint={v.hint}
                          on={natural === v.id}
                          onClick={() => choose({ kind: "natural", id: v.id })}
                        />
                      ))}
                    </>
                  )}

                  {deviceVoices.length > 0 && (
                    <>
                      <p className="mb-1.5 mt-5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] opacity-60">
                        <Smartphone className="h-3.5 w-3.5" /> Vozes do aparelho
                      </p>
                      <p className="mb-2 text-[12.5px] opacity-65">Funcionam sem internet.</p>
                      {deviceVoices.slice(0, 12).map((v) => {
                        const n = prettyDeviceName(v);
                        return (
                          <VoiceRow
                            key={v.voiceURI}
                            label={n.label}
                            hint={n.hint}
                            on={choice?.kind === "device" && choice.uri === v.voiceURI}
                            onClick={() => choose({ kind: "device", uri: v.voiceURI })}
                          />
                        );
                      })}
                      <p className="mt-3 rounded-2xl bg-black/[.04] p-3 text-[12.5px] leading-relaxed opacity-80 dark:bg-white/[.06]">
                        {isApple
                          ? "Dica: no iPhone, baixe vozes melhores em Ajustes › Acessibilidade › Conteúdo Falado › Vozes › Português (Brasil) — escolha uma “Premium” ou “Aprimorada”."
                          : "Dica: no Android, instale vozes melhores em Configurações › Acessibilidade › Saída de texto para fala › Google › Instalar dados de voz › Português (Brasil)."}
                      </p>
                    </>
                  )}
                </motion.div>
              </>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {consentOpen && (
              <>
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="fixed inset-0 z-[83] bg-black/50"
                  {...backdropClose(() => setConsentOpen(false))}
                />
                <motion.div
                  ref={consentSheet.sheetRef}
                  role="dialog"
                  aria-label="Voz natural neste arquivo"
                  {...consentSheet.presence}
                  style={{ y: consentSheet.y }}
                  className="fixed inset-x-0 bottom-0 z-[84] mx-auto w-full max-w-md rounded-t-[30px] bg-[#fbfaf7] px-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] text-[#1b1b1b] shadow-2xl dark:bg-[#1c1c1f] dark:text-[#f3f2ee]"
                >
                  <div
                    {...consentSheet.handleProps}
                    className="-mx-5 -mb-2 flex h-11 cursor-grab items-start justify-center pt-3"
                  >
                    <span className="h-[5px] w-10 rounded-full bg-black/15 dark:bg-white/20" />
                  </div>
                  <span className="grid h-11 w-11 place-items-center rounded-full bg-black/[.05] dark:bg-white/10">
                    <ShieldCheck className="h-[22px] w-[22px]" />
                  </span>
                  <p className="mt-3 font-display text-[22px] leading-tight">
                    Usar a voz natural neste arquivo?
                  </p>
                  <p className="mt-2 text-[14px] leading-relaxed opacity-80">
                    Este livro é um arquivo seu. Para narrar com voz natural, os trechos lidos são
                    enviados ao provedor de voz (ElevenLabs, pela Vercel) para virar áudio. O
                    BookVerse não guarda o texto nem o áudio.
                  </p>
                  <p className="mt-2 text-[14px] leading-relaxed opacity-80">
                    Se o documento for pessoal ou sensível, use a voz do aparelho: ela lê sem
                    internet e nada sai do seu celular.
                  </p>
                  <div className="mt-5 grid gap-2.5">
                    {deviceVoices.length > 0 && (
                      <button
                        type="button"
                        onClick={pickDeviceVoice}
                        className="press h-12 rounded-full bg-[#1b1b1b] text-[15px] font-semibold text-white dark:bg-[#f3f2ee] dark:text-[#1b1b1b]"
                      >
                        Usar a voz do aparelho
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={allowNatural}
                      className="press h-12 rounded-full bg-black/[.06] text-[15px] font-semibold dark:bg-white/10"
                    >
                      Permitir voz natural neste livro
                    </button>
                    {deviceVoices.length === 0 && (
                      <button
                        type="button"
                        onClick={() => setConsentOpen(false)}
                        className="press h-11 text-[14.5px] font-semibold opacity-70"
                      >
                        Agora não
                      </button>
                    )}
                  </div>
                  <p className="mt-3 text-center text-[12px] opacity-60">
                    Dá para mudar a qualquer momento em Voz.
                  </p>
                </motion.div>
              </>
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * The chapter as text that follows the voice: the passage being read is
 * highlighted and fills in word by word, and the page scrolls to keep it
 * in view. Scrolling by hand pauses the following until "Seguir narração".
 */
function ReadAlong({
  byPara,
  sentences,
  pos,
  accent,
  large,
  onPick,
}: {
  byPara: number[][];
  sentences: Sentence[];
  pos: Pos;
  accent: string;
  large: boolean;
  onPick: (s: number) => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [follow, setFollow] = useState(true);
  const first = useRef(true);
  const curPara = sentences[pos.s]?.para ?? 0;

  const center = useCallback(
    (smooth: boolean) => {
      const box = boxRef.current;
      const el = box?.querySelector<HTMLElement>("[data-current]");
      if (!box || !el) return;
      const top = el.offsetTop - box.clientHeight * (large ? 0.3 : 0.18);
      box.scrollTo({ top: Math.max(0, top), behavior: smooth ? "smooth" : "instant" });
    },
    [large],
  );

  useLayoutEffect(() => {
    if (!follow) return;
    center(!first.current);
    first.current = false;
  }, [pos.s, follow, center]);
  // Re-centre when the layout changes (Capa ↔ Ler junto).
  useLayoutEffect(() => {
    const t = setTimeout(() => follow && center(false), 320);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [large]);

  const pick = useCallback(
    (s: number) => {
      setFollow(true);
      onPick(s);
    },
    [onPick],
  );

  return (
    <div className="relative mt-3 min-h-[96px] flex-1">
      <div
        ref={boxRef}
        onTouchMove={() => setFollow(false)}
        onWheel={() => setFollow(false)}
        className="relative h-full overflow-y-auto overscroll-contain px-1 [scrollbar-width:none] [mask-image:linear-gradient(transparent,#000_9%,#000_88%,transparent)]"
        style={{ fontFamily: '"Literata Variable", serif' }}
      >
        <div
          className={`pb-[45%] pt-[8%] ${
            large
              ? "text-[clamp(18px,2.6dvh,21px)] leading-[1.62]"
              : "text-[clamp(16.5px,2.3dvh,19px)] leading-[1.55]"
          }`}
        >
          {byPara.map((idxs, p) =>
            idxs.length ? (
              <Para
                key={p}
                idxs={idxs}
                sentences={sentences}
                state={p < curPara ? "past" : p > curPara ? "next" : "now"}
                active={p === curPara ? pos.s : -1}
                ch={p === curPara ? pos.ch : 0}
                accent={accent}
                onPick={pick}
              />
            ) : null,
          )}
        </div>
      </div>
      <AnimatePresence>
        {!follow && (
          <motion.button
            type="button"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            onClick={() => {
              setFollow(true);
              center(true);
            }}
            className="press absolute bottom-2 left-1/2 inline-flex h-9 -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full bg-black/30 px-3.5 text-[12.5px] font-semibold text-white backdrop-blur-md"
          >
            <LocateFixed className="h-4 w-4" /> Seguir narração
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}

const Para = memo(function Para({
  idxs,
  sentences,
  state,
  active,
  ch,
  accent,
  onPick,
}: {
  idxs: number[];
  sentences: Sentence[];
  state: "past" | "now" | "next";
  active: number;
  ch: number;
  accent: string;
  onPick: (s: number) => void;
}) {
  return (
    <p
      className="mb-[0.9em] transition-opacity duration-500"
      style={{ opacity: state === "past" ? 0.5 : state === "next" ? 0.86 : 1 }}
    >
      {idxs.map((i) => {
        const text = sentences[i]!.text;
        if (i !== active)
          return (
            <span
              key={i}
              onClick={() => onPick(i)}
              className="cursor-pointer"
              style={{ opacity: state === "now" && i < active ? 0.55 : 1 }}
            >
              {text}{" "}
            </span>
          );
        return (
          <span key={i}>
            <span
              data-current=""
              onClick={() => onPick(i)}
              className="cursor-pointer rounded-[6px] px-[3px] py-[1px] [box-decoration-break:clone] [-webkit-box-decoration-break:clone]"
              style={{ background: `color-mix(in oklab, ${accent} 30%, transparent)` }}
            >
              <span>{text.slice(0, ch)}</span>
              <span style={{ opacity: 0.62 }}>{text.slice(ch)}</span>
            </span>{" "}
          </span>
        );
      })}
    </p>
  );
});

function VoiceRow({
  label,
  hint,
  on,
  onClick,
}: {
  label: string;
  hint: string;
  on: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left"
      style={on ? { background: "color-mix(in oklab, currentColor 8%, transparent)" } : undefined}
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold">{label}</span>
        <span className="block truncate text-xs opacity-60">{hint}</span>
      </span>
      {on && <Check className="h-[18px] w-[18px] shrink-0" strokeWidth={2.6} />}
    </button>
  );
}
