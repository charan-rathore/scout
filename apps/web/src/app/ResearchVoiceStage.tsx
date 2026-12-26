import type { DragEventHandler, ReactNode, RefObject } from "react";
import { VOICE_LANGS, isVoiceLang, type VoiceLang } from "../lib/voice-text";
import type { ShowLang } from "../landing/street-viz";
import { chirp } from "../lib/feel";
import { ScoutMic } from "./ScoutMic";
import { GaliBackdrop } from "./GaliBackdrop";
import "../styles/voice-scene.css";
import "../styles/talk.css";

/** The talk screen before a thread: Scout to tap, or the greeting over the text box once the owner chooses to type. */
export default function ResearchVoiceStage({
  lang, status, error, available, busy, language, onLanguage, onStart, onCaptureTalk, onKeyboard, typing, past, aside,
  sourceMode, dropping, onDragOver, onDragLeave, onDrop,
}: {
  lang: ShowLang;
  status: string;
  error?: string | null;
  available: boolean;
  busy: boolean;
  language: VoiceLang;
  onLanguage: (language: VoiceLang) => void;
  onStart: () => void;
  /** Capture the reel being watched (a frame, its title and a copied link), then listen. */
  onCaptureTalk?: () => void;
  /** Opens the text box, or goes back to Scout. */
  onKeyboard: () => void;
  typing?: boolean;
  /** Opens the past searches, where the header has no sidebar button. */
  past?: { open: boolean; toggle: () => void; ref: RefObject<HTMLButtonElement | null> };
  aside?: ReactNode;
  sourceMode?: ReactNode;
  dropping?: boolean;
  onDragOver?: DragEventHandler<HTMLElement>;
  onDragLeave?: DragEventHandler<HTMLElement>;
  onDrop?: DragEventHandler<HTMLElement>;
}) {
  const t = (en: string, hi: string) => (lang === "hi" ? hi : en);
  const section = {
    className: `talk${dropping ? " is-drop" : ""}${typing ? " is-typing" : ""}`,
    lang, "aria-labelledby": "talk-title", onDragOver, onDragLeave, onDrop,
  };
  if (typing) {
    return (
      <section {...section}>
        <h1 id="talk-title" className="talk-chat-title">{t("Type to Scout", "Scout को लिखिए")}</h1>
        <button type="button" className="text-link talk-back" onClick={onKeyboard}>{t("Back to Scout", "Scout पर वापस")}</button>
        <p className="talk-card">{t("Tell me what you want to sell, or an ad you liked.", "बताइए क्या बेचना है, या कोई विज्ञापन जो पसंद आया।")}</p>
        {sourceMode}
      </section>
    );
  }
  const label = VOICE_LANGS.find((l) => l.code === language)?.label;
  return (
    <section {...section}>
      <GaliBackdrop phase="idle" />
      <div className="talk-intro">
        <h1 id="talk-title">{t("What will you sell this week?", "इस हफ़्ते क्या बेचना है?")}</h1>
        <p id="talk-direction">{t("Just say it, in any language.", "किसी भी भाषा में बस बोलिए।")}</p>
        {past && (
          <button type="button" ref={past.ref} className="talk-past" onClick={past.toggle} aria-expanded={past.open} aria-controls="ws-rail">
            {t("Past searches", "पुरानी खोजें")}
          </button>
        )}
      </div>
      <div className="talk-zone">
        {/* Scout himself is the way in: a soft halo and a speech bubble pointing at him, no separate "talk" button. */}
        {available && !busy && (
          <button type="button" className="talk-tip" tabIndex={-1} aria-hidden="true" onClick={onStart} data-space-ok>
            {t("Tap me and speak", "मुझे टैप करके बोलिए")} <small>{t("or hold", "या दबाए रखें")} <kbd>Space</kbd></small>
          </button>
        )}
        <ScoutMic listening={false} disabled={!available || busy} label="Start voice research" describedBy="talk-direction"
          onToggle={(event) => { chirp(event.currentTarget); onStart(); }} />
        <p className="talk-status" role="status">{status}</p>
        {error && <p className="voice-note voice-note-error" role="alert">{error}</p>}
        <div className="talk-ways">
          <button type="button" className="talk-way" onClick={onKeyboard}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><rect x="2" y="5" width="16" height="10" rx="2" /><path d="M5 8h.01M8 8h.01M11 8h.01M14 8h.01M7 12h6" /></svg>
            <span>{t("Type instead", "लिखकर बताइए")}</span>
          </button>
          {available && !busy && onCaptureTalk && (
            <button type="button" className="talk-way" onClick={onCaptureTalk} data-space-ok>
              <svg viewBox="0 0 20 20" aria-hidden="true"><rect x="2" y="4" width="16" height="11" rx="2" /><path d="M7 18h6M10 15v3" /></svg>
              <span>{t("Show a reel", "रील दिखाइए")}</span>
            </button>
          )}
        </div>
        <label className="talk-lang">
          <span aria-hidden="true">{label} · <u>{t("change", "बदलें")}</u></span>
          <select aria-label="Speech language" value={language} disabled={busy}
            onChange={(event) => { if (isVoiceLang(event.target.value)) onLanguage(event.target.value); }}>
            {VOICE_LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
          </select>
        </label>
        {sourceMode}
      </div>
      {aside}
    </section>
  );
}
