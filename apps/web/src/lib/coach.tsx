import { useEffect, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Bird } from "../landing/Bird";
import { speakSmart, stopSpeaking } from "./voice";
import "../styles/coach.css";

/**
 * Scout points at the real control and says the next step: a ring around the button, a line beside it in the owner's
 * language, spoken aloud. The step moves on when the owner presses the ringed control itself, or "Next". It never blocks
 * the page: everything outside the ring stays clickable, and Esc or "Skip" ends it.
 * Each guide plays once per browser (`id`), so a returning owner isn't walked through it again.
 */
export interface CoachStep {
  /** CSS selector for the control to ring. A step whose control isn't on the page is skipped. */
  sel: string;
  say: { en: string; hi: string };
}

const seenKey = (id: string) => `scout.coach.${id}`;
export const coachSeen = (id: string) => {
  try { return localStorage.getItem(seenKey(id)) === "1"; } catch { return false; }
};
const markSeen = (id: string) => {
  try { localStorage.setItem(seenKey(id), "1"); } catch { /* private mode: it may show again */ }
};

export function Coach({ id, steps, lang, onDone, voice = true, inline = false }: {
  id: string; steps: CoachStep[]; lang: "en" | "hi"; onDone?: () => void; voice?: boolean;
  /** Sits in the page where it is placed, and its bird is the way home. The page styles the ring on `.is-coached`. */
  inline?: boolean;
}) {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  // Closed by its own buttons whatever the page does: a page that passed no onDone kept the coach on screen for good
  // (sign-in on a phone: "Skip" and "Got it" did nothing and covered the email field).
  const [closed, setClosed] = useState(false);
  const step = closed ? undefined : steps[i];

  const end = () => {
    setClosed(true);
    markSeen(id);
    stopSpeaking();
    onDone?.();
  };
  const next = () => (i + 1 < steps.length ? setI(i + 1) : end());

  // find the control, bring it into view, follow it as the page moves
  useLayoutEffect(() => {
    if (!step) return;
    const el = document.querySelector<HTMLElement>(step.sel);
    if (!el) {
      next();
      return;
    }
    if (!inline) el.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    let raf = 0;
    const follow = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setRect(el.getBoundingClientRect()));
    };
    follow();
    addEventListener("scroll", follow, { passive: true });
    addEventListener("resize", follow);
    const t = setTimeout(follow, 450); // after the smooth scroll settles
    // content above can still grow (a photo loads, a card opens) without any scroll: re-measure a few times a second
    const tick = setInterval(follow, 250);
    // pressing the ringed control is the natural "next"
    const onPress = () => setTimeout(next, 0);
    el.addEventListener("click", onPress);
    el.classList.add("is-coached");
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t);
      clearInterval(tick);
      removeEventListener("scroll", follow);
      removeEventListener("resize", follow);
      el.removeEventListener("click", onPress);
      el.classList.remove("is-coached");
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i, step?.sel]);

  useEffect(() => {
    if (!step || !voice) return;
    void speakSmart(step.say[lang], lang === "hi" ? "hi-IN" : "en-IN", true).catch(() => {});
    return () => stopSpeaking();
  }, [i, lang, step, voice]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && end();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!step) return null;
  const line = <>
    <p lang={lang}>{step.say[lang]}</p>
    <div className="coach-foot">
      <span className="coach-n num">{i + 1}/{steps.length}</span>
      <button type="button" className="coach-skip" onClick={end}>{lang === "hi" ? "रहने दीजिए" : "Skip"}</button>
      <button type="button" className="coach-next" onClick={next}>{i + 1 < steps.length ? (lang === "hi" ? "आगे" : "Next") : lang === "hi" ? "ठीक है" : "Got it"}</button>
    </div>
  </>;
  if (inline) {
    return <div className="coach-inline" role="group" aria-live="polite" aria-label="Scout's guide">
      <a className="coach-bird" href="/" aria-label="Scout home"><Bird size={36} tile={false} pose="stand" /></a>
      {line}
    </div>;
  }
  if (!rect) return null;
  const pad = 8;
  // the line sits below the control, or above it when the control is low on the screen
  const below = rect.bottom + 180 < innerHeight;
  const left = Math.max(12, Math.min(innerWidth - 332, rect.left + rect.width / 2 - 160));
  return createPortal(
    <div className="coach" role="dialog" aria-live="polite" aria-label="Scout's guide">
      <div className="coach-ring" style={{ left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }} aria-hidden="true" />
      <div className={`coach-say ${below ? "is-below" : "is-above"}`} style={{ left, ...(below ? { top: rect.bottom + pad + 14 } : { bottom: innerHeight - rect.top + pad + 14 }) }}>
        <span className="coach-bird" aria-hidden="true"><Bird size={36} tile={false} pose="stand" /></span>
        {line}
      </div>
    </div>,
    document.body,
  );
}
