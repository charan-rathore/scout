import { useEffect, useRef } from "react";
import { springEasing } from "./motion";
import { play, type Sound } from "./sound";

/**
 * The landing page's feel, shared with the app: one spring easing for entrances, a soft tick under every
 * press, the bird's chirp, and cues for the moments that matter (research starts, results land, a profile
 * is confirmed). Sound stays opt-out through the same toggle as the landing page, and browsers keep it
 * silent until the first click or key.
 */

/** The bird says hello: a chirp and an open beak. Pass the element that holds the mark, or chirp every brand on the page. */
export function chirp(scope?: Element | null) {
  play("chirp");
  const birds = scope ? scope.querySelectorAll(".bird") : document.querySelectorAll(".brand .bird, .creative-brand .bird, .ws-brand .bird");
  for (const el of birds) {
    el.classList.remove("is-chirp");
    void (el as SVGElement).getBoundingClientRect();
    el.classList.add("is-chirp");
    setTimeout(() => el.classList.remove("is-chirp"), 700);
  }
}

const PRESSABLE = "button, a.btn, a[href].chip, [role='tab'], .rail-nav a, .creative-header nav a, .account-path, summary";

let installed = false;
/** Call once at startup. Sets `--spring` for CSS and, in the app, ticks softly under every press. */
export function installFeel({ ticks }: { ticks: boolean }) {
  if (installed || typeof document === "undefined") return;
  installed = true;
  document.documentElement.style.setProperty("--spring", springEasing(13, 0.62, 0.75));
  if (!ticks) return;
  addEventListener(
    "pointerdown",
    (e) => {
      const el = (e.target as Element | null)?.closest?.(PRESSABLE);
      if (!el || (el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true") return;
      if (el.closest(".sound-toggle")) return; // the toggle plays its own confirmation
      play("tick", 0.55);
    },
    { capture: true, passive: true },
  );
}

type CueValue = string | number | boolean | null | undefined;
type Cues = Partial<Record<string, Sound | Sound[]>>;

/**
 * Which sounds to play when a watched value changes. Nothing on the first value seen, nothing when the
 * scope (an investigation, a run, a call) changed, nothing when the value did not change.
 */
export function cueFor(before: { v: CueValue; scope?: string | null } | null, value: CueValue, cues: Cues, scope?: string | null): Sound[] {
  if (!before || before.scope !== scope || before.v === value || value === null || value === undefined) return [];
  const cue = cues[String(value)];
  return cue ? (Array.isArray(cue) ? cue : [cue]) : [];
}

/**
 * Plays a cue when `value` moves into one of `cues` from a different value. The first value seen is only
 * remembered, so reopening a finished investigation or a saved storyboard stays quiet. `scope` names what
 * the value belongs to: when it changes, the new value is remembered, not played.
 */
export function useCue(value: CueValue, cues: Cues, scope?: string | null) {
  const prev = useRef<{ v: CueValue; scope?: string | null } | null>(null);
  useEffect(() => {
    const list = cueFor(prev.current, value, cues, scope);
    prev.current = { v: value, scope };
    list.forEach((kind, i) => (i ? setTimeout(() => play(kind, 0.8), i * 180) : play(kind)));
    // cues is a literal at each call site; only the value and its scope drive it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, scope]);
}
