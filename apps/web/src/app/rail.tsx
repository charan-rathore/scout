import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";

/** Below this width the sidebar is a menu that slides over the page; above it, a column beside it. Matches app.css. */
const NARROW = "(max-width: 980px)";
const KEY = "scout.sidebar";

const watchNarrow = (changed: () => void) => {
  const query = matchMedia(NARROW);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};

const startsShown = () => {
  try {
    return localStorage.getItem(KEY) !== "hidden";
  } catch {
    return true; // private mode
  }
};

/**
 * Whether the investigations sidebar is on screen. On a desktop the owner's choice is remembered on this device;
 * on a phone the menu always starts closed, and Escape closes it.
 */
export function useRail() {
  const narrow = useSyncExternalStore(watchNarrow, () => matchMedia(NARROW).matches, () => false);
  const [shown, setShown] = useState(startsShown);
  const [menu, setMenu] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const drawer = narrow && menu;

  useEffect(() => {
    if (!narrow) setMenu(false);
  }, [narrow]);
  useEffect(() => {
    if (!drawer) return;
    document.querySelector<HTMLElement>("#ws-rail button")?.focus();
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setMenu(false);
      toggleRef.current?.focus();
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [drawer]);

  return {
    open: narrow ? menu : shown,
    drawer,
    toggleRef,
    /** Closes the phone menu after a choice in it; a desktop sidebar stays where it is. */
    close: () => setMenu(false),
    toggle: () => {
      if (narrow) return setMenu((o) => !o);
      setShown(!shown);
      try {
        localStorage.setItem(KEY, shown ? "hidden" : "shown");
      } catch {
        /* private mode: the choice lasts for this visit */
      }
    },
  };
}

export function RailToggle({ open, toggle, buttonRef }: { open: boolean; toggle: () => void; buttonRef: RefObject<HTMLButtonElement | null> }) {
  return (
    <button type="button" ref={buttonRef} className="rail-toggle" onClick={toggle} aria-expanded={open} aria-controls="ws-rail"
      aria-label="Sidebar" title={open ? "Hide sidebar" : "Show sidebar"}>
      <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5.5h14M3 10h14M3 14.5h14" /></svg>
    </button>
  );
}
