/**
 * Tapping Scout on another page asks for a call on the talk screen. Pages are separate full loads, so the ask travels in
 * session storage and is taken once: a refresh, Back, a shared link or a restored tab finds nothing.
 */
const KEY = "scout.call";
/** An ask that never reached the talk screen (a sign-in page in between, a load the owner stopped) goes stale. */
const FRESH_MS = 30_000;

type Click = { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean };

export function askForCall(click: Click) {
  // a new tab or window is not this tap: it opens ready, and waits to be asked
  if (click.button !== 0 || click.metaKey || click.ctrlKey || click.shiftKey || click.altKey) return;
  try { sessionStorage.setItem(KEY, String(Date.now())); } catch { /* storage off: the talk screen opens ready */ }
}

export function takeCallIntent(now = Date.now()): boolean {
  try {
    const at = Number(sessionStorage.getItem(KEY));
    sessionStorage.removeItem(KEY);
    return at > 0 && now - at < FRESH_MS;
  } catch {
    return false;
  }
}
