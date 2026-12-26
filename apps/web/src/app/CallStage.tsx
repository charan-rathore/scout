import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { CallView } from "../lib/realtime";
import type { ShowLang } from "../landing/street-viz";
import { ScoutDisc } from "./ScoutDisc";
import { GaliBackdrop } from "./GaliBackdrop";
import "../styles/voice-scene.css";
import "../styles/talk.css";

const STATUS: Record<CallView["phase"], [string, string]> = {
  connecting: ["Connecting…", "जुड़ रहा है…"],
  listening: ["Listening", "सुन रहा है"],
  thinking: ["Thinking…", "सोच रहा है…"],
  speaking: ["Scout is speaking", "Scout बोल रहा है"],
  working: ["Researching…", "खोज रहा है…"],
};

/** Time on the line, as a phone call shows it. */
function CallTime() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const tick = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(tick);
  }, []);
  return <span className="num" aria-hidden="true">· {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</span>;
}

/** One live call: both sides' words as they are spoken, Scout in the middle and one way out. */
export function CallStage({ call, lang, levelRef, sourceMode, found, onEnd }: {
  call: CallView;
  lang: ShowLang;
  /** Receives `--level` (0..1), the louder of the two voices. */
  levelRef: RefObject<HTMLDivElement | null>;
  sourceMode?: ReactNode;
  /** What the research has turned up so far (wide screens). */
  found?: ReactNode;
  onEnd: () => void;
}) {
  const t = (en: string, hi: string) => (lang === "hi" ? hi : en);
  const end = useRef<HTMLButtonElement>(null);
  useEffect(() => { end.current?.focus({ preventScroll: true }); }, []);
  const phase = call.phase === "working" ? "thinking" : call.phase;
  return (
    <section className="call" lang={lang} aria-labelledby="call-title" ref={levelRef} data-phase={phase}>
      <h1 id="call-title" className="sr-only">{t("Research with Scout", "Scout के साथ खोज")}</h1>
      <GaliBackdrop phase={phase} />
      <div className="call-top">
        <p className="call-status"><i aria-hidden="true" /> <span role="status">{t(...STATUS[call.phase])}</span> <CallTime /></p>
        {sourceMode}
      </div>
      <div className="call-words" aria-live="polite">
        {call.heard ? (
          <div className="call-you"><b>{t("You", "आप")}</b><p>{call.heard}</p></div>
        ) : (
          !call.said && <p className="call-hint">{t("Say hi, or tell Scout what you want to sell this week.", "नमस्ते कहिए, या बताइए इस हफ़्ते क्या बेचना है।")}</p>
        )}
        {call.said && <div className="talk-card"><b>Scout</b><p>{call.said}</p></div>}
        {call.error && <p className="voice-note voice-note-error" role="alert">{call.error}</p>}
        {found}
      </div>
      <div className="call-zone">
        <ScoutDisc state={phase} />
        <div className="call-bars" aria-hidden="true">{[3, 5, 9, 7, 11, 8, 4, 10, 6, 3, 5].map((h, i) => <i key={i} style={{ ["--h" as string]: h }} />)}</div>
        <p>{t("Speak any time. Scout stops to listen.", "कभी भी बोलिए। Scout रुककर सुनेगा।")}</p>
        <button type="button" className="call-end" ref={end} data-space-ok onClick={onEnd}>{t("End call", "कॉल खत्म करें")}</button>
      </div>
    </section>
  );
}
