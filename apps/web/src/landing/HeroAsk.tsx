import { useEffect, useId, useRef, useState } from "react";
import { useReducedMotion } from "../lib/hooks";
import { api } from "../lib/api";
import { Bird } from "./Bird";
import { voskPossible } from "../lib/vosk-ear";
import { NO_EAR_MESSAGE, recognitionSupported, recorderSupported, speakSmart, stopSpeaking, useRecorderInput, useVoiceInput } from "../lib/voice";
import type { TurnOutcome } from "../lib/voice-session";
import { fixScoutWords } from "../lib/turn-taking";
import { GREETING, HERO_LANGS, heroLangOf, SEARCHING_SAID, TOO_SHORT_SAID, TRY_SHOPS, isMapsLink, readHeard, type HeroLang } from "./hero-talk";
import "../styles/hero-ask.css";
import { MapsGuide } from "./MapsGuide";
import { HerePicker } from "./HerePicker";
import { setShowLang } from "./street-viz";

type NearInfo = { city?: string | null; shops?: Array<{ name: string }> } | null;
const sessionNear = (): NearInfo => { try { return JSON.parse(sessionStorage.getItem("scout.near") ?? "null"); } catch { return null; } };
/** Real shops near the visitor, written the way an owner would type their own: "name, city". */
const localExamples = (n: NearInfo): string[] =>
  n?.city ? (n.shops ?? []).filter((x) => !x.name.endsWith("…")).slice(0, 5).map((x) => `${x.name}, ${n.city}`) : [];

type Phase = "idle" | "greeting" | "listening" | "thinking";

