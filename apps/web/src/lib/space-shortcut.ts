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
        (!target?.closest(SPACE_OK) && target?.closest('input, textarea, select, button, a, [contenteditable], [role="button"], [role="textbox"]'))) {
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

/** True when a Space press here belongs to the page, not to a field, button, link or an IME. */
export function spaceIsOurs(event: KeyboardEvent): boolean {
  const target = typeof Element !== "undefined" && event.target instanceof Element ? event.target : null;
  return event.key === " " && !event.isComposing && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey &&
    (!!target?.closest(SPACE_OK) || !target?.closest('input, textarea, select, button, a, [contenteditable], [role="button"], [role="textbox"]'));
}

/**
 * Scout's own voice controls (the bird, "End voice") keep Space as the voice key. Without this, starting a session moves
 * focus onto a button, the browser turns the next Space into a click on it, and double Space ends the session it just
 * started. Mark such controls with `data-space-ok`.
 */
export const SPACE_OK = "[data-space-ok]";

/**
 * Hold Space to talk, the way Wispr Flow's key works: holding it past `holdMs` starts listening, and letting go
 * finishes the turn, however long the pauses in between. A quick press is a tap (`onTap`), so the old single or
 * double press still toggles the mic. Returns key handlers that take the event's time, so it is testable.
 */
export function createSpaceHold(o: { holdMs?: number; onHoldStart: () => void; onHoldEnd: () => void; onTap: (now: number) => void }) {
  const holdMs = o.holdMs ?? 280;
  let downAt: number | undefined;
  let holding = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    down(event: KeyboardEvent, now: number, blocked: boolean) {
      // A press stays ours until release, even if starting to listen moved focus onto a button it would click.
      if (downAt !== undefined && event.key === " ") {
        event.preventDefault();
        return true;
      }
      if (blocked || !spaceIsOurs(event)) return false;
      event.preventDefault(); // Space would otherwise scroll the page
      if (event.repeat) return true;
      downAt = now;
      timer = setTimeout(() => { holding = true; o.onHoldStart(); }, holdMs);
      return true;
    },
    up(event: KeyboardEvent, now: number) {
      if (event.key !== " " || downAt === undefined) return false;
      event.preventDefault();
      clearTimeout(timer);
      const wasHolding = holding;
      holding = false;
      downAt = undefined;
      if (wasHolding) o.onHoldEnd();
      else o.onTap(now);
      return true;
    },
    /** Window lost focus mid-hold: end the turn as if Space were released. */
    cancel() {
      clearTimeout(timer);
      if (holding) o.onHoldEnd();
      holding = false;
      downAt = undefined;
    },
  };
}

/**
 * Wire hold-Space-to-talk to the window for as long as the calling component is mounted. The handlers are read
 * through a ref, so callers pass fresh closures on every render without re-binding the keys.
 */
export function bindSpaceHold(handlers: { current: { onHoldStart: () => void; onHoldEnd: () => void; onTap: (now: number) => void } }) {
  const space = createSpaceHold({
    onHoldStart: () => handlers.current.onHoldStart(),
    onHoldEnd: () => handlers.current.onHoldEnd(),
    onTap: (now) => handlers.current.onTap(now),
  });
  const blocked = () => document.hidden || !!document.querySelector('[role="dialog"][aria-modal="true"], dialog[open]');
  const down = (e: KeyboardEvent) => { space.down(e, performance.now(), blocked()); };
  const up = (e: KeyboardEvent) => { space.up(e, performance.now()); };
  const lost = () => space.cancel();
  window.addEventListener("keydown", down);
  window.addEventListener("keyup", up);
  window.addEventListener("blur", lost);
  return () => {
    window.removeEventListener("keydown", down);
    window.removeEventListener("keyup", up);
    window.removeEventListener("blur", lost);
  };
}
