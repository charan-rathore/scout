import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "../lib/hooks";
import { HOLD, demoFrame } from "./demo-beats";
import "../styles/hero-demo.css";

/**
 * The landing demo: she says it, Scout checks, the reel arrives with its receipts. It plays once when most of it is in
 * view, then holds on the finished reel. Hovering, pressing or focusing it pauses; letting go resumes where it stopped.
 * Every beat is the same box: whatever has not arrived is in place but invisible. Shop, posts and prices are invented.
 */

const SAID = "Yeh opening interesting hai. Find similar block-print kurta ads and check what buyers complain about.";
const HEARD = [["Product", "Block-print kurtas"], ["Angle", "Is it real hand block?"], ["Will research", "Ads · Reddit · Amazon.in"]] as const;
const CHECKS = ["Buyer posts", "Rival ads", "Prices on Amazon.in"] as const;
const POST = "How do I tell real hand block from screen print?";
const AD = "Printed by hand. Not by machine. ₹1,299";
/** The reel she gets back. */
const SHOTS = [["0–3 s", "Thap. The block hits the cloth."], ["3–9 s", "“Asli haath ka block. Dekh lo.”"], ["9–15 s", "Jaipur cotton, ₹1,199."]] as const;
const STEPS = ["Say it", "Scout checks", "Get the reel"] as const;
const WAVE = [14, 26, 40, 22, 48, 30, 16, 36, 24, 44, 20, 12, 28, 18];

