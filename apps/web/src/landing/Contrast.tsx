import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "../lib/hooks";
import { play } from "../lib/sound";

/** The nine jobs people do today, each one a browser tab. */
const TABS: Array<[tab: string, color: string, chore: string]> = [
  ["Screenshot 0:03.png", "#9aa0a6", "Screenshot the ad"],
  ["Ad Library", "#1877f2", "Find similar ads, one search at a time"],
  ["r/jaipur", "#ff4500", "Search Reddit for complaints"],
  ["ChatGPT", "#10a37f", "Re-explain what you saw"],
  ["ChatGPT (2)", "#10a37f", "Paste five links"],
  ["Amazon.in", "#ff9900", "Check prices by hand"],
  ["Notes", "#f4b400", "Copy the good bits"],
  ["Brief v3 FINAL", "#4285f4", "Write the brief"],
  ["Brief v3 FINAL (2)", "#4285f4", "Redo it all when the budget changes"],
];
const SAID = "Yeh opening interesting hai. Find similar block-print ads, and what buyers complain about.";

/**
 * Before and after as one small machine. Nine squeezed tabs close one by one (a tick each,
 * speeding up) and pour into a single voice note, which then types itself out. It plays once
 * when it scrolls into view and again on "Play it again". With reduced motion it shows the end.
 */
export function Contrast() {
  const reduced = useReducedMotion();
  const root = useRef<HTMLElement>(null);
  const [closed, setClosed] = useState(0);
  const [typed, setTyped] = useState(0);
  const [run, setRun] = useState(0);

  useEffect(() => {
    if (reduced) {
      setClosed(TABS.length);
      setTyped(SAID.length);
      return;
    }
    const el = root.current;
    if (!el) return;
    let timers: number[] = [];
    const start = () => {
      timers.forEach(clearTimeout);
      timers = [];
      setClosed(0);
      setTyped(0);
      let t = 500;
      TABS.forEach((_, i) => {
        t += 300 - i * 22; // the tabs close faster and faster
        timers.push(window.setTimeout(() => (setClosed(i + 1), play("tick", 0.8, root.current)), t));
      });
      t += 420;
      for (let c = 1; c <= SAID.length; c++) timers.push(window.setTimeout(() => setTyped(c), t + c * 22));
      timers.push(window.setTimeout(() => play("done", 1, root.current), t + SAID.length * 22 + 80));
    };
    const io = new IntersectionObserver(([e]) => {
      if (e?.isIntersecting) {
        start();
        io.disconnect();
      }
    }, { threshold: 0.35 });
    if (run === 0) io.observe(el);
    else start();
    return () => {
      io.disconnect();
      timers.forEach(clearTimeout);
    };
  }, [reduced, run]);

  const done = typed >= SAID.length;

  return (
    <section className="band contrast2" ref={root} aria-labelledby="contrast-h">
      <h2 id="contrast-h">Nine tabs, or one sentence.</h2>
      <div className="cx">
        <div className={`cx-browser ${closed >= TABS.length ? "is-empty" : ""}`} aria-label="Today: nine tabs for one question">
          <div className="cx-strip">
            <span className="cx-lights" aria-hidden>
              <i />
              <i />
              <i />
            </span>
            <ol className="cx-tabs">
              {TABS.map(([label, color], i) => (
                <li key={label} className={i < closed ? "is-gone" : i === closed ? "is-active" : ""} style={{ ["--c" as string]: color, ["--i" as string]: i }}>
                  <i aria-hidden>{label.replace(/^r\//, "r")[0]!.toUpperCase()}</i>
                  <span>{label}</span>
                </li>
              ))}
            </ol>
          </div>
          <ul className="cx-chores">
            {TABS.map(([label, , chore], i) => (
              <li key={label} className={i < closed ? "is-done" : ""}>
                {chore}
              </li>
            ))}
          </ul>
          <p className="cx-count num" aria-live="polite">
            {TABS.length - closed} tab{TABS.length - closed === 1 ? "" : "s"} open
          </p>
        </div>

        <div className={`cx-voice ${closed >= TABS.length ? "is-on" : ""}`}>
          <span className={`cx-mic ${closed >= TABS.length && !done ? "is-live" : ""}`} aria-hidden>
            <i />
            <i />
            <i />
            <i />
            <i />
          </span>
          {closed < TABS.length && typed === 0 && <p className="cx-wait">Scout sun raha hai…</p>}
          <p className="cx-said" lang="hi-Latn">
            “{SAID.slice(0, typed)}
            {done ? "”" : <span className="caret" />}
          </p>
          {done && (
            <ul className="cx-found" aria-label="What Scout found">
              <li style={{ animationDelay: "0ms" }}><b>12</b> similar ads</li>
              <li style={{ animationDelay: "120ms" }}><b>8</b> buyer complaints</li>
              <li style={{ animationDelay: "240ms" }}><b>4</b> prices checked</li>
              <li style={{ animationDelay: "360ms" }}>1 brief, every line sourced</li>
              <li className="cx-example" style={{ animationDelay: "480ms" }}>Example run, invented shop</li>
            </ul>
          )}
          <p className={`cx-then ${done ? "is-on" : ""}`}>Then, when the budget changes: “Only under ₹1,500. Keep the customer research.” Only the ads are searched again.</p>
          <button type="button" className="cx-replay" onClick={() => setRun((n) => n + 1)} disabled={!done}>
            Play it again
          </button>
        </div>
      </div>
    </section>
  );
}
