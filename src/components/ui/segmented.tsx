/**
 * Segmented control with a sliding pill.
 *
 *   <Segmented
 *     label="Estante"
 *     value={status}
 *     onChange={setStatus}
 *     options={[{ value: "quero-ler", label: "Quero ler" }, …]}
 *   />
 *
 * The pill is one element moved with transform/width (spring curve
 * cubic-bezier(.34,1.56,.64,1)), measured from the active option. It is
 * placed without animation on the first paint and on resizes, so nothing
 * "enters" when the control appears or a list below it changes; it only
 * slides when the value changes. `value={null}` hides the pill.
 *
 * Roles: "tablist" (filters that swap the content below) or "radiogroup"
 * (picking a value). Arrow keys, Home and End move the selection.
 */
import { useLayoutEffect, useRef, type ReactNode } from "react";

import { cn } from "@/lib/utils";

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  /** Second line (a count, for example). */
  sub?: ReactNode;
  /** Accessible name when `label` isn't plain text. */
  ariaLabel?: string;
}

export interface SegmentedProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T | null;
  onChange: (value: T) => void;
  /** Accessible name of the group. */
  label: string;
  role?: "tablist" | "radiogroup";
  className?: string;
  /** Classes for each option button. */
  optionClassName?: string;
  /** Classes for the pill. */
  pillClassName?: string;
}

const SPRING = "cubic-bezier(.34,1.56,.64,1)";

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  role = "radiogroup",
  className,
  optionClassName,
  pillClassName,
}: SegmentedProps<T>) {
  const wrap = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const buttons = useRef(new Map<T, HTMLButtonElement>());
  const placed = useRef(false);
  const lastValue = useRef<T | null>(value);

  useLayoutEffect(() => {
    const el = pill.current;
    const box = wrap.current;
    if (!el || !box) return;
    const place = (animate: boolean) => {
      const btn = value ? buttons.current.get(value) : undefined;
      if (!btn) {
        el.style.opacity = "0";
        return;
      }
      el.style.transition = animate
        ? `transform 460ms ${SPRING}, width 460ms ${SPRING}, opacity 160ms ease`
        : "none";
      el.style.width = `${btn.offsetWidth}px`;
      el.style.height = `${btn.offsetHeight}px`;
      el.style.transform = `translate3d(${btn.offsetLeft}px, ${btn.offsetTop}px, 0)`;
      el.style.opacity = "1";
    };
    const changed = lastValue.current !== value;
    lastValue.current = value;
    place(placed.current && changed);
    placed.current = true;
    const ro = new ResizeObserver(() => place(false));
    ro.observe(box);
    return () => ro.disconnect();
  }, [value, options.length]);

  function move(from: number, delta: number | "first" | "last") {
    const n = options.length;
    const i = delta === "first" ? 0 : delta === "last" ? n - 1 : (from + delta + n) % n;
    const opt = options[i]!;
    onChange(opt.value);
    buttons.current.get(opt.value)?.focus();
  }

  const activeIndex = options.findIndex((o) => o.value === value);

  return (
    <div
      ref={wrap}
      role={role}
      aria-label={label}
      className={cn("relative grid auto-cols-fr grid-flow-col", className)}
    >
      <span
        ref={pill}
        aria-hidden
        className={cn("pointer-events-none absolute left-0 top-0", pillClassName)}
        style={{ opacity: 0 }}
      />
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            ref={(node) => {
              if (node) buttons.current.set(o.value, node);
              else buttons.current.delete(o.value);
            }}
            type="button"
            role={role === "tablist" ? "tab" : "radio"}
            aria-selected={role === "tablist" ? on : undefined}
            aria-checked={role === "radiogroup" ? on : undefined}
            aria-label={o.ariaLabel}
            tabIndex={on || (activeIndex < 0 && i === 0) ? 0 : -1}
            data-on={on}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowDown") move(i, 1);
              else if (e.key === "ArrowLeft" || e.key === "ArrowUp") move(i, -1);
              else if (e.key === "Home") move(i, "first");
              else if (e.key === "End") move(i, "last");
              else return;
              e.preventDefault();
            }}
            className={cn("relative z-[1] transition-colors duration-200", optionClassName)}
          >
            {o.label}
            {o.sub !== undefined && o.sub}
          </button>
        );
      })}
    </div>
  );
}
