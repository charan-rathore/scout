import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { useReducedMotion } from "../lib/hooks";
import { play, setSound, soundOn } from "../lib/sound";
import { AdPhone } from "./AdPhone";

/**
 * The hero's product stage: the whole Scout loop in one window you can drive.
 * Four steps play on their own (story-style progress bars) and pause the moment you touch anything.
 * Every card tilts toward the pointer and flips to its receipt on click. Brands and posts are invented.
 */

type Lang = "en" | "hi" | "hinglish";
const LANGS: Array<[Lang, string]> = [["hinglish", "Hinglish"], ["hi", "हिन्दी"], ["en", "English"]];
/** What Scout heard: before her revision, and after it. Both sets keep their room so the panel never resizes. */
type Chip = [label: string, value: string, tone: string];
const HEARD: [Chip[], Chip[]] = [
  [["Product", "Block-print kurtas", ""], ["Angle", "Is it real hand block?", ""], ["Will research", "Ads · Reddit · Amazon.in", "f"]],
  [["Kept", "Customer research", "k"], ["Under", "₹1,500", ""], ["Search again", "Ads only", "r"]],
];
const SAID: Record<Lang, [first: string, revise: string]> = {
  hinglish: ["Yeh opening interesting hai. Find similar block-print kurta ads and check what buyers complain about.", "Actually, sirf ₹1,500 ke neeche. Customer research rakhna."],
  hi: ["यह ओपनिंग दिलचस्प है। ऐसे ही ब्लॉक-प्रिंट कुर्ता विज्ञापन ढूँढो, और देखो ग्राहक किस बात की शिकायत करते हैं।", "असल में, सिर्फ़ ₹1,500 से कम वाले। ग्राहकों वाली रिसर्च रहने देना।"],
  en: ["This opening is interesting. Find similar block-print kurta ads and check what buyers complain about.", "Actually, only under ₹1,500. Keep the customer research."],
};
const STEPS = ["Say it", "Scout searches", "Change your mind", "Get the reel"] as const;
const DUR = [5200, 5200, 5600, 5200];

type Col = "ads" | "voices" | "prices";
interface Ev { id: string; col: Col; kind: string; title: string; meta: string; receipt: [string, string][]; fate?: "out" | "new" | "kept" }
const EV: Ev[] = [
  { id: "a1", col: "ads", kind: "Ad", title: "Printed by hand. Not by machine.", meta: "Sanganer Studio · ₹1,299", receipt: [["Source", "Meta Ad Library"], ["Via", "Treg"], ["Seen", "3 variants"]] },
  { id: "a2", col: "ads", kind: "Ad", title: "Dabu indigo from Bagru", meta: "Neel Ghar · ₹1,890", fate: "out", receipt: [["Source", "Meta Ad Library"], ["Via", "Treg"], ["Set aside", "Over ₹1,500"]] },
  { id: "a3", col: "ads", kind: "Ad", title: "Cotton block print under ₹999", meta: "Jaipur Haat · ₹949", fate: "new", receipt: [["Source", "Meta Ad Library"], ["Via", "Treg"], ["Added in", "Revision 2"]] },
  { id: "v1", col: "voices", kind: "Customer", title: "“Colour ran in the first wash. Was it even hand block?”", meta: "r/IndianFashionAddicts", fate: "kept", receipt: [["Source", "Reddit search"], ["Via", "Treg"], ["Reused", "No new search"]] },
  { id: "v2", col: "voices", kind: "Customer", title: "“How do I tell real hand block from screen print?”", meta: "r/jaipur", fate: "kept", receipt: [["Source", "Reddit search"], ["Via", "Treg"], ["Reused", "No new search"]] },
  { id: "p1", col: "prices", kind: "Verified price", title: "Indigo dabu kurta, cotton, M", meta: "Amazon.in · ₹1,299", receipt: [["Source", "Amazon.in listing"], ["Via", "Treg"], ["Matched to", "Sanganer Studio"]] },
  { id: "p2", col: "prices", kind: "Inferred", title: "5 of 8 buyer posts doubt it's real hand block", meta: "Counted by Scout · 5 sources", receipt: [["Method", "Counted, not guessed"], ["Sources", "5 posts"], ["Label", "Inferred pattern"]] },
];
/** The reel Meera gets back: three shots, each answering what buyers doubted. Invented, like the rest of the demo. */
const REEL: Array<[string, string]> = [
  ["0–3 s", "Thap. The block hits the cloth."],
  ["3–9 s", "“Asli haath ka block. Dekh lo.”"],
  ["9–15 s", "Jaipur cotton, ₹1,199."],
];
const GHOST: Record<Col, string> = { ads: "Rival ads land here, each with its library link", voices: "Buyer posts, quoted word for word", prices: "Prices checked on Amazon.in" };
const COLS: Array<[Col, string]> = [["ads", "Comparable ads"], ["voices", "What customers said"], ["prices", "Prices and patterns"]];

