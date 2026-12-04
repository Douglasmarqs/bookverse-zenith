/**
 * Props for a backdrop that closes when tapped — but only by a tap that
 * *started* on it. On phones the tap that opens a sheet ends with a
 * "click" fired wherever the finger was; once the sheet is up, that spot is
 * the backdrop, and the sheet used to close the instant it opened. Requiring
 * the press to begin on the backdrop ignores those ghost clicks.
 */
export function backdropClose(onClose: () => void) {
  return {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      e.currentTarget.dataset.pressed = "1";
    },
    onClick: (e: React.MouseEvent<HTMLElement>) => {
      const el = e.currentTarget;
      const pressed = el.dataset.pressed === "1";
      delete el.dataset.pressed;
      // Keyboard "clicks" (detail 0) have no pointer press; let them through.
      if (pressed || e.detail === 0) onClose();
    },
  };
}
