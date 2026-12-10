import { useEffect, useRef, type RefObject } from "react";
import { Bird } from "../landing/Bird";
import { VoiceHalo } from "./VoiceHalo";
import "../styles/voice-scene.css";

export type ScenePhase = "connecting" | "listening" | "thinking" | "speaking";

const MAX_FLYING = 14;
const STAGE = 340;

/** Words that are new since the last transcript, so each spoken word flies in once. Pure, so it is testable. */
export function newWords(before: string, after: string): string[] {
  const a = before.trim().split(/\s+/).filter(Boolean);
  const b = after.trim().split(/\s+/).filter(Boolean);
  let same = 0;
  while (same < a.length && same < b.length && a[same] === b[same]) same++;
  // The recogniser often rewrites the last word as it hears more ("pa" → "paneer"): only the changed tail flies.
  return b.slice(same);
}

/**
 * Scout listening. The bird stands in the middle; each word the owner says appears at the edge as it is transcribed
 * and drifts into Scout, so the owner sees their voice arriving. Thinking: three haldi dots circle the bird.
 * Speaking: arcs leave the beak. Transforms and opacity only; nothing animates layout.
 */
export function ListeningScene({ phase, heard, stageRef }: {
  phase: ScenePhase;
  heard: string;
  /** Receives `--level` (0..1) from the recorder's meter. */
  stageRef: RefObject<HTMLDivElement | null>;
}) {
  const flock = useRef<HTMLDivElement>(null);
  const level = useRef(0); // the halo measures the voice and writes it here; the bird lifts its head with it
  const last = useRef("");
  const still = useRef(false);
  useEffect(() => { still.current = matchMedia("(prefers-reduced-motion: reduce)").matches; }, []);

  useEffect(() => {
    const host = flock.current;
    const fresh = newWords(last.current, heard);
    last.current = heard;
    if (!host || still.current || phase !== "listening") return;
    fresh.slice(-4).forEach((word, i) => {
      while (host.childElementCount >= MAX_FLYING) host.firstElementChild?.remove();
      const el = document.createElement("span");
      el.className = "scene-word";
      el.textContent = word;
      // Words arrive from the upper half and the sides, never from under the caption.
      const angle = (-160 + Math.random() * 140) * (Math.PI / 180);
      const r = STAGE / 2 - 8;
      el.style.setProperty("--from-x", `${Math.cos(angle) * r}px`);
      el.style.setProperty("--from-y", `${Math.sin(angle) * r}px`);
      el.style.setProperty("--tilt", `${(Math.random() - 0.5) * 18}deg`);
      el.style.animationDelay = `${i * 90}ms`;
      el.addEventListener("animationend", () => el.remove(), { once: true });
      host.append(el);
    });
  }, [heard, phase]);

  useEffect(() => {
    if (phase !== "listening") last.current = "";
  }, [phase]);

  const words = heard.trim().split(/\s+/).filter(Boolean);
  const tail = words.slice(-14);
  return (
    <div className="listening-scene" data-phase={phase}>
      <div className="scene-stage" ref={stageRef} style={{ width: STAGE, height: STAGE }} aria-hidden="true">
        <VoiceHalo active={phase === "listening"} size={STAGE} innerRadius={96} levelRef={level} />
        <div className="scene-flock" ref={flock} />
        <div className="scene-think"><i /><i /><i /></div>
        <div className="scene-speak"><i /><i /><i /></div>
        <div className="scene-bird">
          <Bird size={156} tile={false} follow pose={phase === "thinking" ? "sit" : "stand"} voice={level} />
        </div>
      </div>
      <p className="scene-caption" aria-live="polite">
        {tail.length ? tail.map((w, i) => <span key={`${i}-${w}`} className={i === tail.length - 1 && phase === "listening" ? "is-new" : undefined}>{w} </span>)
          : <span className="scene-caption-hint">{phase === "listening" ? "Bolte rahiye… I'm listening" : " "}</span>}
      </p>
    </div>
  );
}
