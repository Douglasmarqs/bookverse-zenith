import { AlertCircle, Check, Loader2 } from "lucide-react";
import { saveStatusLabel, type SaveState } from "@/lib/save-status";

/**
 * Quiet "Salvando…" / "Salvo" / error line next to a field. Announced to
 * screen readers (polite), never steals focus. An error offers a retry.
 */
export function SaveStatus({
  state,
  where = "cloud",
  onRetry,
  className = "",
  style,
}: {
  state: SaveState;
  where?: "cloud" | "device";
  onRetry?: () => void;
  className?: string;
  style?: React.CSSProperties;
}) {
  const label = saveStatusLabel(state, where);
  const busy = state.kind === "saving" || state.kind === "pending";
  return (
    <p
      role="status"
      aria-live="polite"
      className={`flex min-h-[20px] min-w-0 items-center gap-1.5 text-[12px] leading-tight transition-opacity duration-200 ${
        state.kind === "idle" ? "opacity-0" : "opacity-100"
      } ${state.kind === "error" ? "text-destructive" : ""} ${className}`}
      style={state.kind === "error" ? undefined : style}
      data-save-state={state.kind}
    >
      {busy && <Loader2 aria-hidden className="h-3 w-3 shrink-0 animate-spin opacity-70" />}
      {state.kind === "saved" && (
        <Check aria-hidden className="h-3 w-3 shrink-0" strokeWidth={2.6} />
      )}
      {state.kind === "error" && <AlertCircle aria-hidden className="h-3 w-3 shrink-0" />}
      <span className="min-w-0 truncate">{label}</span>
      {state.kind === "error" && onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="-my-2 shrink-0 px-1.5 py-2 font-semibold underline underline-offset-2"
        >
          Tentar de novo
        </button>
      )}
    </p>
  );
}
