import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { useAuthUser } from "@/hooks/use-auth-user";
import {
  STAY_KEY,
  isExempt,
  isLeavingHost,
  newAddressFor,
  NEW_ORIGIN,
  type BookRef,
} from "@/lib/address-move";
import {
  guestHasProgress,
  localBooks,
  movedAlready,
  newAddressAnswers,
  sendEverything,
} from "@/lib/address-move-transfer";
import { withFallback } from "@/lib/async-utils";
import { getFirebase } from "@/lib/firebase";
import { MOVE_BUTTON, MOVE_QUIET, MoveShell } from "./move-shell";

/**
 * At the old address, replaces the app with "we moved" and takes the reader
 * to the new one. Everywhere else (and offline, or when the new address
 * doesn't answer) it just renders the app. See lib/address-move.ts.
 */
type Step =
  | { at: "app" }
  | { at: "checking" }
  | { at: "leaving" }
  | { at: "carry"; books: BookRef[] }
  | { at: "working"; books: BookRef[]; done: number }
  | { at: "done" }
  | { at: "failed"; books: BookRef[] };

const SECONDS = 5;
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

function staying(): boolean {
  try {
    return sessionStorage.getItem(STAY_KEY) !== null;
  } catch {
    return false;
  }
}

export function MoveGate({ children }: { children: ReactNode }) {
  const [step, setStep] = useState<Step>({ at: "app" });
  const [uid, setUid] = useState<string | null>(null);
  const run = useRef(0);

  const check = useCallback(async () => {
    const mine = ++run.current;
    const set = (s: Step) => {
      if (run.current === mine) setStep(s);
    };
    set({ at: "checking" });
    if (!(await newAddressAnswers())) return set({ at: "app" });

    const auth = getFirebase()?.auth;
    if (auth) await withFallback(auth.authStateReady(), 8000, undefined);
    const user = auth?.currentUser ?? null;
    const member = user && !user.isAnonymous ? user.uid : null;
    setUid(member);

    let books: BookRef[];
    try {
      const moved = movedAlready();
      const sent = new Set(moved.books);
      books = (await localBooks()).filter((b) => !sent.has(b.id));
      if (member) {
        const { syncAccount } = await import("@/lib/address-move-account");
        books = await syncAccount(member, books);
      } else if (!books.length && !moved.progress && guestHasProgress()) {
        return set({ at: "carry", books });
      }
    } catch (err) {
      // Can't tell what is on this device: never send anyone away blindly.
      console.warn("[move] check failed", err);
      return set({ at: "app" });
    }
    set(books.length ? { at: "carry", books } : { at: "leaving" });
  }, []);

  useLayoutEffect(() => {
    document.documentElement.removeAttribute("data-moving");
    const { hostname, search } = window.location;
    if (!isLeavingHost(hostname) || isExempt(search) || staying() || !navigator.onLine) return;
    void check();
  }, [check]);

  if (step.at === "app") {
    return (
      <>
        <BackAfterSignIn onMember={check} />
        {children}
      </>
    );
  }
  return <Moving step={step} setStep={setStep} uid={uid} />;
}

/** Stayed here to sign in and take the books in the account: carry on. */
function BackAfterSignIn({ onMember }: { onMember: () => void }) {
  const user = useAuthUser();
  const member = !!user && !user.isAnonymous;
  useEffect(() => {
    if (!member || !isLeavingHost(window.location.hostname)) return;
    try {
      if (sessionStorage.getItem(STAY_KEY) !== "sign-in") return;
      sessionStorage.removeItem(STAY_KEY);
    } catch {
      return;
    }
    onMember();
  }, [member, onMember]);
  return null;
}