export function HeroDemo() {
  const reduced = useReducedMotion();
  const panel = useRef<HTMLDivElement>(null);
  const clock = useRef(0);
  const [playing, setPlaying] = useState(() => demoFrame(0, SAID.length));
  const [inView, setInView] = useState(false);
  const [hover, setHover] = useState(false);
  const [touch, setTouch] = useState(false);
  const [focus, setFocus] = useState(false);
  const held = hover || touch || focus;
  // With reduced motion the finished state is the only state.
  const { beat, typed } = reduced ? demoFrame(Infinity, SAID.length) : playing;
  const running = !reduced && inView && !held && beat < HOLD;

  useEffect(() => {
    const io = new IntersectionObserver(([entry]) => {
      // 60% of the panel, or 60% of a screen too short to ever hold that much of it.
      if (entry) setInView(entry.intersectionRatio >= 0.6 || entry.intersectionRect.height >= innerHeight * 0.6);
    }, { threshold: Array.from({ length: 21 }, (_, i) => i / 20) });
    io.observe(panel.current!);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!running) return;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      // A hidden tab stops frames; the long one on return must not skip beats.
      clock.current += Math.min(100, Math.max(0, now - last));
      last = now;
      const next = demoFrame(clock.current, SAID.length);
      setPlaying((was) => (was.beat === next.beat && was.typed === next.typed ? was : next));
      if (next.beat < HOLD) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [running]);

  const step = beat < 2 ? 0 : beat < 4 ? 1 : 2;
  const on = (shown: boolean) => (shown ? " is-on" : "");
  return (
    <div
      ref={panel}
      className={`hd${held ? " is-held" : ""}`}
      data-beat={beat + 1}
      role="group"
      aria-label={reduced ? "Demo of Scout, with an invented shop" : "Demo of Scout, with an invented shop. It pauses while focused."}
      aria-describedby="hd-text"
      tabIndex={reduced ? undefined : 0}
      onPointerEnter={(e) => { if (e.pointerType === "mouse") setHover(true); }}
      onPointerLeave={() => { setHover(false); setTouch(false); }}
      onPointerDown={(e) => { if (e.pointerType !== "mouse") setTouch(true); }}
      onPointerUp={() => setTouch(false)}
      onPointerCancel={() => setTouch(false)}
      onContextMenu={(e) => e.preventDefault()}
      onFocus={(e) => setFocus(e.currentTarget.matches(":focus-visible"))}
      onBlur={() => setFocus(false)}
    >
      <div className="hd-view" aria-hidden="true">
        <div className="hd-head">
          <span>9:40 pm, Meera, Jaipur</span>
          <span className="hd-tags">
            {held && !reduced && beat < HOLD && <span className="hd-tag hd-paused">Paused</span>}
            <span className="hd-tag">Illustration</span>
          </span>
        </div>
        <p className="hd-said" lang="hi-Latn">
          “{SAID.slice(0, typed)}
          <span className={typed < SAID.length ? "hd-unsaid" : undefined}>{SAID.slice(typed)}”</span>
        </p>
        <div className="hd-stage">
          <div className={`hd-layer hd-listen${on(beat === 0)}`}>
            <span className="hd-wave">
              {WAVE.map((height, i) => <i key={i} style={{ height, ["--i" as string]: i }} />)}
            </span>
            <b>Listening</b>
          </div>
          <div className={`hd-layer hd-rows${on(beat === 1)}`}>
            <b>What Scout understood</b>
            {HEARD.map(([label, value]) => <p key={label}><small>{label}</small>{value}</p>)}
          </div>
          <div className={`hd-layer hd-rows${on(beat === 2 || beat === 3)}`}>
            <b>Scout is checking</b>
            {CHECKS.map((label, i) => (
              <p key={label}><small>{label}</small>{i === 0 ? "Found" : beat < 3 ? "Searching" : i === 1 ? "Found" : "Checked"}</p>
            ))}
          </div>
          <div className={`hd-layer hd-reel${on(beat >= 4)}`}>
            <ol>
              {SHOTS.map(([time, line], i) => (
                <li key={time} className={on(beat >= HOLD || (beat === 4 && i < 2)).trim()}>
                  <small>{time}</small>
                  <span>{line}</span>
                  {i === 2 && <em>Your price</em>}
                </li>
              ))}
            </ol>
          </div>
        </div>
        <div className="hd-slot hd-post">
          <span className="hd-wait">Buyer posts, quoted word for word</span>
          <div className={`hd-card${on(beat >= 2)}`}>
            <b className="hd-voice">
              <svg viewBox="0 0 24 24" width="18" height="18"><path d="M12 20s-8-4.9-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 9c0 6.1-8 11-8 11z" /></svg>
              Buyer post · r/jaipur
            </b>
            <p>“{POST}”</p>
            <small>invented example</small>
          </div>
        </div>
        <div className="hd-slot hd-ad">
          <span className="hd-wait">Rival ads land here, each with its library link</span>
          <div className={`hd-card${on(beat >= 3)}`}>
            <b>
              <svg viewBox="0 0 24 24" width="18" height="18"><rect x="3" y="3" width="18" height="18" rx="5" /><path d="m10 8.5 5.5 3.5-5.5 3.5z" /></svg>
              Rival ad · Sanganer Studio
            </b>
            <p>{AD}</p>
            <small>invented example</small>
          </div>
        </div>
        <ol className="hd-steps">
          {STEPS.map((name, i) => (
            <li key={name} className={`${i <= step ? "is-done" : ""}${i === step ? " is-now" : ""}`}>{name}</li>
          ))}
        </ol>
      </div>
      <div id="hd-text" className="sr-only">
        <p>Illustration with an invented shop, not a real customer. At 9:40 pm Meera in Jaipur says: <span lang="hi-Latn">“{SAID}”</span></p>
        <p>Scout understood: {HEARD.map(([label, value]) => `${label}: ${value}`).join(". ")}.</p>
        <p>It finds a buyer post on r/jaipur: “{POST}” It finds a rival ad from Sanganer Studio: “{AD}” It checks prices on Amazon.in.</p>
        <p>The reel has three shots. {SHOTS.map(([time, line], i) => `${time}: ${line}${i === 2 ? " (your price)" : ""}`).join(" ")}</p>
      </div>
    </div>
  );
}
