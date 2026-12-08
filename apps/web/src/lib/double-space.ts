/** Recognise two deliberate Space presses in a non-interactive workspace region. */
export function createDoubleSpaceShortcut(interval = 350) {
  let previous: number | undefined;
  return (event: KeyboardEvent, now: number, blocked: boolean): boolean => {
    const target = typeof Element !== "undefined" && event.target instanceof Element ? event.target : null;
    if (blocked || event.key !== " " || event.repeat || event.isComposing ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        target?.closest('input, textarea, select, button, a, [contenteditable], [role="button"]')) {
      previous = undefined;
      return false;
    }
    if (previous !== undefined && now - previous <= interval) {
      previous = undefined;
      return true;
    }
    previous = now;
    return false;
  };
}
