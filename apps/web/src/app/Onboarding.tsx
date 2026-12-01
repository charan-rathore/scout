import { useEffect, useRef, useState, type ReactNode } from "react";
import { Bird } from "../landing/Bird";
import { chirp } from "../lib/feel";
import { play } from "../lib/sound";
import type { AccountType } from "../lib/accounts";
import { roleFromSpeech } from "../lib/onboarding-intent";
import { useVoiceInput } from "../lib/voice";

/**
 * Onboarding screens share one idea: Scout is in the room. The left stage holds the bird, a speech bubble that says what
 * Scout needs next, and a few receipts of what it will make. The right side is the form, and every step can also be said.
 */

export type Gaze = "scan" | "left" | "right" | undefined;

export function ScoutStage({ say, look, listening, children }: { say: ReactNode; look?: Gaze; listening?: boolean; children?: ReactNode }) {
  return (
    <aside className={listening ? "onb-stage is-listening" : "onb-stage"} aria-label="Scout">
      <div className="onb-stage-paper" aria-hidden="true" />
      <div className="onb-floats" aria-hidden="true">
        <span className="onb-float onb-float-a"><i className="dot dot-rani" />6-shot storyboard</span>
        <span className="onb-float onb-float-b"><i className="dot dot-haldi" />4.6★ · 312 Google reviews</span>
        <span className="onb-float onb-float-c"><i className="dot dot-indigo" />“Fresh every morning”</span>
        <span className="onb-reel"><i /><i /><i /></span>
      </div>
      <div className="onb-bubble" aria-live="polite">{say}</div>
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
    bubble: "A shop of your own? I’ll read your website and Google Maps listing, then we talk for three minutes.",
  },
  freelancer: {
    label: "A brand I market",
    description: "You run campaigns for one brand.",
    scout: "Research, briefs and storyboards for that brand.",
    bubble: "Tell me the brand you market and I’ll learn it before your next shoot.",
  },
  agency: {
    label: "Clients, as an agency",
    description: "One workspace for each client.",
    scout: "A separate workspace and memory per client.",
    bubble: "An agency! Each client gets its own workspace, so nothing mixes.",
  },
};

export function RolePicker({ choices, hrefFor, onLook }: {
  choices: readonly AccountType[];
  hrefFor: (type: AccountType) => string;
  onLook: (bubble: ReactNode, look: Gaze, listening?: boolean) => void;
}) {
  const [picked, setPicked] = useState<AccountType | null>(null);
  const [heard, setHeard] = useState("");
  const leave = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(leave.current), []);

  const go = (type: AccountType) => {
    setPicked(type);
    play("pop", 0.7);
    onLook(ROLE_COPY[type].bubble, choices.indexOf(type) < 1 ? "left" : "right");
    clearTimeout(leave.current);
    leave.current = setTimeout(() => location.assign(hrefFor(type)), 1100);
  };

  const voice = useVoiceInput({
    lang: "en-IN",
    onInterim: (text) => { setHeard(text); onLook(<>“{text}”</>, "scan", true); },
    onFinal: (text) => {
      setHeard(text);
      const role = roleFromSpeech(text);
      if (role) go(role);
      else onLook(<>I heard “{text}”. Are you a shop owner, a marketer, or an agency?</>, undefined);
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
          onPointerEnter={(event) => { if (!picked) { onLook(copy.bubble, i < 1 ? "left" : "right"); chirp(event.currentTarget); } }}
          onFocus={() => { if (!picked) onLook(copy.bubble, i < 1 ? "left" : "right"); }}>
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
    {voice.supported && <div className="onb-say">
      <button type="button" className={voice.listening ? "onb-mic is-on" : "onb-mic"} aria-pressed={voice.listening}
        onClick={() => {
          if (voice.listening) { voice.stop(); return; }
          setHeard("");
          onLook("I’m listening. Who are we making reels for?", "scan", true);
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
export function MapsHelp() {
  return <details className="onb-help">
    <summary>Where do I find my Google Maps link?</summary>
    <ol>
      <li>Open Google Maps and search for your shop’s name.</li>
      <li>Tap your shop, then <b>Share</b>.</li>
      <li>Tap <b>Copy link</b> and paste it here. It looks like maps.app.goo.gl/…</li>
    </ol>
  </details>;
}
