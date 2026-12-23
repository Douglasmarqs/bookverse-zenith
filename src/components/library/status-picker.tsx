/**
 * Shelf status picker: Quero ler · Lendo · Lido on a sliding pill, plus
 * the two quieter shelves (Relendo, Deixado de lado) as chips.
 *
 * Marking "Lido" draws the check (stroke-dashoffset) and pops a short
 * burst in the confetti colors of the big celebration, with a light
 * vibration. It only plays when the person makes the change, never when
 * the picker appears already on "Lido".
 */
import { useState } from "react";

import { Segmented } from "@/components/ui/segmented";
import { CONFETTI } from "@/lib/celebration";
import type { LibraryStatus } from "@/lib/library";

const MAIN: { value: LibraryStatus; label: string }[] = [
  { value: "quero-ler", label: "Quero ler" },
  { value: "lendo", label: "Lendo" },
  { value: "concluido", label: "Lido" },
];

const EXTRA: { value: LibraryStatus; label: string }[] = [
  { value: "relendo", label: "Relendo" },
  { value: "abandonado", label: "Deixado de lado" },
];

export function StatusPicker({
  value,
  onChange,
  extra = true,
  className,
}: {
  value: LibraryStatus;
  onChange: (s: LibraryStatus) => void;
  /** Also offer Relendo / Deixado de lado. */
  extra?: boolean;
  className?: string;
}) {
  const [burst, setBurst] = useState(0);

  function pick(s: LibraryStatus) {
    if (s === value) return;
    if (s === "concluido") {
      setBurst((n) => n + 1);
      navigator.vibrate?.([10, 30, 14]);
    }
    onChange(s);
  }

  const main = MAIN.some((m) => m.value === value) ? value : null;

  return (
    <div className={className}>
      <Segmented
        label="Estante do livro"
        value={main}
        onChange={pick}
        className="rounded-[18px] bg-surface-2 p-1"
        pillClassName="rounded-[14px] bg-card shadow-[0_2px_8px_rgba(0,0,0,.08)]"
        optionClassName="flex h-11 items-center justify-center gap-1.5 rounded-[14px] px-2 text-[14.5px] font-semibold text-muted-foreground data-[on=true]:text-foreground"
        options={MAIN.map((m) => ({
          value: m.value,
          label:
            m.value === "concluido" ? (
              <>
                <span className="relative">
                  <span className="absolute right-full top-1/2 mr-1 grid h-[18px] w-[18px] -translate-y-1/2 place-items-center">
                    <svg
                      viewBox="0 0 24 24"
                      aria-hidden
                      className="check-draw h-[18px] w-[18px] text-[#1f7a4d] dark:text-[#6fe0a8]"
                      data-on={value === "concluido"}
                    >
                      <path
                        d="M5 12.5l4.5 4.5L19 7.5"
                        pathLength={1}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2.8}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    {burst > 0 && value === "concluido" && <DoneBurst key={burst} />}
                  </span>
                  {m.label}
                </span>
              </>
            ) : (
              m.label
            ),
        }))}
      />
      {extra && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {EXTRA.map((x) => (
            <button
              key={x.value}
              type="button"
              data-on={value === x.value}
              aria-pressed={value === x.value}
              onClick={() => pick(value === x.value ? "lendo" : x.value)}
              className="chip press h-11"
            >
              {x.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** A few dots popping out of the check. Not rendered with reduced motion (CSS). */
function DoneBurst() {
  return (
    <span aria-hidden className="done-burst">
      {Array.from({ length: 8 }, (_, i) => (
        <i
          key={i}
          style={
            {
              "--a": `${i * 45 + 20}deg`,
              background: CONFETTI[i % CONFETTI.length],
            } as React.CSSProperties
          }
        />
      ))}
    </span>
  );
}
