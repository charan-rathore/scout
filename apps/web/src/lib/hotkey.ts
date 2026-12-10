import { useEffect, useRef, useState } from "react";

/**
 * One key to make Scout the place your voice goes. Press "/" (or ⌘K / Ctrl+K) anywhere in the app:
 * the ask box takes focus, so Wispr Flow's own dictation key (fn by default) types straight into
 * Scout. While the box has focus Scout says it is listening, in the page and in the tab title.
 * A web page cannot listen to Wispr Flow's key directly or add a macOS menu-bar item; this is the
 * honest version of "one key" that works today.
 */
export function useScoutHotkey(target: React.RefObject<HTMLTextAreaElement | null>, reveal?: () => void) {
  const [active, setActive] = useState(false);
  const revealRef = useRef(reveal);
  revealRef.current = reveal;
  useEffect(() => {
    const el = target.current;
    const typing = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      return !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    };
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const combo = (e.metaKey || e.ctrlKey) && k === "k";
      if (combo || (k === "/" && !typing(e))) {
        e.preventDefault();
        revealRef.current?.();
        requestAnimationFrame(() => {
          target.current?.focus({ preventScroll: true });
          target.current?.scrollIntoView({ block: "nearest" });
        });
      }
      if (k === "escape" && document.activeElement === target.current) target.current?.blur();
    };
    const on = () => setActive(true);
    const off = () => setActive(false);
    addEventListener("keydown", onKey);
    el?.addEventListener("focus", on);
    el?.addEventListener("blur", off);
    return () => {
      removeEventListener("keydown", onKey);
      el?.removeEventListener("focus", on);
      el?.removeEventListener("blur", off);
    };
  }, [target]);

  useEffect(() => {
    const base = document.title.replace(/^● /, "");
    document.title = active ? `● ${base}` : base;
    return () => void (document.title = base);
  }, [active]);
  return active;
}
