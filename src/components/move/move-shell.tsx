import type { ReactNode } from "react";

import { Lumi } from "@/components/brand/lumi";
import { NEW_ORIGIN } from "@/lib/address-move";
import { SwapText } from "./swap-text";

export const MOVE_BUTTON =
  "press inline-flex min-h-12 w-full items-center justify-center rounded-full bg-gold px-6 py-3 text-base font-bold text-primary-foreground";
export const MOVE_QUIET =
  "press inline-flex min-h-11 w-full items-center justify-center rounded-full px-6 text-sm font-semibold text-muted-foreground";

/** The one screen both addresses show during the move. */
export function MoveShell({
  title,
  status,
  progress,
  done = false,
  children,
}: {
  title: string;
  status: string;
  /** 0 to 1 while books are travelling. */
  progress?: number;
  done?: boolean;
  children?: ReactNode;
}) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-6 py-10 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-sm text-center">
        <div className="relative mx-auto w-fit" aria-hidden>
          <Lumi pose="hello" size={112} shadow={false} />
          {done && (
            <span className="t-success-check absolute -bottom-1 -right-1 grid h-9 w-9 place-items-center rounded-full bg-gold text-primary-foreground">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor">
                <path d="M5 12.5l4.5 4.5L19 7.5" strokeWidth="3" strokeLinecap="round" />
              </svg>
            </span>
          )}
        </div>
        <h1 className="mt-6 text-balance font-display text-3xl font-semibold">{title}</h1>
        <p className="mt-3 text-lg font-bold text-gold">{new URL(NEW_ORIGIN).hostname}</p>
        <SwapText className="mt-3 min-h-12 text-pretty text-[15px] leading-relaxed text-muted-foreground">
          {status}
        </SwapText>
        {progress !== undefined && (
          <div
            role="progressbar"
            aria-label="Levando seus livros"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
            className="mt-4 h-1.5 overflow-hidden rounded-full bg-border"
          >
            <div
              className="h-full origin-left rounded-full bg-gold transition-transform duration-300 ease-out motion-reduce:transition-none"
              style={{ transform: `scaleX(${Math.max(0.04, progress)})` }}
            />
          </div>
        )}
        {children && <div className="mt-6 flex flex-col gap-1">{children}</div>}
      </div>
    </main>
  );
}
