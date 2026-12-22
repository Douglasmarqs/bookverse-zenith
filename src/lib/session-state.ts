import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Reads a value saved by `useSessionState`, or null when absent/invalid. */
export function readSessionValue<T>(
  raw: string | null,
  isValid: (v: unknown) => v is T,
): { value: T } | null {
  if (raw == null) return null;
  try {
    const v: unknown = JSON.parse(raw);
    return isValid(v) ? { value: v } : null;
  } catch {
    return null;
  }
}

/**
 * useState that survives leaving the screen and coming back (opening a
 * book, then "back"), for the rest of the browser session. The server
 * render and the first client render use `initial`; the saved value is
 * applied before the first paint, so there's no visible switch.
 */
export function useSessionState<T>(
  key: string,
  initial: T,
  isValid: (v: unknown) => v is T,
): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(initial);
  const current = useRef(value);
  current.current = value;
  const validRef = useRef(isValid);
  validRef.current = isValid;

  useIsoLayoutEffect(() => {
    let saved: { value: T } | null = null;
    try {
      saved = readSessionValue(sessionStorage.getItem(key), validRef.current);
    } catch {
      // storage unavailable
    }
    if (saved) setValue(saved.value);
  }, [key]);

  // Saved only when the person changes it (never the initial value, which
  // would overwrite what a remount is about to restore).
  const set = useCallback<Dispatch<SetStateAction<T>>>(
    (next) => {
      const v = typeof next === "function" ? (next as (prev: T) => T)(current.current) : next;
      current.current = v;
      try {
        sessionStorage.setItem(key, JSON.stringify(v));
      } catch {
        // storage unavailable: the value just won't survive navigation
      }
      setValue(v);
    },
    [key],
  );

  return [value, set];
}

/** Type guard for a value from a fixed list (or null when allowed). */
export function oneOf<T extends string>(
  values: readonly T[],
  nullable: true,
): (v: unknown) => v is T | null;
export function oneOf<T extends string>(
  values: readonly T[],
  nullable?: false,
): (v: unknown) => v is T;
export function oneOf<T extends string>(values: readonly T[], nullable = false) {
  return (v: unknown): v is T => (nullable && v === null) || values.includes(v as T);
}
