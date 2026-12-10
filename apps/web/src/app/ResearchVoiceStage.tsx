import { useEffect, useRef, type DragEventHandler, type ReactNode, type RefObject } from "react";
import { VOICE_LANGS, isVoiceLang, type VoiceLang } from "../lib/voice-text";
import { chirp } from "../lib/feel";
import { ScoutMic } from "./ScoutMic";

export default function ResearchVoiceStage({
  active, phase, status, reply, error, available, busy, language, onLanguage, onStart, onEnd,
  onKeyboard, orb, sourceMode, dropping, onDragOver, onDragLeave, onDrop,
}: {
  active?: boolean;
  phase?: "connecting" | "listening" | "thinking" | "speaking";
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
  useEffect(() => {
    if (active) endButton.current?.focus({ preventScroll: true });
  }, [active]);

  return (
    <section className={`voice-stage${dropping ? " is-drop" : ""}`} aria-labelledby="voice-stage-title"
      onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop}>
      {active ? <h1 id="voice-stage-title" className="sr-only">Research with Scout</h1> : (
        <div className="voice-stage-intro">
          <h1 id="voice-stage-title">Tell Scout about your ad idea</h1>
          <p id="voice-stage-direction" className="voice-direction">
            Describe an ad you liked or the kind of ad you want to create. Share the style, tone, or message you have in mind.
          </p>
        </div>
      )}
      {active ? (
        <div className="scout-voice-orb" ref={orb} data-phase={phase} aria-hidden="true">
          <div className="scout-voice-orb-core"><span /></div>
        </div>
      ) : (
        <ScoutMic listening={false} disabled={!available || busy} label="Start voice research" describedBy="voice-stage-direction"
          onToggle={(event) => { chirp(event.currentTarget); onStart(); }} />
      )}
      <p className="voice-status" role="status">{status}</p>
      {active && phase === "listening" && !reply && (
        <p className="voice-direction">Tell Scout what you liked about an ad or what you want to make.</p>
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
      {sourceMode}
    </section>
  );
}
