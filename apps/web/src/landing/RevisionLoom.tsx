import { useEffect, useMemo, useRef } from "react";
import { useReducedMotion } from "../lib/hooks";
import { play } from "../lib/sound";

/**
 * The live board's centrepiece: Scout's own history drawn as a tape of revisions.
 *
 * Each lane is an investigation. Dots are searches Scout paid for. A short fork is a spoken
 * revision. A gold arc that loops back is a search Scout reused instead of paying for again,
 * which is the whole point of Rewind. A playhead sweeps the tape; when it crosses a reuse arc,
 * the arc lights up (and clicks, if sound is on).
 *
 * The picture is built only from this server's content-free totals, laid out with a seeded
 * random so it is stable between polls and grows when the numbers grow. It never invents
 * events: every dot, fork and arc is one counted thing, up to the caps below.
 */
export interface LoomTotals {
  investigations: number;
  revisions: number;
  externalCalls: number;
  savedByReuse: number;
}

const W = 640;
const H = 340;
const PAD = { l: 26, r: 26, t: 34, b: 44 };
const CAP = { lanes: 6, searches: 72, reuse: 36, revisions: 24 };

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

type Dot = { lane: number; x: number };
type Arc = { lane: number; from: number; to: number };

export function layoutLoom(t: LoomTotals) {
  const lanes = Math.max(1, Math.min(CAP.lanes, t.investigations));
  const searches = Math.min(CAP.searches, t.externalCalls);
  const reuse = Math.min(CAP.reuse, t.savedByReuse);
  const revisions = Math.min(CAP.revisions, t.revisions);
  const r = rng(7);
  const x0 = PAD.l + 10; // lane labels sit at x0; events start after them
  const x1 = W - PAD.r - 10;
  const laneY = (i: number) => PAD.t + ((H - PAD.t - PAD.b) * (i + 0.5)) / lanes;

  const dots: Dot[] = [];
  for (let i = 0; i < searches; i++) {
    const lane = i % lanes;
    const k = Math.floor(i / lanes);
    const per = Math.ceil(searches / lanes);
    dots.push({ lane, x: x0 + 34 + ((x1 - x0 - 34) * (k + 0.35 + r() * 0.3)) / Math.max(1, per) });
  }
  const forks = Array.from({ length: revisions }, (_, i) => ({ lane: i % lanes, x: x0 + 34 + (x1 - x0 - 90) * (0.1 + r() * 0.8) }));
  const arcs: Arc[] = [];
  for (let i = 0; i < reuse; i++) {
    const lane = i % lanes;
    const own = dots.filter((d) => d.lane === lane);
    const from = own.length ? own[Math.floor(r() * own.length)]!.x : x0 + (x1 - x0) * r() * 0.6;
    const to = Math.min(x1, from + 60 + r() * 200);
    arcs.push({ lane, from, to });
  }
  return { lanes, laneY, dots, forks, arcs, x0, x1 };
}

export function RevisionLoom({ totals, empty }: { totals: LoomTotals | null; empty: string }) {
  const reduced = useReducedMotion();
  const svg = useRef<SVGSVGElement>(null);
  const L = useMemo(() => layoutLoom(totals ?? { investigations: 0, revisions: 0, externalCalls: 0, savedByReuse: 0 }), [totals]);

  useEffect(() => {
    const el = svg.current;
    if (!el || reduced) return;
    const head = el.querySelector<SVGLineElement>(".loom-head")!;
    const arcs = [...el.querySelectorAll<SVGPathElement>(".loom-arc")];
    const spans = arcs.map((a) => [Number(a.dataset.from), Number(a.dataset.to)] as const);
    const lit = new Set<number>();
    let raf = 0;
    const start = performance.now();
    const loop = (now: number) => {
      const u = (((now - start) / 9000) % 1 + 1) % 1;
      const x = L.x0 + (L.x1 - L.x0) * u;
      head.setAttribute("x1", x.toFixed(1));
      head.setAttribute("x2", x.toFixed(1));
      spans.forEach(([a, b], i) => {
        const on = x >= a && x <= b + 18;
        if (on && !lit.has(i)) {
          lit.add(i);
          arcs[i]!.classList.add("is-lit");
          if (x - a < 6) play("tick", 0.5);
        } else if (!on && lit.has(i)) {
          lit.delete(i);
          arcs[i]!.classList.remove("is-lit");
        }
      });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [L, reduced]);

  const has = !!totals && totals.externalCalls + totals.savedByReuse + totals.revisions > 0;

  return (
    <figure className="loom">
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={has ? `${totals!.investigations} investigations, ${totals!.externalCalls} paid searches, ${totals!.revisions} revisions and ${totals!.savedByReuse} reused searches, drawn as a tape` : empty}>
        <defs>
          <linearGradient id="loom-fade" x1="0" x2="1">
            <stop offset="0" stopColor="#141414" stopOpacity="1" />
            <stop offset="0.06" stopColor="#141414" stopOpacity="0" />
            <stop offset="0.94" stopColor="#141414" stopOpacity="0" />
            <stop offset="1" stopColor="#141414" stopOpacity="1" />
          </linearGradient>
        </defs>
        {/* sprocket holes: it is a tape you can rewind */}
        {Array.from({ length: 30 }, (_, i) => (
          <g key={i}>
            <rect className="loom-hole" x={12 + i * 21.4} y={10} width={9} height={6} rx={1.5} />
            <rect className="loom-hole" x={12 + i * 21.4} y={H - 16} width={9} height={6} rx={1.5} />
          </g>
        ))}
        {Array.from({ length: L.lanes }, (_, i) => (
          <g key={i}>
            <line className={`loom-lane ${has ? "" : "is-empty"}`} x1={L.x0 + 18} x2={L.x1} y1={L.laneY(i)} y2={L.laneY(i)} />
            {has && (
              <text className="loom-q" x={L.x0} y={L.laneY(i) + 4}>
                Q{i + 1}
              </text>
            )}
          </g>
        ))}
        {L.arcs.map((a, i) => {
          const y = L.laneY(a.lane);
          const h = 14 + Math.min(46, (a.to - a.from) * 0.22);
          return <path key={i} className="loom-arc" data-from={a.from} data-to={a.to} d={`M${a.to},${y} C${a.to},${y - h} ${a.from},${y - h} ${a.from},${y}`} style={{ animationDelay: `${i * 40}ms` }} />;
        })}
        {L.forks.map((f, i) => {
          const y = L.laneY(f.lane);
          return (
            <g key={i} className="loom-fork">
              <path d={`M${f.x},${y} C${f.x + 12},${y} ${f.x + 10},${y + 15} ${f.x + 24},${y + 15} h16`} />
              <circle cx={f.x + 42} cy={y + 15} r={3.2} />
            </g>
          );
        })}
        {L.dots.map((d, i) => (
          <circle key={i} className="loom-dot" cx={d.x} cy={L.laneY(d.lane)} r={4.2} style={{ animationDelay: `${i * 18}ms` }} />
        ))}
        <line className="loom-head" x1={L.x0} x2={L.x0} y1={22} y2={H - 26} />
        <rect x="0" y="0" width={W} height={H} fill="url(#loom-fade)" pointerEvents="none" />
        {!has && (
          <text className="loom-empty" x={W / 2} y={H / 2 + 5} textAnchor="middle">
            {empty}
          </text>
        )}
      </svg>
      <figcaption className="loom-key">
        <span><i className="k-dot" /> search paid for</span>
        <span><i className="k-arc" /> search reused</span>
        <span><i className="k-fork" /> spoken revision</span>
      </figcaption>
    </figure>
  );
}
