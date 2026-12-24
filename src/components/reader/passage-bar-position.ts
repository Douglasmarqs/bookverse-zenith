/** Where the passage action bar docks (see passage-action-bar.tsx). */

/** Height kept free for the bar when choosing top or bottom. */
export const PASSAGE_BAR_HEIGHT = 172;

/** Top of the screen only when the passage reaches into the bottom bar
 * and the top is free; never on top of the passage. */
export function passageBarAtTop(
  rect: { top: number; bottom: number } | null | undefined,
  viewportHeight: number,
): boolean {
  if (!rect) return false;
  return (
    rect.bottom > viewportHeight - PASSAGE_BAR_HEIGHT - 28 && rect.top > PASSAGE_BAR_HEIGHT + 70
  );
}
