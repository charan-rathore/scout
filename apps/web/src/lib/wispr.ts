/**
 * Wispr Flow bridge. The Wispr Flow desktop app (macOS) registers the `wispr-flow://` URL scheme with
 * `start-hands-free` and `stop-hands-free` (both in the app bundle's deeplink list). So when the owner taps Scout or
 * presses Space, Scout opens `start-hands-free` from that gesture, puts the cursor in a small inbox field, and Wispr
 * types the owner's words there when the turn ends. Scout's own recorder keeps running as the fallback: if no Wispr text
 * arrives in time, Scout uses its own transcript. Nothing breaks when Wispr isn't installed.
 *
 * Chrome asks once ("Open Wispr Flow?"); ticking "Always allow" makes it silent. Browsers only open an app link from a
 * recent tap or key press, so stopping from a timer may be refused: then the owner's next tap or Space release stops it.
 */

export const WISPR_START = "wispr-flow://start-hands-free";
export const WISPR_STOP = "wispr-flow://stop-hands-free";
/** How long Scout waits for Wispr's text after the turn ends before using its own transcript. */
export const WISPR_WAIT_MS = 1800;
const PREF = "scout.wispr";

/** Wispr Flow's deeplinks exist on its desktop app; offer the bridge on a Mac or Windows desktop browser only. */
export function wisprPossible(ua = typeof navigator === "undefined" ? "" : navigator.userAgent): boolean {
  return /Macintosh|Mac OS X|Windows NT/.test(ua) && !/iPhone|iPad|Android|Mobile/.test(ua);
}

/**
 * On by default on a Mac or Windows desktop: the owner asked for Wispr Flow to start whenever Scout listens. The browser
 * asks once ("Open Wispr Flow?"); ticking "Always allow" there makes it silent for good. The owner can switch it off.
 */
export function wisprPreferred(): boolean {
  try {
    const v = localStorage.getItem(PREF);
    return v === null ? wisprPossible() : v === "on";
  } catch {
    return wisprPossible();
  }
}
export function setWisprPreferred(on: boolean) {
  try { localStorage.setItem(PREF, on ? "on" : "off"); } catch { /* private mode: keep it for this visit only */ }
}

/** Open an app link without leaving the page: a hidden iframe, so a missing app is silent instead of an error page. */
export function openAppLink(url: string, doc: Document = document) {
  const frame = doc.createElement("iframe");
  frame.style.display = "none";
  frame.setAttribute("aria-hidden", "true");
  frame.src = url;
  doc.body.append(frame);
  setTimeout(() => frame.remove(), 1500);
}

/**
 * Pick the owner's words for a finished turn: Wispr's text when it arrived, otherwise Scout's own transcript.
 * Pure, so the choice is tested.
 */
export function pickTranscript(wispr: string, own: string): { text: string; from: "wispr" | "scout" } {
  const w = wispr.trim();
  return w ? { text: w, from: "wispr" } : { text: own.trim(), from: "scout" };
}
