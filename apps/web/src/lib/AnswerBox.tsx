import { useId, useState } from "react";
import { useVoiceInput } from "./voice";
import type { VoiceLang } from "./voice-text";

/**
 * Wherever Scout asks the owner something, they can answer by typing or by speaking: one field, a mic beside it and a
 * send button. The mic uses the shared ear (the browser's recogniser, Scout's recorder, or offline Vosk), and what is
 * heard is written into the field as it is said, so the owner sees it and can fix a word before sending.
 */
export function AnswerBox({ label, placeholder, onAnswer, busy = false, lang = "hi-IN", send = "Send" }: {
  label: string;
  placeholder: string;
  onAnswer: (text: string) => void;
  busy?: boolean;
  lang?: VoiceLang;
  send?: string;
}) {
  const id = useId();
  const [text, setText] = useState("");
  const ear = useVoiceInput({
    lang,
    onInterim: (t) => setText(t),
    onFinal: (t, final) => { setText(t); if (final && t.trim().length >= 2) onAnswer(t.trim()); },
  });
  const live = ear.listening || ear.pending;
  return (
    <form className="answer-box" onSubmit={(e) => { e.preventDefault(); if (text.trim().length >= 2 && !busy) onAnswer(text.trim()); }}>
      <label htmlFor={id} className="answer-box-label">{label}</label>
      <div className={`answer-box-row${live ? " is-live" : ""}`}>
        <input id={id} value={text} onChange={(e) => setText(e.target.value)} placeholder={live ? "Listening…" : placeholder} autoComplete="off" enterKeyHint="send" disabled={busy} />
        <button type="button" className="answer-box-mic" aria-pressed={live} aria-label={live ? "Stop listening" : "Answer by voice"} disabled={busy}
          onClick={() => (live ? ear.stop() : ear.start())}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><rect x="7" y="2.5" width="6" height="10" rx="3" /><path d="M4.5 9.5a5.5 5.5 0 0 0 11 0M10 15v2.5" /></svg>
        </button>
        <button type="submit" className="btn btn-primary answer-box-send" disabled={busy || text.trim().length < 2}>{busy ? "…" : send}</button>
      </div>
      {ear.error && <p className="answer-box-note" role="status">{ear.error}</p>}
    </form>
  );
}
