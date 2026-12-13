import { useEffect, useId, useRef, useState } from "react";
import { useReducedMotion } from "../lib/hooks";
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

  // Examples from the visitor's own city when the backdrop found real shops around them ("Iyengar Bakery, Bengaluru").
  const [localTry, setLocalTry] = useState<string[]>(() => localExamples(sessionNear()));
  useEffect(() => {
    const on = (e: Event) => setLocalTry(localExamples((e as CustomEvent).detail));
    addEventListener("scout:near", on);
    return () => removeEventListener("scout:near", on);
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
  // The empty field types shop names into itself, one after another ("Haldiram's, Chandni Chowk, Delhi", then the next),
  // so a first-time visitor sees what to write. It starts one shop ahead of the "Try" link below so the two differ, holds
  // still while the field has focus, and with reduced motion shows one whole name without typing.
  const [ghostIdx, setGhostIdx] = useState(1);
  const [typed, setTyped] = useState(0);
  const ghost = examples[ghostIdx % examples.length]!;
  const [pressed, setPressed] = useState(false);
  const ghostOn = showExample && (!focused || pressed);
  useEffect(() => {
    if (!ghostOn) return;
    if (reduced) { setTyped(ghost.length); return; }
    if (typed < ghost.length) { const t = setTimeout(() => setTyped((n) => n + 1), 45); return () => clearTimeout(t); }
    if (examples.length < 2) return;
    const t = setTimeout(() => { setGhostIdx((i) => i + 1); setTyped(0); }, 2400);
    return () => clearTimeout(t);
  }, [ghostOn, typed, ghost, reduced, examples.length]);
  // Browsers ignore text-decoration on a placeholder, so the underline is drawn as a background line the width of the
  // typed text, measured in the field's own font.
  useEffect(() => {
    const el = input.current;
    if (!el || !ghostOn) return;
    const cs = getComputedStyle(el);
    const ctx = document.createElement("canvas").getContext("2d");
    if (!ctx) return;
    ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const left = parseFloat(cs.paddingLeft), room = el.clientWidth - left - parseFloat(cs.paddingRight);
    el.style.setProperty("--ghost-x", `${left}px`);
    el.style.setProperty("--ghost-w", `${Math.max(0, Math.min(room, ctx.measureText(ghost.slice(0, typed)).width))}px`);
  }, [ghostOn, ghost, typed]);
  // A click on the shop being typed takes it as the input: the whole name goes in, selected, so Enter or Scout searches
  // it and typing anything replaces it. Read at pointerdown, because focusing the field stops the typing before the click.
  const ghostHit = useRef<string | null>(null);
  const takeGhost = () => {
    const name = ghostHit.current;
    ghostHit.current = null;
    if (!name || text) return;
    picked.current = null;
    setNeedsArea(false);
    setPressed(false);
    setText(name);
    requestAnimationFrame(() => input.current?.select());
  };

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
  const onBird = () => {
    if (busy) return;
    if (phase === "listening" || phase === "greeting") return stopTalk();
    const q = text.trim();
    if (picked.current?.title === q) return onAsk(picked.current.query);
    if (q.length >= 3) { setLang((cur) => heroLangOf(q, cur)); onAsk(q); }
    else if (q) {
      setNeedsArea(true);
      input.current?.focus();
    } else startTalk();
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
  // Scout's circle lights up as the pointer comes near it: --near goes 0 → 1 within 260 px of its centre.
  const birdRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (window.matchMedia("(hover: none)").matches) return;
    let raf = 0;
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const b = birdRef.current;
        if (!b) return;
        const r = b.getBoundingClientRect();
        const d = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
        b.style.setProperty("--near", Math.max(0, Math.min(1, 1 - (d - 56) / 260)).toFixed(3));
      });
    };
    addEventListener("pointermove", onMove, { passive: true });
    return () => { removeEventListener("pointermove", onMove); cancelAnimationFrame(raf); };
  }, []);
  return (
    <div className={`hero-ask is-${phase}`}>
      <form className="ha-row" onSubmit={(e) => { e.preventDefault(); onBird(); }}>
        <label htmlFor={id} className="sr-only">Your shop's name and area, or its Google Maps link</label>
        <div className={`ha-field${hearing ? " is-live" : ""}`}>
          <input
            id={id}
            ref={input}
            className={`move-input ha-input${ghostOn && typed > 0 ? " is-ghost" : ""}${pressed ? " is-pressed" : ""}`}
            value={text}
            onPointerDown={() => { ghostHit.current = ghostOn && typed > 0 ? ghost : null; setPressed(!!ghostHit.current); }}
            onPointerCancel={() => setPressed(false)}
            onPointerLeave={() => setPressed(false)}
            onClick={takeGhost}
            onFocus={() => setFocused(true)}
            onBlur={(e) => { if (!e.relatedTarget?.closest(".ha-options")) setFocused(false); }}
            onKeyDown={(e) => { if (e.key === "Escape") setFocused(false); }}
            onChange={(e) => { picked.current = null; setFocused(true); if (talking) stopTalk(); setNeedsArea(false); setText(e.target.value); }}
            aria-invalid={needsArea || undefined}
            aria-describedby={needsArea ? id + "-area" : undefined}
            placeholder={ghostOn ? ghost.slice(0, typed) : show === "hi" ? "दुकान का नाम और इलाका" : "Shop name and area"}
            autoComplete="off"
            enterKeyHint="go"
          />
        </div>
        <button ref={birdRef} type="submit" className={`ha-bird${hearing ? " is-talking" : ""}`} disabled={busy}
          aria-label={talking ? "Stop talking to Scout" : text.trim() ? "Ask Scout" : "Talk to Scout"}>
          <Bird size={84} tile={false} pose={talking ? "stand" : "sit"} voice={hearing && useRec && !reduced ? level : undefined} look={!reduced && (processing || busy) ? "scan" : undefined} />
          <span className="ha-bird-label">{talking ? "Stop" : text.trim() ? "Ask Scout" : "Talk"}</span>
        </button>
      </form>

      <div className="ha-under">
        {showExample && (
          <div className="ha-examples">
            <button type="button" className="shop-example" onClick={() => tryShop(example)}>
              <span>Try</span> <u>{example}</u>
            </button>
            {examples.length > 1 && <button type="button" className="ha-next" aria-label="Show another shop example"
              onClick={() => setIndex(i => i + 1)}>↻</button>}
          </div>
        )}
        {matching.length > 0 && <div className="ha-options" role="group" aria-label="Shop examples"
          onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false); }}>
          {matching.map(item => <button key={item} type="button" onClick={() => tryShop(item)}>{item}</button>)}
        </div>}
        <p className="ha-nudge">
          {talking ? (
            <span className="ha-live" role="status">{hearing && <i aria-hidden="true" />} {status}</span>
          ) : (
            text.trim() ? (busy ? "Looking up your shop…" : "Tap Scout or press Enter to search") : <>Tap <b>Scout</b> to talk<span className="ha-desk"> or press <kbd>Space</kbd></span></>
          )}
        </p>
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
