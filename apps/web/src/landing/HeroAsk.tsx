import { useEffect, useId, useRef, useState } from "react";
import { Bird } from "./Bird";
import { speakSmart, stopSpeaking, useVoiceInput } from "../lib/voice";
import { fixScoutWords } from "../lib/turn-taking";
import { GREETING, HELP_SAID, HERO_LANGS, SEARCHING_SAID, TOO_SHORT_SAID, TRY_SHOPS, isMapsLink, readHeard, type HeroLang } from "./hero-talk";
import "../styles/hero-ask.css";

type Phase = "idle" | "greeting" | "listening" | "thinking";

/**
 * The hero's one control, made for someone who has never used an AI tool. One wide field with a "Try: ..." example that
 * changes every few seconds, a Paste button for a Maps link, and Scout himself as the button: with words in the field
 * he looks them up; with an empty field he starts talking, and what the owner says is typed into the field as they say
 * it. "How do I get my Maps link?" is answered only when asked, in words and in three small pictures.
 */
export function HeroAsk({ text, setText, onAsk, busy }: { text: string; setText: (t: string) => void; onAsk: (q: string) => void; busy: boolean }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [lang, setLang] = useState<HeroLang>("hinglish");
  const [phase, setPhase] = useState<Phase>("idle");
  const [help, setHelp] = useState(false);
  const [line, setLine] = useState("");
  const [focused, setFocused] = useState(false);
  const [pasteNote, setPasteNote] = useState("");
  const L = HERO_LANGS.find((l) => l.id === lang)!;

  // "Try: Haldiram's, Chandni Chowk, Delhi", then the next shop, typed out letter by letter.
  const [tryIdx, setTryIdx] = useState(0);
  const [typed, setTyped] = useState(0);
  const example = TRY_SHOPS[tryIdx % TRY_SHOPS.length]!;
  const showExample = !text && !focused && phase === "idle";
  useEffect(() => {
    if (!showExample || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setTyped(example.length); return; }
    if (typed < example.length) { const t = setTimeout(() => setTyped((n) => n + 1), 38); return () => clearTimeout(t); }
    const t = setTimeout(() => { setTryIdx((i) => i + 1); setTyped(0); }, 2600);
    return () => clearTimeout(t);
  }, [showExample, typed, example]);

  const say = (words: string, then?: () => void) => {
    setLine(words);
    void speakSmart(words, L.speak, true, () => then?.()).catch(() => then?.());
  };

  const voice = useVoiceInput({
    lang: L.recognise,
    onInterim: (t) => setText(fixScoutWords(t)),
    onFinal: (said) => {
      const heard = readHeard(fixScoutWords(said));
      if (heard.kind === "help") {
        setText("");
        setHelp(true);
        setPhase("greeting");
        return say(HELP_SAID[lang], () => listen());
      }
      if (heard.kind === "short" || heard.kind === "empty") {
        setPhase("greeting");
        return say(TOO_SHORT_SAID[lang], () => listen());
      }
      setText(heard.query);
      setPhase("thinking");
      say(SEARCHING_SAID[lang](heard.query));
      onAsk(heard.query);
    },
    onTurnEnd: (o) => { if (o !== "said") setPhase((p) => (p === "listening" ? "idle" : p)); },
  });
  const listen = () => {
    setPhase("listening");
    if (!voice.start()) setPhase("idle");
  };
  const startTalk = () => {
    if (!voice.supported) {
      setLine("This browser can't listen. Type the shop's name, or open Scout in Chrome.");
      input.current?.focus();
      return;
    }
    setText("");
    setPhase("greeting");
    say(GREETING[lang], () => listen());
  };
  const stopTalk = () => {
    voice.cancel();
    stopSpeaking();
    setPhase("idle");
  };
  useEffect(() => { if (!busy && phase === "thinking") setPhase("idle"); }, [busy, phase]);

  const onBird = () => {
    if (phase === "listening" || phase === "greeting") return stopTalk();
    const q = text.trim();
    if (q.length >= 3) onAsk(q);
    else startTalk();
  };

  // Space anywhere outside a field: start talking (the same as tapping Scout).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat || busy) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, select, button, a, [contenteditable='true']")) return;
      // Only while the hero is on screen.
      const r = input.current?.getBoundingClientRect();
      if (!r || r.bottom < 0 || r.top > window.innerHeight) return;
      e.preventDefault();
      if (phase === "idle") startTalk();
      else stopTalk();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const paste = async () => {
    setPasteNote("");
    try {
      const got = (await navigator.clipboard.readText()).trim();
      if (!got) return setPasteNote("Nothing copied yet. Copy your shop's Maps link first.");
      setText(got.slice(0, 500));
      if (isMapsLink(got)) onAsk(got);
      else input.current?.focus();
    } catch {
      setPasteNote("Press and hold in the box, then tap Paste.");
      input.current?.focus();
    }
  };

  const talking = phase === "listening" || phase === "greeting";
  return (
    <div className={`hero-ask is-${phase}`}>
      <form className="ha-row" onSubmit={(e) => { e.preventDefault(); onBird(); }}>
        <label htmlFor={id} className="sr-only">Your shop's name and area, or its Google Maps link</label>
        <div className={`ha-field${phase === "listening" ? " is-live" : ""}`}>
          <input
            id={id}
            ref={input}
            className="move-input ha-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            placeholder={phase === "listening" ? "Listening… bolte jaiye" : showExample ? "" : "Shop name and area, or Maps link"}
            autoComplete="off"
            enterKeyHint="go"
          />
          {showExample && (
            <button type="button" className="ha-try" onClick={() => { setText(example); onAsk(example); }} aria-label={`Try ${example}`}>
              <span className="ha-try-k">Try</span>
              <span className="ha-try-v">{example.slice(0, typed)}<i aria-hidden="true" /></span>
            </button>
          )}
          {!text && phase === "idle" && (
            <button type="button" className="ha-paste" onClick={() => void paste()}>
              <svg viewBox="0 0 20 20" aria-hidden="true"><rect x="5" y="3" width="10" height="14" rx="2" /><path d="M8 3.5h4v2H8z" /></svg>
              Paste link
            </button>
          )}
        </div>
        <button type="submit" className={`ha-bird${talking ? " is-talking" : ""}`} disabled={busy}
          aria-label={talking ? "Stop talking to Scout" : text.trim() ? "Ask Scout" : "Talk to Scout"}>
          <Bird size={84} tile={false} pose={talking ? "stand" : "sit"} look={phase === "thinking" ? "scan" : undefined} />
          <span className="ha-bird-label">{talking ? "Stop" : text.trim() ? "Ask Scout" : "Talk"}</span>
        </button>
      </form>

      <div className="ha-under">
        <p className="ha-nudge">
          {talking ? (
            <span className="ha-live"><i aria-hidden="true" /> {phase === "greeting" ? "Scout is speaking…" : "Listening. Bolte jaiye, words appear above."}</span>
          ) : (
            <>Tap <b>Scout</b> to talk<span className="ha-desk"> or press <kbd>Space</kbd></span></>
          )}
        </p>
        <div className="ha-langs" role="radiogroup" aria-label="Language">
          {HERO_LANGS.map((l) => (
            <button key={l.id} type="button" role="radio" aria-checked={lang === l.id} className={lang === l.id ? "is-on" : ""} onClick={() => setLang(l.id)}>{l.label}</button>
          ))}
        </div>
        <button type="button" className="ha-help-link" onClick={() => setHelp((h) => !h)} aria-expanded={help}>
          Maps link kaise milega?
        </button>
      </div>

      {(line || pasteNote || voice.error) && <p className="ha-line" aria-live="polite">{pasteNote || voice.error || line}</p>}

      {help && (
        <ol className="ha-help" aria-label="How to copy your shop's Google Maps link">
          <li><MiniPhone step={1} /><b>Google Maps kholiye</b><span>Apni dukaan search kariye.</span></li>
          <li><MiniPhone step={2} /><b>Share dabaiye</b><span>Dukaan ke naam ke neeche.</span></li>
          <li><MiniPhone step={3} /><b>Copy link, yahan paste</b><span>Ya bas naam aur area likhiye.</span></li>
          <li className="ha-help-close"><button type="button" onClick={() => setHelp(false)}>Samajh gaya</button></li>
        </ol>
      )}
    </div>
  );
}

/** Three tiny phone screens: the Maps pin, the Share button lit, the Copy link row lit. Drawn, not screenshots. */
function MiniPhone({ step }: { step: 1 | 2 | 3 }) {
  return (
    <svg className="ha-phone" viewBox="0 0 60 96" aria-hidden="true">
      <rect x="2" y="2" width="56" height="92" rx="10" className="hp-body" />
      <rect x="8" y="10" width="44" height="8" rx="4" className="hp-search" />
      <path d="M30 26c-6 0-10 4.4-10 9.6C20 43 30 52 30 52s10-9 10-16.4C40 30.4 36 26 30 26z" className="hp-pin" />
      <rect x="8" y="58" width="44" height="30" rx="5" className="hp-sheet" />
      {step === 1 && <rect x="12" y="63" width="26" height="4" rx="2" className="hp-on" />}
      {step === 2 && <><rect x="12" y="63" width="26" height="4" rx="2" className="hp-text" /><circle cx="44" cy="78" r="5" className="hp-on" /></>}
      {step === 3 && <><rect x="12" y="63" width="36" height="6" rx="3" className="hp-text" /><rect x="12" y="74" width="36" height="8" rx="3" className="hp-on" /></>}
    </svg>
  );
}
