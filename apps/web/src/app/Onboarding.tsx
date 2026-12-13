import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { Bird } from "../landing/Bird";
import { chirp } from "../lib/feel";
import { play } from "../lib/sound";
import type { AccountType } from "../lib/accounts";
import { guideCaption, guideRole, type GuideLang } from "../lib/guide";
import { roleFromSpeech } from "../lib/onboarding-intent";
import { useVoiceInput } from "../lib/voice";
import { useGuide, type Guide } from "./useGuide";

/**
 * Onboarding screens share one idea: Scout is in the room. The left stage holds the bird, a speech bubble that says what
 * Scout needs next, and a few receipts of what it will make. The right side is the form, and every step can also be said.
 */

export type Gaze = "scan" | "left" | "right" | undefined;

export function ScoutStage({ say, look, listening, live, children }: { say: ReactNode; look?: Gaze; listening?: boolean; live?: boolean; children?: ReactNode }) {
  return (
    <aside className={listening ? "onb-stage is-listening" : "onb-stage"} aria-label="Scout">
      <div className="onb-stage-paper" aria-hidden="true" />
      <div className="onb-floats" aria-hidden="true">
        <span className="onb-float onb-float-a"><i className="dot dot-rani" />Storyboard plan</span>
        <span className="onb-float onb-float-b"><i className="dot dot-haldi" />Google Maps reviews</span>
        <span className="onb-float onb-float-c"><i className="dot dot-indigo" />Customer voice</span>
        <span className="onb-reel"><i /><i /><i /></span>
      </div>
      {/* A live caption keeps one box however long Scout talks, and isn't read out twice by a screen reader. */}
      <div className={live ? "onb-bubble is-live" : "onb-bubble"} aria-live={live ? "off" : "polite"}><div>{say}</div></div>
      <div className="onb-bird">
        <span className="onb-bird-glow" aria-hidden="true" />
        <Bird size={168} tile={false} look={look} title="Scout" />
        {listening && <span className="onb-waves" aria-hidden="true"><i /><i /><i /></span>}
      </div>
      {children}
    </aside>
  );
}

/** Small original illustrations for each kind of account: a shopfront, a brand tag, a stack of client cards. */
export function RoleArt({ type }: { type: AccountType }) {
  if (type === "business") {
    return <svg viewBox="0 0 64 64" width="56" height="56" aria-hidden="true" className="onb-art">
      <rect x="6" y="6" width="52" height="52" rx="14" fill="#fff1e3" />
      <rect x="15" y="29" width="34" height="21" rx="2.5" fill="#fffef9" stroke="#141414" strokeWidth="1.6" />
      <path d="M13 22h38l-2.5 8.5H15.5z" fill="#d6195f" stroke="#141414" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M21.3 22l-1.4 8.5M28.6 22l-.4 8.5M35.4 22l.4 8.5M42.7 22l1.4 8.5" stroke="#fff6ea" strokeWidth="2.2" />
      <rect x="20" y="36" width="9" height="14" rx="1.5" fill="#ffc233" stroke="#141414" strokeWidth="1.4" />
      <rect x="33" y="35" width="11" height="7" rx="1.5" fill="#cdebf3" stroke="#141414" strokeWidth="1.4" />
      <circle cx="27" cy="43.5" r=".9" fill="#141414" />
    </svg>;
  }
  if (type === "freelancer") {
    return <svg viewBox="0 0 64 64" width="56" height="56" aria-hidden="true" className="onb-art">
      <rect x="6" y="6" width="52" height="52" rx="14" fill="#fff7dc" />
      <path d="M17 26.5 33.5 15l16 16.5L33 48 17 33z" fill="#ffc233" stroke="#141414" strokeWidth="1.6" strokeLinejoin="round" />
      <circle cx="26" cy="27.5" r="3.2" fill="#fffef9" stroke="#141414" strokeWidth="1.4" />
      <path d="M31 36.5l8-8M34.5 40l6-6" stroke="#141414" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M46 12.5l1.4 3.4 3.4 1.4-3.4 1.4-1.4 3.4-1.4-3.4-3.4-1.4 3.4-1.4z" fill="#d6195f" />
    </svg>;
  }
  return <svg viewBox="0 0 64 64" width="56" height="56" aria-hidden="true" className="onb-art">
    <rect x="6" y="6" width="52" height="52" rx="14" fill="#eef1ff" />
    <rect x="21" y="13" width="28" height="20" rx="3.5" fill="#fffef9" stroke="#141414" strokeWidth="1.4" transform="rotate(8 35 23)" />
    <rect x="17" y="21" width="28" height="20" rx="3.5" fill="#fffef9" stroke="#141414" strokeWidth="1.4" transform="rotate(-4 31 31)" />
    <rect x="14" y="30" width="30" height="21" rx="3.5" fill="#fffef9" stroke="#141414" strokeWidth="1.6" />
    <circle cx="21" cy="37" r="3" fill="#3c5bd8" />
    <path d="M27 36h12M27 40h8M19 45h20" stroke="#141414" strokeWidth="1.4" strokeLinecap="round" />
    <circle cx="47" cy="45" r="5.5" fill="#d6195f" stroke="#141414" strokeWidth="1.4" />
    <path d="M44.8 45l1.6 1.6 3-3.2" stroke="#fffef9" strokeWidth="1.6" fill="none" strokeLinecap="round" />
  </svg>;
}

