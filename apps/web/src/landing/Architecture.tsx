import { siMeta, siReddit } from "simple-icons";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useReducedMotion } from "../lib/hooks";
import { springEasing } from "../lib/motion";
import { Odometer } from "./Metrics";
import { BriefIcon, RewindIcon, SearchIcon, UnderstandIcon } from "./Icons";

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

const API = (import.meta.env.VITE_SCOUT_API as string | undefined) ?? "";
const fmt = (n: number) => n.toLocaleString("en-IN");

/** Polls the content-free counters (GET /v1/stats) every 3 s while the tab is visible. */
function useStats() {
  const [t, setT] = useState<Totals | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "offline">("loading");
  useEffect(() => {
    let alive = true, timer = 0;
    const tick = async () => {
      try {
        const r = await fetch(`${API}/v1/stats`);
        if (!r.ok) throw new Error();
        const body = (await r.json()) as Totals;
        if (alive) setT(body), setState("ok");
      } catch {
        if (alive) setState("offline");
      }
      if (alive) timer = window.setTimeout(tick, document.hidden ? 15000 : 3000);
    };
    void tick();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, []);
  return { t: state === "ok" ? t : null, state };
}

interface Node {
  id: string;
  icon: ReactNode;
  title: string;
  line: string;
  stat: (t: Totals) => string;
  label: string;
}

const NODES: Node[] = [
  { id: "speak", icon: <img src="/brand/wispr-flow.png" alt="" width={28} height={28} className="arch-wispr" />, title: "You speak", line: "English, हिन्दी or Hinglish, through the mic or Wispr Flow.", stat: (t) => fmt(t.revisions), label: "instructions heard" },
  { id: "understand", icon: <UnderstandIcon />, title: "Understand", line: "A Sarvam model proposes the change. Rules check every number and exclusion.", stat: (t) => fmt(t.investigations), label: "investigations" },
  { id: "rewind", icon: <RewindIcon />, title: "Rewind", line: "Each sentence is a new revision. Only research that depends on the change runs again.", stat: (t) => fmt(t.savedByReuse), label: "searches skipped by reuse" },
  { id: "search", icon: <SearchIcon />, title: "Search", line: "Bounded calls to public sources, inside the budget you set.", stat: (t) => fmt(t.externalCalls), label: "searches made" },
  { id: "brief", icon: <BriefIcon />, title: "Receipts and brief", line: "Every card keeps its link, time and label. Brief, vault, Google Docs, storyboard.", stat: (t) => fmt(Object.values(t.evidence).reduce((a, b) => a + b, 0)), label: "findings with receipts" },
];
const SOURCES = [
  ["Meta Ad Library", "comparable_ads", "var(--ink)"],
  ["Reddit", "consumer_discussions", "var(--indigo)"],
  ["Amazon.in", "price_check", "var(--haldi)"],
] as const;

/**
 * The connectors are measured from the laid-out cards, so the diagram is real CSS layout
 * (it reflows to a column on phones) with SVG drawn on top. Each edge carries a looping packet;
 * when the server's search count rises, a burst runs along the source edges.
 */
function useEdges(root: React.RefObject<HTMLDivElement | null>) {
  const [paths, setPaths] = useState<Array<{ id: string; d: string; cls: string }>>([]);
  const [box, setBox] = useState({ w: 1, h: 1 });
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      const at = (sel: string) => {
        const n = el.querySelector(sel);
        if (!n) return null;
        const b = n.getBoundingClientRect();
        return { l: b.left - r.left, t: b.top - r.top, r: b.right - r.left, b: b.bottom - r.top, cx: b.left - r.left + b.width / 2, cy: b.top - r.top + b.height / 2 };
      };
      const out: Array<{ id: string; d: string; cls: string }> = [];
      const link = (a: ReturnType<typeof at>, b: ReturnType<typeof at>, id: string, cls = "") => {
        if (!a || !b) return;
        // decided per pair, from where the two cards actually are: side by side, or one under the other
        if (b.l < a.r) {
          const x0 = a.cx, y0 = a.b, x1 = b.cx, y1 = b.t, k = (y1 - y0) / 2;
          out.push({ id, cls, d: `M${x0},${y0} C${x0},${y0 + k} ${x1},${y1 - k} ${x1},${y1}` });
        } else {
          const x0 = a.r, y0 = a.cy, x1 = b.l, y1 = b.cy, k = Math.max(24, (x1 - x0) / 2);
          out.push({ id, cls, d: `M${x0},${y0} C${x0 + k},${y0} ${x1 - k},${y1} ${x1},${y1}` });
        }
      };
      link(at('[data-n="speak"]'), at('[data-n="understand"]'), "e1");
      link(at('[data-n="understand"]'), at('[data-n="rewind"]'), "e2");
      link(at('[data-n="rewind"]'), at('[data-n="search"]'), "e3");
      SOURCES.forEach((_, i) => {
        link(at('[data-n="search"]'), at(`[data-s="${i}"]`), `s${i}`, `src src-${i}`);
        link(at(`[data-s="${i}"]`), at('[data-n="brief"]'), `b${i}`, `src src-${i}`);
      });
      setPaths(out);
      setBox({ w: r.width, h: r.height });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [root]);
  return { paths, box };
}

