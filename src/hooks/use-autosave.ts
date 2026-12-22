import { useEffect, useRef, useState } from "react";
import { createAutosaver, type Autosaver, type SaveState } from "@/lib/save-status";

/**
 * Saves `value` a moment after typing stops and reports how it went
 * (see lib/save-status.ts). `save` may change between renders; the latest
 * one is used. `flush()` saves right away (on "Pronto", on close).
 */
export function useAutosave<T>({
  value,
  save,
  initial,
  enabled = true,
  delay = 800,
  errorMessage,
  resetKey,
}: {
  value: T;
  save: (value: T) => Promise<void>;
  initial: T;
  enabled?: boolean;
  delay?: number;
  errorMessage?: string;
  /** A new document (another book's draft): start over from `initial`. */
  resetKey?: string | number | null;
}) {
  const [state, setState] = useState<SaveState>({ kind: "idle" });
  const saveRef = useRef(save);
  saveRef.current = save;
  const saver = useRef<Autosaver<T> | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const a = createAutosaver<T>({
      save: (v) => saveRef.current(v),
      delay,
      initial,
      errorMessage,
      onState: setState,
    });
    saver.current = a;
    return () => {
      a.dispose();
      saver.current = null;
      setState({ kind: "idle" });
    };
    // `initial` is read when the editor opens, not on every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, delay, resetKey]);

  useEffect(() => {
    if (enabled) saver.current?.push(value);
  }, [value, enabled, resetKey]);

  return {
    state,
    flush: () => saver.current?.flush() ?? Promise.resolve(),
  };
}