/** `struggle`: how many lookups have failed in a row. The location finder and the Maps-link guide appear only then. */
export function HeroAsk({ text, setText, onAsk, busy, struggle = 0, example: fixedExample }: { text: string; setText: (t: string) => void; onAsk: (q: string, o?: { voice?: HeroLang }) => void; busy: boolean; struggle?: number; /** the one shop the examples may offer when this server can only answer that one (replay) */ example?: string }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [lang, setLang] = useState<HeroLang>("hinglish");
  const level = useRef(0);
  const reduced = useReducedMotion();
  const [phase, setPhase] = useState<Phase>("idle");
  const [help, setHelp] = useState(false);
  const [here, setHere] = useState(false);
  const [line, setLine] = useState("");
  const [pasteNote, setPasteNote] = useState("");
  // Hindi shows Devanagari; Hinglish and English show English (an owner who speaks Hinglish reads English).
  const show = lang === "hindi" ? "hi" : "en";
  useEffect(() => { setShowLang(show); }, [show]);

  // Examples from the visitor's own city, when real shops are found around them ("Iyengar Bakery, Bengaluru"). Once a visit.
  const [localTry, setLocalTry] = useState<string[]>(() => localExamples(sessionNear()));
  useEffect(() => {
    if (sessionNear()) return;
    const ctl = new AbortController();
    api.nearMe(ctl.signal).then((n) => {
      if (!n.roads.length && !n.shops.length) return;
      const near = { city: n.city, roads: n.roads, shops: n.shops };
      try { sessionStorage.setItem("scout.near", JSON.stringify(near)); } catch { /* private mode */ }
      setLocalTry(localExamples(near));
    }).catch(() => {});
    return () => ctl.abort();
  }, []);
  // Keep the target stable while the owner reads or focuses it.
  const examples = fixedExample ? [fixedExample] : [...new Set([...localTry, ...TRY_SHOPS])];
  const [index, setIndex] = useState(0);
  const example = examples[index % examples.length]!;
  const picked = useRef<{ title: string; query: string } | null>(null);
  const [focused, setFocused] = useState(false);
  const matching = !fixedExample && text.trim().length >= 2 && focused && !busy && phase === "idle"
    ? examples.filter(item => item.toLowerCase().includes(text.trim().toLowerCase()) && item !== text.trim()).slice(0, 3)
    : [];
  const tryShop = (query: string) => {
    picked.current = null;
    setNeedsArea(false);
    setText(query);
    onAsk(query);
  };
  const showExample = !text && phase === "idle" && !busy;

  const [paused, setPaused] = useState(false);
  const [hint, setHint] = useState("");
  const rotate = showExample && !focused && !reduced && !fixedExample && !here && !help && !paused;
  useEffect(() => {
    if (!rotate) return;
    // Animate only the placeholder. Typing and voice always own the actual value.
    let timer: number;
    let length = 0;
    const tick = () => {
      if (document.hidden || input.current!.getBoundingClientRect().bottom < 0) {
        timer = window.setTimeout(tick, 1000);
      } else if (length < example.length) {
        setHint(example.slice(0, ++length));
        timer = window.setTimeout(tick, 48);
      } else {
        timer = window.setTimeout(() => setIndex(i => i + 1), 3200);
      }
    };
    setHint("");
    timer = window.setTimeout(tick, 900);
    return () => clearTimeout(timer);
  }, [rotate, example]);

  const say = (words: string, then?: () => void, language = lang) => {
    setLine(words);
    void speakSmart(words, HERO_LANGS.find(l => l.id === language)!.speak, true, () => then?.()).catch(() => then?.());
  };

  // Two ears. The browser's recogniser types live but streams to its maker's servers, so on a weak signal or in a
  // browser without it, the recorder takes over: 16 kbps audio to Sarvam, with rolling captions while the owner speaks.
  // Sarvam first: better at Hinglish and Indian names, and it works in Brave and Safari. The browser recogniser is the
  // fallback when the server has no speech key.
  const [useRec, setUseRec] = useState(() => recorderSupported());
  const ears = {
    lang: "hi-IN" as const, // Sarvam codemix hears Hindi, Hinglish and English in one turn: no switch needed
    onInterim: (t: string) => setText(fixScoutWords(t)),
    onFinal: (said: string) => {
      const language = heroLangOf(said, lang);
      setLang(language);
      const heard = readHeard(fixScoutWords(said));
      if (heard.kind === "help") {
        // The guide speaks each step itself; Scout stops listening until the owner comes back with a link.
        setText("");
        setLine("");
        setHelp(true);
        setPhase("idle");
        return;
      }
      if (heard.kind === "short" || heard.kind === "empty") {
        setPhase("greeting");
        return say(TOO_SHORT_SAID[language], listen, language);
      }
      setText(heard.query);
      setPhase("thinking");
      say(SEARCHING_SAID[language](heard.query), undefined, language);
      onAsk(heard.query, { voice: language });
    },
    onTurnEnd: (o: TurnOutcome) => { if (o !== "said") setPhase((p) => (p === "listening" ? "idle" : p)); },  };
  const browserEar = useVoiceInput(ears);
  // A shop name for a Maps search: ask Sarvam for Roman letters ("Asha Tiffins"), not "आशा टिफिन्स".
  const recorderEar = useRecorderInput({ ...ears, onLevel: value => { level.current = value; }, script: "roman", onFinal: (said: string) => ears.onFinal(said), onUnavailable: () => {
    // The server has no speech key. The shared ear picks the next one that works here: the browser's recogniser, or
    // Scout's offline ears (Vosk) in Brave and Firefox. With none, it says so.
    setUseRec(false);
    setPhase("idle");
    setLine(recognitionSupported() || voskPossible() ? "Ek baar phir Scout pe tap karke boliye." : NO_EAR_MESSAGE);
    if (!recognitionSupported() && !voskPossible()) input.current?.focus();
  } });
  const voice = useRec ? recorderEar : browserEar;
  // the browser's recogniser failed (no network to its servers, blocked, busy): switch ears and listen again once
  const switched = useRef(false);
  useEffect(() => {
    if (!useRec && browserEar.error && recorderSupported() && !switched.current) {
      switched.current = true;
      setUseRec(true);
    }
  }, [browserEar.error, useRec]);
  useEffect(() => {
    if (useRec && switched.current && phase === "idle") {
      setPhase("listening");
      if (!recorderEar.start()) setPhase("idle");
    }
    // only when the switch happens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [useRec]);

  const listen = () => {
    setLine("");
    setPhase("listening");
    if (!voice.start()) setPhase("idle");
  };
  const startTalk = () => {
    if (!voice.supported) {
      setLine("This browser can't listen. Type the shop's name, or open Scout in Chrome.");
      input.current?.focus();
      return;
    }
    setNeedsArea(false);
    setText("");
    setPhase("greeting");
    say(GREETING[lang], () => listen());
  };
  const stopTalk = () => {
    setLine("");
    voice.cancel();
    stopSpeaking();
    setPhase("idle");
  };
  useEffect(() => { if (!busy && phase === "thinking") { setLine(""); setPhase("idle"); } }, [busy, phase]);

  const [needsArea, setNeedsArea] = useState(false);
  const lookUp = () => {
    if (busy) return;
    if (talking) stopTalk();
    const q = text.trim();
    if (picked.current?.title === q) return onAsk(picked.current.query);
    if (q.length >= 3) { setLang((cur) => heroLangOf(q, cur)); onAsk(q); }
    else {
      setNeedsArea(!!q);
      input.current?.focus();
    }
  };

  // Space anywhere outside a field: start talking (the same as tapping Scout).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && (phase === "listening" || phase === "greeting")) {
        stopTalk();
        return;
      }
      if (e.code !== "Space" || e.repeat || e.isComposing || e.metaKey || e.ctrlKey || e.altKey || busy || (phase === "idle" && text.trim())) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, select, button, a, [contenteditable='true'], [tabindex]:not([tabindex='-1'])")) return;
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
    const draft = input.current?.value;
    setPasteNote("");
    try {
      const got = (await navigator.clipboard.readText()).trim();
      if (!input.current || input.current.value !== draft) return;
      if (!got) return setPasteNote("Nothing copied yet. Copy your shop's Maps link first.");
      setText(got.slice(0, 500));
      if (isMapsLink(got)) onAsk(got.slice(0, 500));
      else input.current?.focus();
    } catch {
      setPasteNote("Press and hold in the box, then tap Paste.");
      input.current?.focus();
    }
  };

  const talking = phase === "listening" || phase === "greeting";
  const hearing = phase === "listening" && voice.listening;
  const processing = phase === "listening" && useRec && recorderEar.transcribing;
  const status = phase === "greeting" ? "Scout’s greeting"
    : processing ? "Understanding your words…"
    : hearing ? "Listening…" : "Waiting for microphone…";
  return (
    <div className={`hero-ask is-${phase}`}>
      {/* The one primary action: tap the bird and say the shop. Typing sits directly under it. */}
      <button type="button" className={`ha-bird${hearing ? " is-talking" : ""}`} disabled={busy} aria-keyshortcuts="Space"
        onClick={() => (talking ? stopTalk() : startTalk())}>
        <span className="ha-disc">
          <Bird size={46} tile={false} pose={talking ? "stand" : "sit"} voice={hearing && useRec && !reduced ? level : undefined} look={!reduced && (processing || busy) ? "scan" : undefined} />
        </span>
        <span className="ha-bird-label">{talking ? "Stop" : "Talk to Scout"}</span>
      </button>
      <form className="ha-row" onSubmit={(e) => { e.preventDefault(); lookUp(); }}>
        <label htmlFor={id} className="sr-only">Your shop's name and area, or its Google Maps link</label>
        <div className={`ha-field${hearing ? " is-live" : ""}`}>
          <input
            id={id}
            ref={input}
            className="move-input ha-input"
            value={text}
            onFocus={() => setFocused(true)}
            onBlur={(e) => { if (!e.relatedTarget?.closest(".ha-options")) setFocused(false); }}
            onKeyDown={(e) => {
              if (e.key === "Escape") setFocused(false);
              if (e.key === "ArrowDown" && matching.length) {
                e.preventDefault();
                e.currentTarget.closest(".hero-ask")?.querySelector<HTMLButtonElement>(".ha-options button")?.focus();
              }
            }}
            onChange={(e) => { picked.current = null; setFocused(true); if (talking) stopTalk(); setNeedsArea(false); setText(e.target.value); }}
            aria-invalid={needsArea || undefined}
            aria-describedby={needsArea ? id + "-area" : undefined}
            placeholder={rotate && hint ? hint : show === "hi" ? "या दुकान का नाम और इलाका लिखें" : "Or type shop name and area"}
            autoComplete="off"
            enterKeyHint="go"
          />
          <button type="submit" className="ha-go" aria-label="Look up this shop" disabled={busy}>
            <span aria-hidden="true">→</span>
          </button>
        </div>
      </form>

      <div className="ha-under">
        {showExample && (
          <div className="ha-examples" onPointerEnter={() => setPaused(true)} onPointerLeave={() => setPaused(false)}
            onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
            <button type="button" className="shop-example" onClick={() => tryShop(example)}>
              <span>Try</span> <u>{example}</u>
            </button>
            {examples.length > 1 && <button type="button" className="ha-next" aria-label="Show another shop example"
              onClick={() => setIndex(i => i + 1)}>↻</button>}
          </div>
        )}
        {matching.length > 0 && <div className="ha-options" role="group" aria-label="Shop examples"
          onKeyDown={e => {
            if (e.key === "Escape") { input.current?.focus(); setFocused(false); }
          }}
          onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false); }}>
          {matching.map(item => <button key={item} type="button" onClick={() => tryShop(item)}>{item}</button>)}
        </div>}
        {(talking || text.trim()) && <p className="ha-nudge">
          {talking ? (
            <span className="ha-live" role="status">{hearing && <i aria-hidden="true" />} {status}</span>
          ) : busy ? "Looking up your shop…" : "Press Enter or the arrow to search"}
        </p>}
        {!talking && !busy && (!text.trim() || struggle > 0 || here || help) && (<>
        <button type="button" className="ha-here" onClick={() => { setHelp(false); setHere((h) => !h); }} aria-expanded={here}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 18s6-5.2 6-10a6 6 0 1 0-12 0c0 4.8 6 10 6 10z" /><circle cx="10" cy="8" r="2.2" /></svg>
          {show === "hi" ? "दुकान पे हैं? लोकेशन से ढूँढिए" : "At the shop? Use my location"}
        </button>
        {(struggle > 0 || help) && <>
        <button type="button" className="shop-paste" onClick={() => void paste()}>Paste Maps link</button>
        <button type="button" className="ha-help-link" onClick={() => { setHere(false); setHelp((h) => !h); }} aria-expanded={help}>
          {show === "hi" ? "मैप्स का लिंक कैसे मिलेगा?" : "How do I find a Maps link?"}
        </button>
        </>}
        </>)}
      </div>

      {needsArea && <p className="ha-line" id={id + "-area"} role="alert">
        {/[\u0900-\u097F]/.test(text) || show === "hi" ? "दुकान के नाम के साथ अपना इलाका भी लिखें।" : "Add your area after the shop name, for example RK, Bareilly."}
      </p>}
      {!needsArea && (line || pasteNote || voice.error) && <p className="ha-line" aria-live="polite">{pasteNote || voice.error || line}</p>}

      {here && (
        <HerePicker
          lang={show}
          onClose={() => setHere(false)}
          onPick={(q, title) => { setHere(false); picked.current = { title, query: q }; setText(title); onAsk(q); }}
          onTypeName={(area) => {
            setHere(false);
            const name = text.trim();
            if (name && area && !name.includes(",") && !isMapsLink(name)) setText(`${name}, ${area}`);
            requestAnimationFrame(() => {
              input.current?.focus();
              input.current?.setSelectionRange(name.length, name.length);
            });
          }}
        />
      )}
      {help && <MapsGuide lang={show} onClose={() => { setHelp(false); input.current?.focus(); }} />}
    </div>
  );
}
