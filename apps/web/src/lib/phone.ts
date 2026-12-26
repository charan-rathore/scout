import { useSyncExternalStore } from "react";
import { showLang, type ShowLang } from "../landing/street-viz";

/** Phones get the tab bar and the account sheet; anything wider keeps the desktop navigation. */
const PHONE = "(max-width: 640px)";

const watchPhone = (changed: () => void) => {
  const query = matchMedia(PHONE);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};
export const usePhone = () => useSyncExternalStore(watchPhone, () => matchMedia(PHONE).matches, () => false);

/**
 * Read from the visual viewport, not from focus: the keyboard is what takes the room, and the bar must not move when
 * a field blurs under a finger, or the tap lands somewhere else. The scale keeps a pinch zoom from counting.
 */
const keyboardOpen = () => !!window.visualViewport && window.innerHeight - window.visualViewport.height * window.visualViewport.scale > 150;
const watchKeyboard = (changed: () => void) => {
  window.visualViewport?.addEventListener("resize", changed);
  return () => window.visualViewport?.removeEventListener("resize", changed);
};
export const useKeyboardOpen = () => useSyncExternalStore(watchKeyboard, keyboardOpen, () => false);

const watchLang = (changed: () => void) => {
  window.addEventListener("scout:lang", changed);
  return () => window.removeEventListener("scout:lang", changed);
};
/** The language the app already shows this owner (set from how they speak). */
export const useOwnerLang = (): ShowLang => useSyncExternalStore(watchLang, showLang, () => "en");