export const ROLE_COPY: Record<AccountType, { label: string; description: string; scout: string; bubble: string }> = {
  business: {
    label: "My own business",
    description: "A shop, café, studio or brand you run.",
    scout: "Scout learns your shop once, then makes reels in your voice.",
    bubble: "आपकी अपनी दुकान? मैं आपकी website और Google Maps listing पढ़ूँगी, फिर तीन minute बात करेंगे।",
  },
  freelancer: {
    label: "A brand I market",
    description: "You run campaigns for one brand.",
    scout: "Research, briefs and storyboards for that brand.",
    bubble: "जिस brand को आप market करते हैं, उसके बारे में बताइए। अगले shoot से पहले मैं उसे समझ लूँगी।",
  },
  agency: {
    label: "Clients, as an agency",
    description: "One workspace for each client.",
    scout: "A separate workspace and memory per client.",
    bubble: "Agency! हर client का अलग workspace रहेगा, कुछ mix नहीं होगा।",
  },
};

export const ROLE_QUESTION = "नमस्ते! मैं Scout हूँ। आपका खुद का business है, आप कोई brand market करते हैं, या आपकी agency है?";
export const hindi = (text: ReactNode) => <span lang="hi">{text}</span>;

/** The button that starts and ends the voice guide. */
export function GuideButton({ guide, idle }: { guide: Guide; idle: string }) {
  const phase = guide.view?.phase;
  return <button type="button" className={phase ? "onb-mic is-on" : "onb-mic"} aria-pressed={Boolean(phase)} onClick={guide.toggle}>
    <span className="onb-mic-dot" aria-hidden="true" />
    {!phase ? idle : phase === "connecting" ? "Connecting… tap to stop" : phase === "speaking" ? "Scout is speaking · tap to stop" : "Scout is listening · tap to stop"}
  </button>;
}

/** While a call is on, the bubble carries its captions; when it ends, it goes back to what the screen was saying. */
export function useGuideBubble(guide: Guide, lang: GuideLang, rest: ReactNode, onLook: (say: ReactNode, look: Gaze, listening?: boolean, live?: boolean) => void) {
  const was = useRef(false);
  const after = useRef(rest);
  after.current = guide.note ? <span lang={lang === "hi-IN" ? "hi" : "en"}>{guide.note}</span> : rest;
  useEffect(() => {
    const view = guide.view;
    if (view) onLook(<span lang={lang === "hi-IN" ? "hi" : "en"}>{view.error || guideCaption(view, lang)}</span>, "scan", view.phase === "listening", true);
    else if (was.current || guide.note) onLook(after.current, undefined);
    was.current = Boolean(view);
  }, [guide.view, guide.note, lang, onLook]);
}

