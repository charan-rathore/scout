import { useEffect, useRef, useState } from "react";
import { springEasing } from "../lib/motion";
import { useReducedMotion } from "../lib/hooks";
import { createGlobe } from "./globe";
import { Odometer } from "./Metrics";
import { appendReuseSample, reuseTrend } from "./reuse-trend";

interface Totals {
  investigations: number;
  revisions: number;
  runs: number;
  externalCalls: number;
  cacheHits: number;
  savedByReuse: number;
  costMicroUsd: number;
  evidence: Record<string, number>;
  mode: "live" | "replay";
  lastRunAt: string | null;
  at: string;
}

const KINDS: Array<[string, string, string]> = [
  ["comparable_ads", "Comparable ads", "var(--ink)"],
  ["consumer_discussions", "Customer voices", "var(--indigo)"],
  ["price_check", "Verified prices", "var(--haldi)"],
];
const API = (import.meta.env.VITE_SCOUT_API as string | undefined) ?? "";
const fmt = (n: number) => n.toLocaleString("en-IN");
const TREND_WIDTH = 180;
const TREND_HEIGHT = 36;

/**
 * "Scout, live": the BFCM-style board, fed by this server's real, content-free counters
 * (GET /v1/stats). Polls every 3 s while visible. When the API can't be reached it says
 * so instead of showing numbers it doesn't have.
 */
export function LiveBoard() {
  const reduced = useReducedMotion();
  const canvas = useRef<HTMLCanvasElement>(null);
  const root = useRef<HTMLElement>(null);
  const [t, setT] = useState<Totals | null>(null);
  const [reuse, setReuse] = useState<ReturnType<typeof appendReuseSample>>([]);
  const [state, setState] = useState<"loading" | "ok" | "offline">("loading");
  const [clock, setClock] = useState(() => new Date());

  useEffect(() => {
    if (!canvas.current) return;
    return createGlobe(canvas.current, { reduced, rings: ["SAY WHAT YOU SAW ✶ SAY WHAT YOU SAW ✶ ", "RECEIPTS ✶ REVISIONS ✶ RECEIPTS ✶ REVISIONS ✶ "] });
  }, [reduced]);

  useEffect(() => {
    let alive = true, timer = 0;
    const tick = async () => {
      try {
        const r = await fetch(`${API}/v1/stats`);
        if (!r.ok) throw new Error();
        const body = (await r.json()) as Totals;
        if (alive) {
          setT(body);
          setReuse((series) => appendReuseSample(series, body));
          setState("ok");
        }
      } catch {
        if (alive) setState("offline");
      }
      if (alive) timer = window.setTimeout(tick, document.hidden ? 15000 : 3000);
    };
    void tick();
    const c = setInterval(() => setClock(new Date()), 1000);
    return () => {
      alive = false;
      clearTimeout(timer);
      clearInterval(c);
    };
  }, []);

  const ev = t?.evidence ?? {};
  const maxEv = Math.max(1, ...KINDS.map(([k]) => ev[k] ?? 0));
  const show = state === "ok" && t;
  const trend = show ? reuseTrend(reuse, TREND_WIDTH, TREND_HEIGHT) : [];
  const point = trend[0];

  return (
    <section className="live" ref={root} aria-labelledby="live-h" style={{ ["--odo-ease" as string]: springEasing(11, 0.55, 1.2, 60) }}>
      <header className="live-head">
        <h2 id="live-h">Scout, live.</h2>
        <p className="live-status">
          <span className={`live-dot is-${state}`} />
          {state === "ok" ? (t!.mode === "live" ? "Live research" : "Replay mode") : state === "offline" ? "Server offline" : "Connecting"}
          <span className="num">{clock.toISOString().slice(11, 19)} UTC</span>
        </p>
      </header>
      <div className="live-grid">
        <div className="live-col">
          <div className="live-big">
            <span className="num">{show ? <Odometer value={fmt(t.externalCalls)} go /> : "–"}</span>
            <small>searches made</small>
          </div>
          <div className="live-big is-saved">
            <span className="num">{show ? <Odometer value={fmt(t.savedByReuse)} go /> : "–"}</span>
            <small>searches saved by reuse and cache</small>
            {point && (
              <svg className="live-trend" viewBox={`-3 -3 ${TREND_WIDTH + 6} ${TREND_HEIGHT + 6}`} role="img"
                aria-label="Searches saved across server readings since you opened this page">
                {trend.length === 1 ? (
                  <circle cx={point.x} cy={point.y} r="2.5" fill="currentColor" />
                ) : (
                  <polyline points={trend.map(({ x, y }) => `${x},${y}`).join(" ")} fill="none"
                    stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                )}
              </svg>
            )}
          </div>
          <dl className="live-mini">
            <div>
              <dt>Investigations</dt>
              <dd className="num">{show ? fmt(t.investigations) : "–"}</dd>
            </div>
            <div>
              <dt>Revisions</dt>
              <dd className="num">{show ? fmt(t.revisions) : "–"}</dd>
            </div>
            <div>
              <dt>Spent on data</dt>
              <dd className="num">{show ? `$${(t.costMicroUsd / 1e6).toFixed(4)}` : "–"}</dd>
            </div>
          </dl>
        </div>
        <canvas className="live-globe" ref={canvas} aria-label="A globe wrapped in the words Say what you saw, with research threads from Jaipur to Indian cities" role="img" />
        <div className="live-col">
          <h3>Evidence collected</h3>
          <ul className="live-bars">
            {KINDS.map(([k, label, color]) => (
              <li key={k}>
                <span className="live-bar" style={{ width: `${show ? ((ev[k] ?? 0) / maxEv) * 100 : 0}%`, background: color }}>
                  {label}
                </span>
                <b className="num">{show ? fmt(ev[k] ?? 0) : "–"}</b>
              </li>
            ))}
          </ul>
          <p className="live-note">
            {state === "offline"
              ? "Can't reach the Scout server right now, so no numbers are shown."
              : "Counted by this Scout server and refreshed every 3 seconds. Only counts, never anyone's research."}
          </p>
          <a className="btn btn-primary" href="/app?demo=sunscreen">
            Add to these numbers
          </a>
        </div>
      </div>
    </section>
  );
}