export function Architecture({ standalone = false }: { standalone?: boolean } = {}) {
  const H = standalone ? "h1" : "h2";
  const { t, state } = useStats();
  const reduced = useReducedMotion();
  const flow = useRef<HTMLDivElement>(null);
  const { paths, box } = useEdges(flow);
  const [burst, setBurst] = useState(0);
  const prevCalls = useRef<number | null>(null);
  useEffect(() => {
    if (!t) return;
    if (prevCalls.current !== null && t.externalCalls > prevCalls.current) setBurst((b) => b + 1);
    prevCalls.current = t.externalCalls;
  }, [t]);

  return (
    <section className="arch" id="under-the-hood" aria-labelledby="arch-h" style={{ ["--odo-ease" as string]: springEasing(11, 0.55, 1.2, 60) }}>
      <header className="sec-head">
        <p className="eyebrow">Under the hood, live</p>
        <H id="arch-h">One sentence in. A sourced answer out.</H>
        <p className="sec-lede">
          This is the real pipeline behind the page. The counts beside each step come from this Scout server and refresh every few seconds. They're counts only: nobody's research is shown.{standalone && " Provider costs are in US dollars, as the providers bill them."}
        </p>
        <p className="arch-status">
          <span className={`live-dot is-${state}`} />
          {state === "ok" ? (t!.mode === "live" ? "Live research on this server" : "This server is in replay mode") : state === "offline" ? "Counts appear when the live server answers" : "Connecting"}
          {t && <span className="num"> · ${(t.costMicroUsd / 1e6).toFixed(4)} spent on data so far</span>}
        </p>
      </header>

      <div className="arch-flow" ref={flow}>
        <svg className="arch-edges" width={box.w} height={box.h} viewBox={`0 0 ${box.w} ${box.h}`} aria-hidden>
          {paths.map((p) => (
            <path key={p.id} id={`arch-${p.id}`} d={p.d} className={`arch-edge ${p.cls}`} />
          ))}
          {/* SMIL animations ignore the CSS reduced-motion rule, so with that preference there are no moving packets or bursts at all */}
          {!reduced && paths.map((p, i) => (
            <circle key={`${p.id}-pk`} r="4" className={`arch-packet ${p.cls}`}>
              <animateMotion dur={`${2.6 + (i % 3) * 0.4}s`} begin={`${-i * 0.7}s`} repeatCount="indefinite" rotate="auto">
                <mpath href={`#arch-${p.id}`} />
              </animateMotion>
            </circle>
          ))}
          {/* a burst on the source edges whenever the server's search count goes up */}
          {!reduced && burst > 0 &&
            paths
              .filter((p) => p.id.startsWith("s"))
              .map((p) => (
                <circle key={`${p.id}-burst-${burst}`} r="6" className="arch-burst">
                  <animateMotion dur="0.9s" repeatCount="1" fill="freeze">
                    <mpath href={`#arch-${p.id}`} />
                  </animateMotion>
                  <animate attributeName="opacity" values="1;1;0" dur="0.9s" fill="freeze" />
                </circle>
              ))}
        </svg>

        {NODES.map((n, i) => {
          const v = t ? n.stat(t) : "–", label = n.label;
          const node = (
            <article key={n.id} className="arch-node" data-n={n.id} style={{ ["--d" as string]: `${i * 90}ms` }}>
              <span className="arch-ico">{n.icon}</span>
              <h3>
                <span className="num arch-i">{i + 1}</span> {n.title}
              </h3>
              <p>{n.line}</p>
              <p className="arch-stat">
                <b className="num">{t ? <Odometer value={v} go /> : v}</b> <span>{label}</span>
              </p>
            </article>
          );
          if (n.id !== "search") return node;
          return [
            node,
            <div key="sources" className="arch-sources" aria-label="Sources, fetched through Treg">
              {SOURCES.map(([name, k, color], s) => (
                <span key={name} className="arch-src" data-s={s} style={{ ["--c" as string]: color }}>
                  <SourceMark name={name} />
                  {name}
                  <b className="num">{t ? fmt(t.evidence[k] ?? 0) : "–"}</b>
                </span>
              ))}
              <a className="arch-treg" href="https://treg.to" target="_blank" rel="noreferrer">
                Fetched through <b>Treg</b>
              </a>
            </div>,
          ];
        })}
      </div>

      <div className="arch-proofs">
        <article className="proof">
          <h3>The model proposes. Rules decide.</h3>
          <p>A language model reads what you said. Deterministic code checks every price, brand and exclusion before anything runs, and takes over if the model is slow or wrong.</p>
          <pre className="proof-op" aria-label="Example of an understood change">
            <span className="k">revise</span> price ≤ <b>₹1,500</b>
            {"\n"}
            <span className="k">keep</span> customer research
            {"\n"}
            <span className="k">refresh</span> comparable ads
            {"\n"}
            <span className="ok">✓ rules agree</span>
          </pre>
        </article>
        <article className="proof">
          <h3>Changing your mind is cheap.</h3>
          <p>Measured on a recorded run of the sunscreen journey (replay, not live). Restoring an earlier revision makes no new searches.</p>
          <ul className="proof-bars" aria-label="Searches per step in the recorded walkthrough">
            {[
              ["Same question, from scratch", 3, "is-full"],
              ["Spoken revision", 2, "is-rev"],
              ["Bring back revision 1", 0, "is-zero"],
            ].map(([k, n, c]) => (
              <li key={k as string} className={c as string}>
                <span>{k}</span>
                <i style={{ ["--w" as string]: `${((n as number) / 3) * 100}%` }} />
                <b className="num">{n}</b>
              </li>
            ))}
          </ul>
        </article>
        <article className="proof">
          <h3>You set the ceiling.</h3>
          <p>Every question has a search cap you can lower. The hosted server also stops at a daily spend cap of $0.50.</p>
          <dl className="proof-prices">
            <div>
              <dt>Ad search</dt>
              <dd className="num">$0.0011</dd>
            </div>
            <div>
              <dt>Reddit search</dt>
              <dd className="num">$0.0019</dd>
            </div>
            <div>
              <dt>Amazon.in search</dt>
              <dd className="num">$0.0135</dd>
            </div>
          </dl>
          <p className="proof-note">Per call, as billed by Treg on our live runs.</p>
        </article>
      </div>
    </section>
  );
}

/** Official brand marks from simple-icons where the brand publishes one; a plain wordmark where it does not (Amazon). */
function SourceMark({ name }: { name: string }) {
  const icon = name === "Reddit" ? siReddit : name.startsWith("Meta") ? siMeta : undefined;
  if (!icon) return <i className="arch-word" aria-hidden>a</i>;
  return (
    <svg className="arch-mark" viewBox="0 0 24 24" width="14" height="14" aria-hidden>
      <path d={icon.path} fill={`#${icon.hex}`} />
    </svg>
  );
}
