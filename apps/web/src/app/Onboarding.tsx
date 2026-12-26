import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { chirp } from "../lib/feel";
import { play } from "../lib/sound";
import type { AccountType } from "../lib/accounts";
import { guideCaption, guideRole, type GuideLang } from "../lib/guide";
import { roleFromSpeech } from "../lib/onboarding-intent";
import { useVoiceInput } from "../lib/voice";
import { useGuide, type Guide } from "./useGuide";
import type { Gaze } from "./SetupParts";

/** The first question, the voice button and the Maps help that the setup screens share. */

export const ROLE_COPY: Record<AccountType, { label: string; description: string; bubble: string }> = {
  business: {
    label: "My own business",
    description: "A shop, café, studio or brand you run.",
    bubble: "आपकी अपनी दुकान? मैं आपकी website और Google Maps listing पढ़ूँगी, फिर तीन minute बात करेंगे।",
  },
  freelancer: {
    label: "A brand I market",
    description: "You run campaigns for one brand.",
    bubble: "जिस brand को आप market करते हैं, उसके बारे में बताइए। अगले shoot से पहले मैं उसे समझ लूँगी।",
  },
  agency: {
    label: "Clients, as an agency",
    description: "One workspace for each client.",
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
          onClick={(event) => { if (event.metaKey || event.ctrlKey) return; event.preventDefault(); go(type); }}
          onPointerEnter={(event) => { if (!picked && !guide.view) { onLook(hindi(copy.bubble), i < 1 ? "left" : "right"); chirp(event.currentTarget); } }}
          onFocus={() => { if (!picked && !guide.view) onLook(hindi(copy.bubble), i < 1 ? "left" : "right"); }}>
          <span className="onb-role-text">
            <span>{copy.description}</span>
            <strong>{copy.label}</strong>
          </span>
          <span className="onb-role-arrow" aria-hidden="true">›</span>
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
