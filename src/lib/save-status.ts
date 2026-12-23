/**
 * "Salvando…", "Salvo", or an error, for anything typed that gets saved
 * (highlight notes, community drafts, reviews). The autosaver here is
 * framework-free so its timing can be tested; components/save-status.tsx
 * shows it and hooks/use-autosave.ts ties it to React.
 */

export type SaveState =
  | { kind: "idle" }
  | { kind: "pending" }
  | { kind: "saving" }
  | { kind: "saved"; at: number }
  | { kind: "error"; message: string };

export function saveStatusLabel(state: SaveState, where: "cloud" | "device" = "cloud"): string {
  switch (state.kind) {
    case "idle":
      return "";
    case "pending":
    case "saving":
      return "Salvando…";
    case "saved":
      return where === "device" ? "Rascunho salvo neste aparelho" : "Salvo";
    case "error":
      return state.message || "Não foi possível salvar.";
  }
}

export interface Autosaver<T> {
  /** A new value was typed: saves it after `delay` ms of quiet. */
  push(value: T): void;
  /** Saves now (when closing), resolving once saved. */
  flush(): Promise<void>;
  dispose(): void;
}

export function createAutosaver<T>({
  save,
  delay = 800,
  onState,
  initial,
  equals = Object.is,
  errorMessage = "Não foi possível salvar.",
}: {
  save: (value: T) => Promise<void>;
  delay?: number;
  onState: (s: SaveState) => void;
  /** The value already saved: pushing it again saves nothing. */
  initial: T;
  equals?: (a: T, b: T) => boolean;
  errorMessage?: string;
}): Autosaver<T> {
  let saved = initial;
  let latest = initial;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running: Promise<void> | null = null;
  let disposed = false;
  const emit = (s: SaveState) => {
    if (!disposed) onState(s);
  };

  async function run(): Promise<void> {
    timer = null;
    if (running) {
      await running.catch(() => {});
      return run();
    }
    if (equals(latest, saved)) return;
    const value = latest;
    emit({ kind: "saving" });
    running = save(value)
      .then(() => {
        saved = value;
        // Typed more while saving: keep "Salvando…" until that is saved too.
        if (equals(latest, saved)) emit({ kind: "saved", at: Date.now() });
      })
      .catch((err: unknown) => {
        emit({
          kind: "error",
          message: err instanceof Error && err.message ? err.message : errorMessage,
        });
        throw err;
      })
      .finally(() => {
        running = null;
      });
    await running;
    if (!equals(latest, saved)) return run();
  }

  return {
    push(value) {
      latest = value;
      if (timer) clearTimeout(timer);
      if (equals(value, saved) && !running) {
        timer = null;
        emit({ kind: "idle" });
        return;
      }
      emit({ kind: "pending" });
      timer = setTimeout(() => {
        void run().catch(() => {});
      }, delay);
    },
    async flush() {
      if (timer) clearTimeout(timer);
      timer = null;
      await run();
    },
    dispose() {
      disposed = true;
      if (timer) clearTimeout(timer);
    },
  };
}
