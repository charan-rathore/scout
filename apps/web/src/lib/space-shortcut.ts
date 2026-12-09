export type SpaceMode = "single" | "double";

/**
 * Space as the voice key. "single" fires on one clean press, "double" needs two within the interval
 * (the safer fallback). It never fires from a field, button, link or dialog, with a modifier held,
 * on key repeat, or while an IME is composing, so typing and page scroll on a focused control are untouched.
 * Wispr Flow dictates while you hold its own key (fn by default); that is a different key, so it
 * does not trigger this. Wispr types its text into the focused field, which this guard ignores.
 */
export function createSpaceShortcut(mode: () => SpaceMode, interval = 350) {
  let previous: number | undefined;
  return (event: KeyboardEvent, now: number, blocked: boolean): boolean => {
    const target = typeof Element !== "undefined" && event.target instanceof Element ? event.target : null;
    if (blocked || event.key !== " " || event.repeat || event.isComposing ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        target?.closest('input, textarea, select, button, a, [contenteditable], [role="button"], [role="textbox"]')) {
      previous = undefined;
      return false;
    }
    if (mode() === "single") return true;
    if (previous !== undefined && now - previous <= interval) {
      previous = undefined;
      return true;
    }
    previous = now;
    return false;
  };
}
