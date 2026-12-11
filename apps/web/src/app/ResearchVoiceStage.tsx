import { useEffect, useRef, type DragEventHandler, type ReactNode, type RefObject } from "react";
import { VOICE_LANGS, isVoiceLang, type VoiceLang } from "../lib/voice-text";
import { chirp } from "../lib/feel";
import { ScoutMic } from "./ScoutMic";
import { ListeningScene } from "./ListeningScene";
import { GaliBackdrop } from "./GaliBackdrop";
import "../styles/voice-scene.css";

export default function ResearchVoiceStage({
  active, phase, heard = "", wispr, status, reply, error, available, busy, language, onLanguage, onStart, onCaptureTalk, onEnd,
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
  /** Capture the reel being watched (a frame, its title and a copied link), then listen. */
  onCaptureTalk?: () => void;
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
          <h1 id="voice-stage-title">Scout se baat kariye</h1>
          <p id="voice-stage-direction" className="voice-direction">
            Is hafte kya bechna hai, ya koi ad jo pasand aaya, bas bata dijiye. Hindi, Hinglish ya English.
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
      {!active && available && !busy && (
        <div className="voice-ways" role="group" aria-label="Two ways to talk to Scout">
          {/* two ways in, side by side: hold the long key and talk like a walkie-talkie, or tap and let Scout ask */}
          <button type="button" className="voice-way is-hold" onClick={onStart} data-space-ok>
            <span className="voice-spacebar" aria-hidden="true"><span>Space</span></span>
            <span className="voice-way-text">
              <b>Space dabaaye rakhiye, bolte rahiye</b>
              <small>Chhodte hi Scout sunke kaam pe lag jaata hai</small>
            </span>
          </button>
          <span className="voice-ways-or" aria-hidden="true">ya</span>
          <button type="button" className="voice-way is-tap" onClick={onStart} data-space-ok>
            <span className="voice-tap" aria-hidden="true"><svg viewBox="0 0 32 32"><circle cx="16" cy="12" r="6" /><circle cx="16" cy="12" r="11" /><path d="M14 13v12l-3-3M14 25h7l3-6v-4a2 2 0 0 0-4 0" /></svg></span>
            <span className="voice-way-text">
              <b>Ya Scout ko ek tap kariye</b>
              <small>Woh khud poochhega, aap bas jawab dijiye</small>
            </span>
          </button>
        </div>
      )}
      {!active && available && !busy && (
        <button type="button" className="voice-phone-talk" onClick={onStart}>
          <span aria-hidden="true" className="voice-phone-dot" /> Bolne ke liye tap kariye
        </button>
      )}
      {!active && available && !busy && onCaptureTalk && (
        <button type="button" className="voice-capture" onClick={onCaptureTalk} data-space-ok>
          <svg viewBox="0 0 20 20" aria-hidden="true"><rect x="2" y="4" width="16" height="11" rx="2" /><path d="M7 18h6M10 15v3" /></svg>
          Reel dekh rahe hain? Screen dikha ke poochhiye
        </button>
      )}
      <p className="voice-status" role="status">{status}</p>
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
          {wispr.on && !active && <small className="wispr-tip">Browser asks once: tick “Always allow”, then click Open Wispr Flow.</small>}
        </label>
      )}
      {active && wispr?.on && (
        <textarea ref={inbox} className="wispr-inbox" data-space-ok aria-label="Wispr Flow types your words here"
          onInput={(e) => wispr.onText(e.currentTarget.value)}
          // A tap on Scout or a button moves focus; Wispr types into whatever is focused, so keep the cursor here.
          onBlur={(e) => { const box = e.currentTarget; setTimeout(() => { const a = document.activeElement; if (box.isConnected && !(a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement || a instanceof HTMLSelectElement)) box.focus({ preventScroll: true }); }, 0); }} />
      )}
      {sourceMode}
    </section>
  );
}