function Moving({
  step,
  setStep,
  uid,
}: {
  step: Exclude<Step, { at: "app" }>;
  setStep: (s: Step) => void;
  uid: string | null;
}) {
  const [left, setLeft] = useState(SECONDS);
  const [installed, setInstalled] = useState(false);
  const target = () => newAddressFor(window.location);
  const go = () => window.location.replace(target());

  useEffect(() => {
    setInstalled(
      window.matchMedia?.("(display-mode: standalone)").matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true,
    );
  }, []);

  useEffect(() => {
    if (step.at !== "leaving") return;
    if (left <= 0) return go();
    const t = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [step.at, left]);

  function stay(why: "later" | "sign-in") {
    try {
      sessionStorage.setItem(STAY_KEY, why);
    } catch {
      // storage unavailable: the app still opens now
    }
    if (why === "sign-in") window.location.assign("/auth");
    else setStep({ at: "app" });
  }

  function carry(books: BookRef[]) {
    const onProgress = (done: number) => setStep({ at: "working", books, done });
    // The window must open inside the tap, before anything is awaited.
    const job = uid
      ? import("@/lib/address-move-account").then((m) => m.saveToAccount(uid, books, onProgress))
      : sendEverything(books, onProgress);
    setStep({ at: "working", books, done: 0 });
    job.then(
      () => {
        if (uid) setLeft(SECONDS);
        setStep({ at: uid ? "leaving" : "done" });
      },
      (err) => {
        console.warn("[move] transfer failed", err);
        setStep({ at: "failed", books });
      },
    );
  }

  const title = "O BookVerse mudou de endereço";
  const install = installed
    ? " Lá, toque em Instalar para ter o ícone de volta na tela inicial."
    : "";

  if (step.at === "checking") {
    return <MoveShell title={title} status="Conferindo se está tudo guardado…" />;
  }
  if (step.at === "leaving") {
    return (
      <MoveShell
        title={title}
        status={
          (uid ? "É a mesma conta, com os mesmos livros. É só entrar de novo." : "Está tudo lá.") +
          install
        }
      >
        <button type="button" onClick={go} className={MOVE_BUTTON}>
          Abrir agora
        </button>
        <p className="mt-2 text-sm tabular-nums text-muted-foreground">Abrindo em {left} s</p>
      </MoveShell>
    );
  }
  if (step.at === "working") {
    const n = step.books.length;
    return (
      <MoveShell
        title="Levando seus livros"
        status={
          uid
            ? "Guardando na sua conta. Deixe esta tela aberta."
            : "Deixe as duas janelas abertas até terminar."
        }
        progress={n ? step.done / n : 0.5}
      />
    );
  }
  if (step.at === "done") {
    return (
      <MoveShell
        title="Tudo no endereço novo"
        status={`Seus livros e o ponto da leitura já estão lá.${install}`}
        done
      >
        <a href={NEW_ORIGIN} className={MOVE_BUTTON}>
          Abrir o BookVerse
        </a>
      </MoveShell>
    );
  }

  const n = step.books.length;
  if (step.at === "failed") {
    return (
      <MoveShell
        title="Não deu para levar tudo"
        status="Seus livros continuam guardados aqui, nada se perdeu."
      >
        <button type="button" onClick={() => carry(step.books)} className={MOVE_BUTTON}>
          Tentar de novo
        </button>
        {!uid && n > 0 && (
          <button type="button" onClick={() => stay("sign-in")} className={MOVE_QUIET}>
            Entrar e guardar na minha conta
          </button>
        )}
        <button type="button" onClick={() => stay("later")} className={MOVE_QUIET}>
          Continuar aqui por enquanto
        </button>
      </MoveShell>
    );
  }
  return (
    <MoveShell
      title={title}
      status={
        uid
          ? `${n} ${plural(n, "livro deste aparelho ainda não está", "livros deste aparelho ainda não estão")} na sua conta.`
          : n
            ? `${n} ${plural(n, "livro está guardado", "livros estão guardados")} só neste aparelho. Leve com um toque.`
            : "O ponto da sua leitura está só neste aparelho. Leve com um toque."
      }
    >
      <button type="button" onClick={() => carry(step.books)} className={MOVE_BUTTON}>
        {uid ? "Guardar na conta e abrir" : n ? "Levar meus livros" : "Levar e abrir"}
      </button>
      {uid && (
        <button type="button" onClick={go} className={MOVE_QUIET}>
          Abrir sem {plural(n, "ele", "eles")}
        </button>
      )}
      <button type="button" onClick={() => stay("later")} className={MOVE_QUIET}>
        Agora não
      </button>
    </MoveShell>
  );
}