function Card({ ev, step, i }: { ev: Ev; step: number; i: number }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [flip, setFlip] = useState(false);
  const shows = ev.fate === "new" ? step >= 2 : step >= 1;
  const fate = step >= 2 ? ev.fate : undefined;
  const tilt = (e: RPointerEvent) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty("--rx", `${(-y * 14).toFixed(1)}deg`);
    el.style.setProperty("--ry", `${(x * 16).toFixed(1)}deg`);
    el.style.setProperty("--gx", `${((x + 0.5) * 100).toFixed(0)}%`);
    el.style.setProperty("--gy", `${((y + 0.5) * 100).toFixed(0)}%`);
  };
  const reset = () => {
    ref.current?.style.setProperty("--rx", "0deg");
    ref.current?.style.setProperty("--ry", "0deg");
  };
  return (
    <button
      ref={ref}
      type="button"
      className={`hd-card k-${ev.col} ${shows ? "on" : ""} ${fate ? `is-${fate}` : ""} ${flip ? "is-flipped" : ""}`}
      style={{ transitionDelay: shows ? `${(ev.fate === "new" ? 500 : 0) + i * 90}ms` : "0ms" }}
      onPointerMove={tilt}
      onPointerLeave={reset}
      onClick={() => {
        setFlip((f) => !f);
        play("flip");
      }}
      aria-label={`${ev.kind}: ${ev.title}. ${flip ? "Showing receipt" : "Click for its receipt"}`}
      tabIndex={shows ? 0 : -1}
    >
      <span className="hd-face hd-front">
        <span className="hd-title">{ev.title}</span>
        <span className="hd-line">{ev.meta}</span>
        <span className="hd-folder">
          <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden>
            <path d="M1.5 4.2c0-.7.6-1.2 1.2-1.2h3.4l1.4 1.4h5.8c.7 0 1.2.5 1.2 1.2v6.6c0 .7-.5 1.2-1.2 1.2H2.7c-.6 0-1.2-.5-1.2-1.2z" fill="none" stroke="currentColor" strokeWidth="1.2" />
          </svg>
          <span className="hd-kind-label">{ev.kind}</span>
          {fate === "out" && <em className="t-out">Over ₹1,500</em>}
          {fate === "new" && <em className="t-new">New</em>}
          {fate === "kept" && <em className="t-kept">Kept</em>}
        </span>
      </span>
      <span className="hd-face hd-back" aria-hidden={!flip}>
        <span className="hd-kind">Receipt</span>
        <span className="hd-rows">
          {ev.receipt.map(([k, v]) => (
            <span key={k}>
              <i>{k}</i>
              <b>{v}</b>
            </span>
          ))}
        </span>
        <span className="hd-meta">Illustration · invented example</span>
      </span>
    </button>
  );
}

