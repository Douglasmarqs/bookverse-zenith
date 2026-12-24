import { useEffect, useRef, useState } from "react";

/** A status line that changes calmly (transitions.dev: text-states-swap). */
export function SwapText({ children, className = "" }: { children: string; className?: string }) {
  const [shown, setShown] = useState(children);
  const ref = useRef<HTMLParagraphElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (children === shown || !el) return;
    el.classList.add("is-exit");
    const t = setTimeout(() => {
      setShown(children);
      el.classList.remove("is-exit");
      el.classList.add("is-enter-start");
      void el.offsetHeight;
      el.classList.remove("is-enter-start");
    }, 150);
    return () => {
      clearTimeout(t);
      el.classList.remove("is-exit");
    };
  }, [children, shown]);

  return (
    <p ref={ref} aria-live="polite" className={`t-text-swap ${className}`}>
      {shown}
    </p>
  );
}
