import { useEffect, useRef, type DragEventHandler, type ReactNode, type RefObject } from "react";
import { VOICE_LANGS, isVoiceLang, type VoiceLang } from "../lib/voice-text";
import { chirp } from "../lib/feel";
import { ScoutMic } from "./ScoutMic";
import { ListeningScene } from "./ListeningScene";
import { GaliBackdrop } from "./GaliBackdrop";
import "../styles/voice-scene.css";

export default function ResearchVoiceStage({
  active, phase, heard = "", wispr, status, reply, error, available, busy, language, onLanguage, onStart, onEnd,
  onKeyboard, orb, sourceMode, dropping, onDragOver, onDragLeave, onDrop,
}: {
  active?: boolean;
  phase?: "connecting" | "listening" | "thinking" | "speaking";
  /** What the owner has said so far this turn, live. */
  heard?: string;
  /** Wispr Flow beside Scout (desktop): the switch, and the inbox field Wispr types into. */
  wispr?: { on: boolean; waiting: boolean; onToggle: (on: boolean) => void; onText: (text: string) => void };
  status: string;
  reply?: string;
  error?: string | null;
  available: boolean;
  busy: boolean;
  language: VoiceLang;
  onLanguage: (languageIgnore: VoiceLang) => void;
  onStart: () => void;
  onEnd: () => void;
  onKeyboard: () => void;
  orb: RefObject<HTMLDivElement | null>;
  sourceMode?: ReactNode;
  dropping?: boolean;
  onDragOver?: DragEventHandler<HTMLElement>;
  onDragLeave?: DragEventHandler<HTMLElement>;
  onDrop?: DragEventHandler<HTMLElement>;
}) {
  const endButton = useRef<HTMLButtonElement>(null);
  const inbox = useRef<HTMLTextAreaElement>(null);
  // While Scout listens with Wispr Flow, the cursor waits in the inbox so Wispr's text lands there; otherwise on End voice.
  useEffect(() => {
    if (!active) return;
    if (wispr?.on && inbox.current) {
      inbox.current.value = "";
      inbox.current.focus({ preventScroll: true });
    } else endButton.current?.focus({ preventScroll: true });
  }, [active, wispr?.on]);

  return (
    <section className={`voice-stage${dropping ? " is-drop" : ""}`} aria-labelledby="voice-stage-title"
      onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop}>
      {active ? <h1 id="voice-stage-title" className="sr-only">Research with Scout</h1> : (
        <div className="voice-stage-intro">
          <h1 id="voice-stage-title">Which reel do you want?</h1>
          <p id="voice-stage-direction" className="voice-direction">
            Tap Scout and just say it. Describe your own idea, or an ad you saw and liked.
          </p>
        </div>
      )}
      <GaliBackdrop phase={active ? phase ?? "listening" : "idle"} />
      {active ? (
        <ListeningScene phase={phase ?? "listening"} heard={heard} stageRef={orb} />
      ) : (
        <ScoutMic listening={false} disabled={!available || busy} label="Start voice research" describedBy="voice-stage-direction"
          onToggle={(event) => { chirp(event.currentTarget); onStart(); }} />
      )}
      <p className="voice-status" role="status">{status}</p>
      {!active && (
        <ul className="voice-examples" aria-label="Things you can say">
          <li lang="hi-Latn">“Mujhe apni dukaan ki ek reel banani hai.”</li>
          <li lang="hi-Latn">“Maine ye reel dekhi thi, mujhe pasand aayi. Aisi hi ek banani hai.”</li>
        </ul>
      )}
      {active && phase === "listening" && !reply && !heard && (
        <p className="voice-direction">Say hi, or tell Scout what you want to sell this week.</p>
      )}
      {reply && <p className="voice-reply">{reply}</p>}
      {error && <p className="voice-note voice-note-error" role="alert">{error}</p>}
      <div className="voice-stage-actions">
        {active && <button className="btn btn-quiet" type="button" ref={endButton} data-space-ok onClick={onEnd}>End voice</button>}
        <button className="text-link" type="button" onClick={onKeyboard}>Type instead</button>
        {!active && (
          <select aria-label="Speech language" value={language} disabled={busy}
            onChange={(event) => { if (isVoiceLang(event.target.value)) onLanguage(event.target.value); }}>
            {VOICE_LANGS.map(({ code, label }) => <option key={code} value={code}>{label}</option>)}
          </select>
        )}
      </div>
      {wispr && (
        <label className="wispr-switch">
          <input type="checkbox" checked={wispr.on} disabled={active} onChange={(e) => wispr.onToggle(e.target.checked)} />
          <span>Start Wispr Flow with Scout</span>
        </label>
      )}
      {active && wispr?.on && (
        <textarea ref={inbox} className="wispr-inbox" data-space-ok aria-label="Wispr Flow types your words here"
          onInput={(e) => wispr.onText(e.currentTarget.value)} />
      )}
      {sourceMode}
    </section>
  );
}
