import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { MOVE_BUTTON, MoveShell } from "@/components/move/move-shell";
import { receiveEverything } from "@/lib/address-move-transfer";
import { pageHead } from "@/lib/seo";

/** Opened by the old address to hand over books (lib/address-move.ts). */
export const Route = createFileRoute("/mudanca")({
  head: () => {
    const head = pageHead({
      name: "Mudança de endereço",
      description: "Recebe os livros guardados no endereço antigo do BookVerse.",
      path: "/mudanca",
    });
    return { ...head, meta: [...head.meta, { name: "robots", content: "noindex" }] };
  },
  component: MudancaPage,
});

type State = { at: "waiting" } | { at: "book"; n: number; of: number } | { at: "done" | "failed" };

function MudancaPage() {
  const [state, setState] = useState<State>({ at: "waiting" });

  useEffect(
    () =>
      receiveEverything({
        progress: (n, of) => setState({ at: "book", n, of }),
        done: () => {
          setState({ at: "done" });
          // A full load, so theme and shelf start from what just arrived.
          setTimeout(() => window.location.replace("/"), 1600);
        },
        failed: () => setState({ at: "failed" }),
      }),
    [],
  );

  if (state.at === "failed") {
    return (
      <MoveShell
        title="Os livros não chegaram"
        status="Eles continuam guardados no endereço antigo. Volte para aquela janela e tente de novo."
      >
        <Link to="/" className={MOVE_BUTTON}>
          Ir para o BookVerse
        </Link>
      </MoveShell>
    );
  }
  return (
    <MoveShell
      title={state.at === "done" ? "Seus livros chegaram" : "Trazendo seus livros"}
      status={
        state.at === "done"
          ? "Abrindo sua estante."
          : state.at === "book"
            ? `Livro ${state.n} de ${state.of}. Deixe as duas janelas abertas.`
            : "Falando com o endereço antigo…"
      }
      progress={state.at === "book" ? state.n / state.of : undefined}
      done={state.at === "done"}
    />
  );
}
