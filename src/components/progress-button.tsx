/**
 * A button that becomes its own progress bar while it works (export,
 * upload): the fill grows from the left under the label, then it says
 * "done" for a moment and returns to normal. `progress` null = at rest.
 */
export function ProgressButton({
  progress,
  done = false,
  label,
  busyLabel,
  doneLabel = "Pronto",
  icon,
  onClick,
  className = "",
  style,
  fill = "currentColor",
  disabled,
}: {
  progress: number | null;
  done?: boolean;
  label: string;
  busyLabel: string;
  doneLabel?: string;
  icon?: React.ReactNode;
  onClick: () => void;
  className?: string;
  style?: React.CSSProperties;
  /** Colour of the fill (drawn at low opacity under the label). */
  fill?: string;
  disabled?: boolean;
}) {
  const busy = progress !== null && !done;
  const pct = Math.round((done ? 1 : (progress ?? 0)) * 100);
  const text = done ? doneLabel : busy ? `${busyLabel} ${pct}%` : label;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={`relative isolate inline-flex min-h-11 items-center justify-center gap-1.5 overflow-hidden rounded-full px-4 text-[13px] font-semibold transition-opacity disabled:cursor-default ${className}`}
      style={style}
    >
      <span
        aria-hidden
        className="absolute inset-0 -z-10 origin-left transition-transform duration-300 ease-[cubic-bezier(.22,1,.36,1)] motion-reduce:transition-none"
        style={{
          background: fill,
          opacity: 0.22,
          transform: `scaleX(${progress === null && !done ? 0 : pct / 100})`,
        }}
      />
      {icon}
      <span className="tabular-nums" aria-live="polite">
        {text}
      </span>
    </button>
  );
}
