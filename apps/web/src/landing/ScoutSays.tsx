import type { Turn } from "../lib/turn-clock";
import { useEffect, useRef, useState, type Ref } from "react";
import { prefetchSpeech, speakSmart, stopSpeaking, whenSpeechIdle } from "../lib/voice";
import { Bird } from "./Bird";

/** The first two sentences: what the owner needs at a glance. The rest waits until they ask. */
export function summaryOf(text: string): { short: string; rest: boolean } {
  const parts = text.replace(/\s+/g, " ").trim().split(/(?<=[.!?।])\s+/);
  return { short: parts.slice(0, 2).join(" "), rest: parts.length > 2 };
}

/** The first sentence, then the rest: prepare at most one following clip during playback. */
export function inTwoParts(text: string): string[] {
  const [first = "", ...rest] = text.split(/(?<=[.!?।])\s+/);
  return rest.length ? [first, rest.join(" ")] : [first];
}

/** Long enough to see the answer arrive, short enough that it feels like Scout telling you. */
export const AUTO_SPEAK_MS = 200;

/** A spoken search gets a spoken answer. Typed searches wait for play. Stop, replay: the button or Space. */
export function ScoutSays({ text, replay, cardRef, auto = false, turn }: { turn?: Turn; text: string; auto?: boolean; replay?: boolean; cardRef?: Ref<HTMLDivElement> }) {
  const [audible, setAudible] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [open, setOpen] = useState(false);
  const { short, rest } = summaryOf(text);
  const said = useRef(false);
  const parts = inTwoParts(text);
  const sayFrom = (i: number) => {
    turn?.("tts");
    void speakSmart(parts[i]!, "hi-IN", true, (playedToEnd) => {
      if (playedToEnd && i + 1 < parts.length) sayFrom(i + 1);
      else setSpeaking(false);
    }, { turn, start: () => { turn?.("audio"); setAudible(true); }, stop: () => setAudible(false) }).catch(() => setSpeaking(false));
    if (parts[i + 1]) prefetchSpeech(parts[i + 1]!, "hi-IN");
  };
  const play = () => {
    said.current = true;
    setSpeaking(true);
    sayFrom(0);
  };
  const toggle = () => {
    if (speaking) {
      turn?.("interrupt");
      stopSpeaking();
      turn?.("stopped");
      return setSpeaking(false);
    }
    play();
  };
  useEffect(() => {
    if (!text || !auto) return;
    return speakAfterABeat(play);
  }, [text, auto]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.closest("input, textarea, select, [contenteditable='true']") || t.closest("button, a"))) return;
      e.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  useEffect(() => () => stopSpeaking(), []);
  return (
    <div className={`sc-says${audible ? " is-speaking" : said.current ? "" : " is-nudge"}`} ref={cardRef} tabIndex={-1}>
      <Bird size={52} tile={false} pose={audible ? "stand" : "sit"} />
      <p className="sc-says-text" lang="hi">
        {replay && <span className="sc-says-mode" lang="en">Sample shop, replay</span>}
        {open ? text : short}
        {rest && (
          <button type="button" className="sc-says-more" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            {open ? "Kam dikhaiye" : "Aur bataiye"}
          </button>
        )}
      </p>
      <button type="button" className="btn btn-primary sc-says-btn" onClick={toggle} aria-pressed={speaking}>
        {speaking ? "Stop" : "Hear Scout"} <kbd>Space</kbd>
      </button>
    </div>
  );
}

/**
 * Run `play` shortly, once any line Scout is still saying has ended. A click or a key press first means the owner is
 * doing something else (typing, talking to Scout), so it stays quiet. Returns a cancel function.
 */
export function speakAfterABeat(play: () => void): () => void {
  let cancelIdle = () => {};
  const cancel = () => {
    clearTimeout(timer);
    cancelIdle();
    window.removeEventListener("click", cancel, true);
    window.removeEventListener("keydown", cancel, true);
  };
  const timer = setTimeout(() => { cancelIdle = whenSpeechIdle(() => { cancel(); play(); }); }, AUTO_SPEAK_MS);
  window.addEventListener("click", cancel, true);
  window.addEventListener("keydown", cancel, true);
  return cancel;
}