export function RolePicker({ choices, hrefFor, onLook, firstTime }: {
  choices: readonly AccountType[];
  hrefFor: (type: AccountType) => string;
  onLook: (bubble: ReactNode, look: Gaze, listening?: boolean, live?: boolean) => void;
  firstTime: boolean;
}) {
  const [picked, setPicked] = useState<AccountType | null>(null);
  const [heard, setHeard] = useState("");
  const leave = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(leave.current), []);

  const mark = (type: AccountType, wait: number) => {
    setPicked(type);
    play("pop", 0.7);
    clearTimeout(leave.current);
    leave.current = setTimeout(() => location.assign(hrefFor(type)), wait);
  };
  const go = (type: AccountType) => {
    guide.silence();
    onLook(hindi(ROLE_COPY[type].bubble), choices.indexOf(type) < 1 ? "left" : "right");
    mark(type, 1100);
  };

  const guide = useGuide({
    screen: "role",
    lang: "hi-IN",
    firstTime,
    opening: (why) => why === "back" ? "They came back to the screen. Ask your question again, briefly." : "They just arrived on this screen. Greet them and ask your question.",
    onTool: async (name, args) => {
      const type = name === "choose_role" ? guideRole(args.role) : null;
      if (!type || !choices.includes(type)) return { output: { error: "Nothing was tapped. Ask which of the three they mean." } };
      // Tapped at once; the page moves on when Scout has said so, or after a few seconds whatever happens to the call.
      mark(type, 7000);
      return { output: { tapped: args.role }, land: () => location.assign(hrefFor(type)) };
    },
  });
  useGuideBubble(guide, "hi-IN", hindi(ROLE_QUESTION), onLook);

  const voice = useVoiceInput({
    lang: "hi-IN",
    onInterim: (text) => { setHeard(text); onLook(<>“{text}”</>, "scan", true); },
    onFinal: (text) => {
      setHeard(text);
      const role = roleFromSpeech(text);
      if (role) go(role);
      else onLook(hindi(<>मैंने सुना “{text}”। आपकी अपनी दुकान है, आप brand market करते हैं, या agency है?</>), undefined);
    },
  });
  useEffect(() => {
    if (voice.error) onLook(voice.error, undefined);
  }, [voice.error, onLook]);

  return <>
    <div className="onb-roles" role="list">
      {choices.map((type, i) => {
        const copy = ROLE_COPY[type];
        return <a role="listitem" key={type} href={hrefFor(type)}
          className={picked === type ? "onb-role is-picked" : picked ? "onb-role is-dim" : "onb-role"}
          style={{ ["--i" as string]: i }}
          onClick={(event) => { if (event.metaKey || event.ctrlKey) return; event.preventDefault(); go(type); }}
          onPointerEnter={(event) => { if (!picked && !guide.view) { onLook(hindi(copy.bubble), i < 1 ? "left" : "right"); chirp(event.currentTarget); } }}
          onFocus={() => { if (!picked && !guide.view) onLook(hindi(copy.bubble), i < 1 ? "left" : "right"); }}>
          <RoleArt type={type} />
          <span className="onb-role-text">
            <strong>{copy.label}</strong>
            <span>{copy.description}</span>
            <small>{copy.scout}</small>
          </span>
          <span className="onb-role-arrow" aria-hidden="true">→</span>
        </a>;
      })}
    </div>
    {guide.available ? <div className="onb-say">
      <GuideButton guide={guide} idle="Or just tell Scout" />
      <span className="onb-say-hint">“Meri mithai ki dukaan hai” works too.</span>
    </div> : voice.supported && <div className="onb-say">
      <button type="button" className={voice.listening ? "onb-mic is-on" : "onb-mic"} aria-pressed={voice.listening}
        onClick={() => {
          if (voice.listening) { voice.stop(); return; }
          setHeard("");
          onLook(hindi("मैं सुन रही हूँ। आपका खुद का business है, brand, या agency?"), "scan", true);
          voice.start();
        }}>
        <span className="onb-mic-dot" aria-hidden="true" />
        {voice.listening ? "Listening… tap to stop" : "Or just tell Scout"}
      </button>
      <span className="onb-say-hint">{heard ? `“${heard}”` : "“Meri mithai ki dukaan hai” works too."}</span>
    </div>}
  </>;
}

/** Copying a Maps link, for owners who have never done it. */
export function MapsHelp({ lang = "en-IN", ref }: { lang?: GuideLang; ref?: Ref<HTMLDetailsElement> }) {
  return <details className="onb-help" ref={ref}>
    <summary>Where do I find my Google Maps link?</summary>
    {lang === "hi-IN" ? <ol lang="hi">
      <li>Google Maps खोलिए और अपनी दुकान का नाम search कीजिए।</li>
      <li>अपनी दुकान पर tap कीजिए, फिर <b>Share</b> दबाइए।</li>
      <li><b>Copy link</b> दबाइए और यहाँ paste कीजिए।</li>
    </ol> : <ol>
      <li>Open Google Maps and search for your shop’s name.</li>
      <li>Tap your shop, then <b>Share</b>.</li>
      <li>Tap <b>Copy link</b> and paste it here. It looks like maps.app.goo.gl/…</li>
    </ol>}
  </details>;
}