export function HeroDemo() {
  const reduced = useReducedMotion();
  const [lang, setLang] = useState<Lang>("hinglish");
  const [step, setStep] = useState(0);
  const [paused, setPaused] = useState(false);
  const [typed, setTyped] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(!!e?.isIntersecting), { threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // the clock: advances the step and the typing; paused by interaction, off-screen or reduced motion
  useEffect(() => {
    if (reduced) {
      setTyped(999);
      return;
    }
    if (paused || !visible) return;
    let raf = 0, last = performance.now();
    const loop = (now: number) => {
      const dt = now - last;
      last = now;
      setElapsed((e) => {
        const next = e + dt;
        if (next >= DUR[step]!) {
          setStep((s) => (s + 1) % STEPS.length);
          return 0;
        }
        return next;
      });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [paused, visible, step, reduced]);

  const line = step >= 2 ? SAID[lang][1] : SAID[lang][0];
  useEffect(() => {
    if (!reduced) setTyped(0);
  }, [line, reduced]);
  useEffect(() => {
    if (reduced || typed >= line.length) return;
    const id = setTimeout(() => {
      setTyped((t) => t + 1);
      if (typed % 3 === 0 && line[typed] !== " ") play("key", 0.5, root.current);
    }, lang === "hi" ? 34 : 24);
    return () => clearTimeout(id);
  }, [typed, line, reduced, lang]);

  // a whoosh between steps, and a chime when the evidence has landed
  const [sound, setSnd] = useState(soundOn);
  useEffect(() => {
    const on = (e: Event) => setSnd((e as CustomEvent<boolean>).detail);
    addEventListener("scout:sound", on);
    return () => removeEventListener("scout:sound", on);
  }, []);
  useEffect(() => {
    play("whoosh", 0.6, root.current);
    if (step !== 1) return;
    const id = setTimeout(() => play("done", 0.8, root.current), 900);
    return () => clearTimeout(id);
  }, [step]);

  const go = (s: number) => {
    setStep(s);
    setElapsed(0);
    setPaused(true);
    // With reduced motion nothing types: the whole sentence stays visible, so stepping must not blank it.
    if (s === 0 || s === 2) setTyped(reduced ? 999 : 0);
    play("tick");
  };
  const speaking = typed < line.length && (step === 0 || step === 2);

  return (
    <div
      className={`hd hd-s${step}`}
      ref={root}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      aria-label="An interactive walk through Scout. Illustration with invented brands and posts."
      role="group"
    >
      <div className="hd-bar">
        <span className="hd-lights" aria-hidden>
          <i />
          <i />
          <i />
        </span>
        <span className="hd-url">scout · block-print kurta ads</span>
        <button type="button" className={`hd-sound ${sound ? "is-on" : ""}`} onClick={() => setSound(!sound)} aria-pressed={sound}>
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden fill="currentColor">
            <path d="M3 6h2.5L9 3v10L5.5 10H3z" />
            {sound ? <path d="M11 5.5a3.5 3.5 0 0 1 0 5M12.6 3.8a6 6 0 0 1 0 8.4" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" /> : <path d="m11 6 3 4m0-4-3 4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />}
          </svg>
          {sound ? "Sound on" : "Turn on sound"}
        </button>
        <span className="hd-tag">Illustration</span>
      </div>

      <div className="hd-body">
        <figure className="hd-phone" aria-label="The ad she was watching, frozen at 0:03">
          <div className="hd-phone-scale">
            <AdPhone captured />
          </div>
          <figcaption>
            <span className="num">0:03</span> when she spoke
          </figcaption>
        </figure>
        <div className="hd-voice">
          <div className="hd-voice-top">
            <span className={`hd-wave ${speaking ? "is-live" : ""}`} aria-hidden>
              {Array.from({ length: 14 }, (_, i) => (
                <i key={i} style={{ ["--i" as string]: i }} />
              ))}
            </span>
            <span className="hd-who">{step >= 2 ? "Next morning, revision 2" : "9:40 pm, Meera, Jaipur"}</span>
            <div className="hd-lang" role="radiogroup" aria-label="Language she speaks in">
              {LANGS.map(([k, label]) => (
                <button key={k} type="button" role="radio" aria-checked={lang === k} className={lang === k ? "is-on" : ""} onClick={() => {
                  setLang(k);
                  setPaused(true);
                  play("tick", 0.6);
                }}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          <p className={`hd-said ${lang === "hi" ? "is-deva" : ""}`} lang={lang === "hi" ? "hi" : lang === "hinglish" ? "hi-Latn" : "en"}>
            {SAID[lang].map((l) => (
              <span key={l} className="hd-said-room" aria-hidden>“{l}”</span>
            ))}
            <span className="hd-said-live">
              “{line.slice(0, typed)}
              {speaking ? <span className="caret" /> : "”"}
            </span>
          </p>
          <div className="hd-heard-wrap">
          <ul className="hd-heard hd-heard-room" aria-hidden>
            {HEARD[step >= 2 ? 0 : 1].map(([k, v, t]) => (
              <li key={k} className={`hd-chip ${t ? `c-${t}` : ""}`}>
                <i>{k}</i> {v}
              </li>
            ))}
          </ul>
          <ul className="hd-heard" aria-label="What Scout understood">
            {HEARD[step >= 2 ? 1 : 0].map(([k, v, t], i) => (
              <li key={`${step >= 2}${k}`} className={`hd-chip ${t ? `c-${t}` : ""} ${typed > 12 || reduced ? "on" : ""}`} style={{ transitionDelay: `${i * 80}ms` }}>
                <i>{k}</i> {v}
              </li>
            ))}
          </ul>
          </div>
        </div>

        <div className="hd-board">
          {COLS.map(([c, label]) => (
            <section key={c} className="hd-col" aria-label={label}>
              <h4>
                {label}
                <span className={`hd-spin ${step === 1 || (step === 2 && c === "ads") ? "is-on" : ""}`} aria-hidden />
              </h4>
              <div className="hd-cards">
                {EV.filter((e) => e.col === c).map((e, i) => (
                  <Card key={e.id} ev={e} step={step} i={i} />
                ))}
                {step === 0 && <span className="hd-ghost">{GHOST[c]}</span>}
              </div>
            </section>
          ))}
        </div>

        <p className="hd-receipt num" aria-live="polite">
          {step === 0 && <>Waiting for you to finish the sentence</>}
          {step === 1 && <>3 of 4 searches · inside your budget · every card linked to its source</>}
          {step >= 2 && (
            <>
              <b>Revision 2</b> 2 searches · 1 reused · 2 ads set aside, still in history
            </>
          )}
        </p>

        <div className={`hd-brief hd-reel ${step === 3 ? "on" : ""}`} aria-hidden={step !== 3}>
          <div className="hd-reel-frame" aria-label="The reel Scout made, three shots">
            {REEL.map(([t, line], i) => (
              <p key={t} className="hd-shot" style={{ ["--n" as string]: i }}>
                <small className="num">{t}</small>
                <span>{line}</span>
              </p>
            ))}
            <i className="hd-reel-bar" aria-hidden />
          </div>
          <div className="hd-reel-copy">
            <small>Reel · 30 s · 9:16 · Hinglish voice-over</small>
            <h4>Meera's shop, under ₹1,500</h4>
            <p>
              Opens on the block hitting the cloth, because buyers doubt it's real hand block<sup>1–3</sup>.
            </p>
            <span className="hd-brief-out">Storyboard · every line sourced · yours to post</span>
          </div>
        </div>
      </div>

      <ol className="hd-steps">
        {STEPS.map((s, i) => (
          <li key={s}>
            <button type="button" className={i === step ? "is-on" : i < step ? "is-done" : ""} onClick={() => go(i)} aria-current={i === step ? "step" : undefined}>
              <span className="hd-prog" aria-hidden>
                <i style={{ transform: `scaleX(${i < step ? 1 : i === step ? (reduced ? 1 : Math.min(1, elapsed / DUR[i]!)) : 0})` }} />
              </span>
              <span className="num">{i + 1}</span> {s}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
