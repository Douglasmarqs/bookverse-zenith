/**
 * Favorite heart that fills like a liquid: a wavy surface rises inside the
 * heart's outline when it becomes a favorite and drains when it stops
 * being one. With reduced motion it just switches (CSS).
 */
import { useId } from "react";

// lucide "heart", 24×24.
const HEART =
  "M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z";

export function LiquidHeart({ full, className }: { full: boolean; className?: string }) {
  const clip = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className} data-full={full}>
      <defs>
        <clipPath id={clip}>
          <path d={HEART} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <path
          className="liquid-heart-fill"
          fill="currentColor"
          d="M-24 4 q3 -2 6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0 V30 H-24 Z"
        />
      </g>
      <path
        d={HEART}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
