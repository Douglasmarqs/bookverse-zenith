import { useRef, type CSSProperties, type ReactNode } from "react";

import { useCountUp } from "@/hooks/use-count-up";

/**
 * A number that counts up to its value once per visit (see useCountUp).
 * `format` turns the running number into text (e.g. thousands, "h").
 */
export function CountUp({
  value,
  ready = true,
  format = (n) => String(n),
  className,
  delay,
}: {
  value: number;
  ready?: boolean;
  format?: (n: number) => ReactNode;
  className?: string;
  delay?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const n = useCountUp(value, { ready, delay, target: ref });
  return (
    <span ref={ref} className={className}>
      {format(n)}
    </span>
  );
}

/** A progress bar that fills from 0 to `ratio` (0..1) on its first showing. */
export function FillBar({
  ratio,
  ready = true,
  min = 0,
  className = "",
  fillClassName = "",
  style,
  fillStyle,
  delay = 150,
}: {
  ratio: number;
  ready?: boolean;
  /** Smallest visible fill (0..1), so a just-started goal still shows. */
  min?: number;
  className?: string;
  fillClassName?: string;
  style?: CSSProperties;
  fillStyle?: CSSProperties;
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const target = Math.max(min, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
  const r = useCountUp(target, { ready, decimals: 4, duration: 1000, delay, target: ref });
  return (
    <div ref={ref} className={`overflow-hidden ${className}`} style={style}>
      <div
        className={`h-full origin-left rounded-full ${fillClassName}`}
        style={{ ...fillStyle, transform: `scaleX(${r})` }}
      />
    </div>
  );
}

/** A ring that draws itself from 0 to `ratio` (0..1) on its first showing. */
export function ProgressRing({
  ratio,
  ready = true,
  size = 52,
  stroke = 6,
  color = "var(--gold)",
  track = "var(--surface-2)",
  delay = 150,
}: {
  ratio: number;
  ready?: boolean;
  size?: number;
  stroke?: number;
  color?: string;
  track?: string;
  delay?: number;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const target = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
  const v = useCountUp(target, { ready, decimals: 4, duration: 1000, delay, target: ref });
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg
      ref={ref}
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className="-rotate-90"
      aria-hidden
    >
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
      {v > 0 && (
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${v * c} ${c}`}
        />
      )}
    </svg>
  );
}
