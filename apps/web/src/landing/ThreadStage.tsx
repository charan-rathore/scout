import { useMemo } from "react";
import { ArcPath, clamp, easeOutCubic, invEaseOutCubic, lerp, line, remap, speechEnvelope, spring, type Pt } from "../lib/motion";
import { useElementWidth, useReducedMotion, useTimeline } from "../lib/hooks";

/* ------------------------------------------------------------------ script */

const SAY_1 = "Yeh opening interesting hai. Find similar Indian sunscreen ads and check if customers complain about white cast.";
const SAY_2 = "Actually, only products under ₹500. Keep the customer research.";

const T = {
  dict1: [0.9, 3.9] as const,
  pin: 4.1,
  thread1: [4.4, 6.1] as const,
  dict2: [7.4, 9.8] as const,
  rewind: 10.1,
  thread2: [10.5, 11.9] as const,
  end: 13.2,
};

type Kind = "ad" | "post" | "pattern" | "hypothesis";
interface Card {
  id: string;
  kind: Kind;
  title: string;
  meta: string;
  slot: number;
  life: "both" | "r1" | "r2";
}

const CARDS: Card[] = [
  { id: "c1", kind: "ad", title: "Invisible in 10 seconds", meta: "Kesari Skin · ₹349", slot: 0, life: "both" },
  { id: "c2", kind: "ad", title: "No ghost face. Ever.", meta: "Sunveil · ₹549", slot: 1, life: "r1" },
  { id: "c3", kind: "ad", title: "Dermatologist recommended", meta: "Lumière Derm · ₹1,150", slot: 2, life: "r1" },
  { id: "c4", kind: "post", title: "“Every sunscreen under 500 leaves a white cast on me”", meta: "r/IndianSkincareAddicts", slot: 3, life: "both" },
  { id: "c5", kind: "post", title: "“White cast vs sticky feel: which do you hate more?”", meta: "r/IndianSkincareAddicts", slot: 4, life: "both" },
  { id: "c6", kind: "pattern", title: "4 of 6 customer posts mention white cast", meta: "Pattern across sources", slot: 5, life: "both" },
  { id: "c7", kind: "ad", title: "Built for humidity", meta: "Monsoon Botanica · ₹299", slot: 1, life: "r2" },
  { id: "c8", kind: "hypothesis", title: "Name the white cast in the first 3 seconds", meta: "Experiment to test", slot: 2, life: "r2" },
];

const KIND_LABEL: Record<Kind, string> = { ad: "Comparable ad", post: "Customer said", pattern: "Inferred", hypothesis: "Hypothesis" };

/* ------------------------------------------------------------------ layout */

interface Rect { x: number; y: number; w: number; h: number }
interface Layout {
  h: number;
  wide: boolean;
  reel: Rect;
  dict: Rect;
  slots: Rect[];
  shelf: Rect[];
  pin: Pt;
  path1: ArcPath;
  path2: ArcPath;
  /** where each slot's tether meets the thread, as arc length on path1 / path2 */
  anchors1: number[];
  anchors2: number[];
  /** which edge of the card the tether attaches to */
  attach: (r: Rect) => Pt;
}

// the playhead position when the user spoke: ad time at the pin (≈0:03) of 0:15
const PLAY_FRAC = (4.1 * 0.75) / 15;
/** Where the playhead sits on the reel's progress bar (matches .reel-bar in CSS). */
const playhead = (r: { x: number; y: number; w: number; h: number }) => ({ x: r.x + 14 + (r.w - 28) * PLAY_FRAC, y: r.y + r.h - 22.5 });

function layout(w: number): Layout {
  if (w >= 860) {
    const reelW = clamp(w * 0.21, 200, 250);
    const reel = { x: 0, y: 0, w: reelW, h: Math.round((reelW * 16) / 9) };
    const ax = reelW + 104;
    const aw = w - ax;
    const dict = { x: ax, y: 0, w: aw, h: 66 };
    const gap = 16;
    const cw = (aw - gap * 2) / 3;
    const ch = 112;
    const row0 = 104;
    const yT = row0 + ch + 38;
    const row1 = yT + 38;
    const slots = [0, 1, 2, 3, 4, 5].map((i) => ({ x: ax + (i % 3) * (cw + gap), y: i < 3 ? row0 : row1, w: cw, h: ch }));
    const shelfY = row1 + ch + 34;
    const sw = cw * 0.72;
    const shelf = [0, 1].map((i) => ({ x: w - (sw + 12) * (2 - i) + 12, y: shelfY, w: sw, h: ch * 0.72 }));
    const pin = playhead(reel);
    // The thread is pulled out of the moment: it runs along the unplayed timeline,
    // leaves the reel at the bar, then S-curves up into the evidence.
    const exit = { x: reel.x + reel.w + 8, y: pin.y };
    const mk = (dy: number, sag: number) =>
      new ArcPath([
        line(pin, { x: reel.x + reel.w - 14, y: pin.y }),
        [{ x: reel.x + reel.w - 14, y: pin.y }, { x: exit.x, y: pin.y }, { x: exit.x + 20, y: pin.y }, { x: exit.x + 30, y: pin.y - 8 }],
        [{ x: exit.x + 30, y: pin.y - 8 }, { x: exit.x + 62, y: pin.y - 40 }, { x: ax - 64, y: yT + dy }, { x: ax - 10, y: yT + dy }],
        [{ x: ax - 10, y: yT + dy }, { x: ax + aw * 0.33, y: yT + dy + sag }, { x: ax + aw * 0.66, y: yT + dy - sag }, { x: w - 2, y: yT + dy }],
      ]);
    const path1 = mk(0, 16);
    const path2 = mk(9, -12);
    const cx = (r: Rect) => r.x + r.w / 2;
    const anchors = (p: ArcPath) => slots.map((r) => p.distanceNear({ x: cx(r), y: yT }));
    return {
      h: Math.max(reel.h + 24, shelfY + ch * 0.72 + 8),
      wide: true,
      reel,
      dict,
      slots,
      shelf,
      pin,
      path1,
      path2,
      anchors1: anchors(path1),
      anchors2: anchors(path2),
      attach: (r) => ({ x: cx(r), y: r.y < yT ? r.y + r.h : r.y }),
    };
  }
  // narrow: reel on top, thread runs down the left edge, cards stack
  const reelW = Math.min(190, w * 0.5);
  const reel = { x: (w - reelW) / 2, y: 0, w: reelW, h: Math.round((reelW * 16) / 9) };
  const lx = 30;
  const dict = { x: lx + 14, y: reel.h + 52, w: w - lx - 14, h: 104 };
  const top = dict.y + dict.h + 28;
  const ch = 118;
  const gap = 12;
  const slots = [0, 1, 2, 3, 4, 5].map((i) => ({ x: lx + 14, y: top + i * (ch + gap), w: w - lx - 14, h: ch }));
  const bottom = top + 6 * (ch + gap);
  const sw = (w - lx - 14) * 0.84;
  const shelf = [0, 1].map((i) => ({ x: lx + 14, y: bottom + 30 + i * (ch * 0.84 + 8), w: sw, h: ch * 0.84 }));
  const pin = playhead(reel);
  const mk = (dx: number) =>
    new ArcPath([
      [pin, { x: pin.x, y: pin.y + 70 }, { x: lx + dx, y: pin.y + 20 }, { x: lx + dx, y: pin.y + 90 }],
      line({ x: lx + dx, y: pin.y + 90 }, { x: lx + dx, y: top - 10 }),
      line({ x: lx + dx, y: top - 10 }, { x: lx + dx, y: bottom }),
    ]);
  const path1 = mk(0);
  const path2 = mk(7);
  const anchors = (p: ArcPath, dx: number) => slots.map((r) => p.distanceNear({ x: lx + dx, y: r.y + r.h / 2 }));
  return {
    h: bottom + 30 + 2 * (ch * 0.84 + 8) + 8,
    wide: false,
    reel,
    dict,
    slots,
    shelf,
    pin,
    path1,
    path2,
    anchors1: anchors(path1, 0),
    anchors2: anchors(path2, 7),
    attach: (r) => ({ x: r.x, y: r.y + r.h / 2 }),
  };
}

/* ------------------------------------------------------------------ timing */

/** The moment the drawing thread reaches arc length s: cards appear exactly as it passes them. */
const passTime = (s: number, total: number, [t0, t1]: readonly [number, number]) => t0 + (t1 - t0) * invEaseOutCubic(s / total);
const drawn = (t: number, total: number, [t0, t1]: readonly [number, number]) => total * easeOutCubic((t - t0) / (t1 - t0));

function words(text: string, t: number, [t0, t1]: readonly [number, number]) {
  const ws = text.split(" ");
  const per = (t1 - t0) / ws.length;
  return ws.map((w, i) => ({ w, a: clamp((t - t0 - i * per) / 0.16) }));
}

/* ------------------------------------------------------------------ view */

export function ThreadStage() {
  const reduced = useReducedMotion();
  const { ref: sizeRef, w } = useElementWidth<HTMLDivElement>();
  const { t, playing, restart, ref: clockRef } = useTimeline(T.end, { reduced });
  const L = useMemo(() => layout(w), [w]);

  const len1 = L.path1.length;
  const len2 = L.path2.length;
  const d1 = drawn(t, len1, T.thread1);
  const d2 = drawn(t, len2, T.thread2);
  const rewound = t >= T.rewind;
  const rev2Fade = remap(T.rewind, T.rewind + 0.5, 0, 1, t);

  // reel playback freezes at the moment of capture
  const adTime = Math.min(t, T.pin) * 0.75;
  const frozen = t >= T.pin;
  const pinDrop = spring(t - T.pin, 15, 0.55);

  const speaking1 = t >= T.dict1[0] && t <= T.dict1[1] + 0.2;
  const speaking2 = t >= T.dict2[0] && t <= T.dict2[1] + 0.2;
  const speaking = speaking1 || speaking2;
  const amp = speaking ? 1 : 0;

  const said = t < T.dict2[0] - 0.3 ? words(SAY_1, t, T.dict1) : words(SAY_2, t, T.dict2);
  const swap = remap(T.dict2[0] - 0.35, T.dict2[0] - 0.05, 1, 0, t) + remap(T.dict2[0] - 0.05, T.dict2[0] + 0.2, 0, 1, t);
  const started = t >= T.dict1[0];

  const cardStyle = (c: Card) => {
    const slot = L.slots[c.slot]!;
    let x = slot.x, y = slot.y, s = 1, o = 0, z = 1;
    let state: "hidden" | "on" | "set-aside" | "retained" | "new" = "hidden";
    if (c.life !== "r2") {
      const tA = passTime(L.anchors1[c.slot]!, len1, T.thread1);
      const p = spring(t - tA, 17, 0.68);
      o = clamp((t - tA) / 0.2);
      y += (1 - p) * 16;
      s = 0.965 + 0.035 * p;
      state = o > 0 ? "on" : "hidden";
      if (c.life === "r1" && rewound) {
        const i = c.slot - 1;
        const q = spring(t - (T.rewind + i * 0.1), 10, 0.82);
        const sh = L.shelf[i]!;
        x = lerp(x, sh.x, q);
        y = lerp(y, sh.y, q);
        s = lerp(1, sh.w / slot.w, q);
        z = 0;
        state = "set-aside";
      }
      if (c.life === "both" && t >= passTime(L.anchors2[c.slot]!, len2, T.thread2)) state = "retained";
    } else {
      const tA = passTime(L.anchors2[c.slot]!, len2, T.thread2);
      const p = spring(t - tA, 17, 0.68);
      o = clamp((t - tA) / 0.2);
      y += (1 - p) * 16;
      s = 0.965 + 0.035 * p;
      z = 2;
      state = o > 0 ? "new" : "hidden";
    }
    return { x, y, s, o, z, state };
  };

  const tether = (c: Card, cs: ReturnType<typeof cardStyle>) => {
    if (cs.o <= 0 || cs.state === "set-aside") return null;
    const r = { ...L.slots[c.slot]!, x: cs.x, y: cs.y };
    const end = L.attach(r);
    const onNew = c.life === "r2" || (c.life === "both" && cs.state === "retained");
    const k = c.life === "both" ? clamp(remap(T.thread2[0], T.thread2[1], 0, 1, t)) : onNew ? 1 : 0;
    const a1 = L.path1.at(L.anchors1[c.slot]!);
    const a2 = L.path2.at(L.anchors2[c.slot]!);
    const a = c.life === "r2" ? a2 : { x: lerp(a1.x, a2.x, rewound ? k : 0), y: lerp(a1.y, a2.y, rewound ? k : 0) };
    return { a, end, o: cs.o };
  };

  const statusRev = rewound ? 2 : 1;
  const r1Count = CARDS.filter((c) => c.life !== "r2" && t >= passTime(L.anchors1[c.slot]!, len1, T.thread1)).length;

  return (
    <figure className="stage" ref={clockRef} aria-label="Animated walkthrough: capture an ad, speak a question, get evidence, change your mind">
      <div className="stage-canvas" ref={sizeRef} style={{ height: L.h }}>
        {/* the ad being watched */}
        <div className={`reel ${frozen ? "is-frozen" : ""}`} style={{ left: L.reel.x, top: L.reel.y, width: L.reel.w, height: L.reel.h }} aria-hidden>
          <div className="reel-sky" style={{ transform: `translateY(${-adTime * 6}px)` }} />
          <div className="reel-sun" style={{ transform: `translate(${adTime * 4}px, ${adTime * 3}px) scale(${1 + adTime * 0.04})` }} />
          <div className="reel-brand">Kesari Skin</div>
          <div className="reel-tube" style={{ transform: `translateY(${(1 - easeOutCubic(adTime / 1.6)) * 120}px) rotate(${-8 + adTime * 2}deg)` }}>
            <span>SPF 50</span>
          </div>
          <p className="reel-caption" style={{ opacity: clamp(remap(0.2, 0.6, 0, 1, adTime) - remap(1.9, 2.2, 0, 1, adTime)) }}>
            Tired of the white cast?
          </p>
          <p className="reel-caption" style={{ opacity: remap(2.2, 2.6, 0, 1, adTime) }}>
            Invisible in 10 seconds.
          </p>
          <div className="reel-bar">
            <i style={{ width: `${(adTime / 15) * 100}%` }} />
          </div>
          <div className="reel-time num">0:{String(Math.floor(adTime)).padStart(2, "0")} / 0:15</div>
          <div className="reel-capture" style={{ opacity: remap(T.pin, T.pin + 0.25, 0, 1, t) }}>
            Captured at 0:03
          </div>
        </div>

        {/* dictation */}
        <div className={`dict ${speaking ? "is-speaking" : ""}`} style={{ left: L.dict.x, top: L.dict.y, width: L.dict.w, minHeight: L.dict.h }}>
          <div className="dict-mic" aria-hidden>
            <svg viewBox="0 0 48 24" width="48" height="24">
              {Array.from({ length: 9 }, (_, i) => {
                const env = amp * speechEnvelope(t * 1.1 + i * 0.13, i);
                const hgt = 3 + env * 18 * (0.6 + 0.4 * Math.sin(i * 1.7 + t * 7) ** 2);
                return <rect key={i} x={i * 5.3} y={12 - hgt / 2} width="3" height={hgt} rx="1.5" />;
              })}
            </svg>
          </div>
          <p className="dict-text" style={{ opacity: started ? clamp(swap) : 1 }} lang="hi-Latn">
            {started ? said.map(({ w: word, a }, i) => <span key={i} style={{ opacity: a, filter: `blur(${(1 - a) * 3}px)` }}>{word} </span>) : <span className="dict-placeholder">What caught your attention?</span>}
          </p>
        </div>

        {/* threads, tethers, pin */}
        <svg className="stage-svg" width={w} height={L.h} aria-hidden>
          <defs>
            <filter id="soft" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="2.2" />
            </filter>
          </defs>
          <path d={L.path1.toD()} className="thread-ghost" />
          <path
            d={L.path1.toD()}
            className={`thread ${rewound ? "is-history" : ""}`}
            style={{ strokeDasharray: rewound ? `3 6` : `${d1} ${len1 + 10}`, opacity: rewound ? lerp(1, 0.45, rev2Fade) : 1 }}
          />
          {rewound && <path d={L.path2.toD()} className="thread thread-2" style={{ strokeDasharray: `${d2} ${len2 + 10}` }} />}
          {/* glowing tip while drawing */}
          {t > T.thread1[0] && t < T.thread1[1] + 0.2 && (() => {
            const p = L.path1.at(d1);
            return <circle cx={p.x} cy={p.y} r="6" className="tip" filter="url(#soft)" />;
          })()}
          {t > T.thread2[0] && t < T.thread2[1] + 0.2 && (() => {
            const p = L.path2.at(d2);
            return <circle cx={p.x} cy={p.y} r="6" className="tip" filter="url(#soft)" />;
          })()}
          {CARDS.map((c) => {
            const cs = cardStyle(c);
            const th = tether(c, cs);
            if (!th) return null;
            return (
              <g key={c.id} style={{ opacity: th.o }}>
                <line x1={th.a.x} y1={th.a.y} x2={th.end.x} y2={th.end.y} className="tether" />
                <circle cx={th.a.x} cy={th.a.y} r="4.5" className={`bead bead-${c.kind}`} />
              </g>
            );
          })}
          <g style={{ transform: `translate(${L.pin.x}px, ${L.pin.y - (1 - pinDrop) * 46}px)`, opacity: clamp((t - T.pin) * 6) }}>
            <circle r={9 + 10 * clamp(t - T.pin - 0.2) * (1 - clamp(t - T.pin - 0.2))} className="pin-ring" style={{ opacity: 1 - clamp((t - T.pin - 0.2) * 1.2) }} />
            <circle r="7" className="pin" />
          </g>
        </svg>

        {/* evidence */}
        {CARDS.map((c) => {
          const cs = cardStyle(c);
          if (cs.o <= 0) return null;
          const r = L.slots[c.slot]!;
          return (
            <article
              key={c.id}
              className={`ev ev-${c.kind} is-${cs.state}`}
              style={{ width: r.w, minHeight: r.h, opacity: cs.o, zIndex: cs.z, transform: `translate(${cs.x}px, ${cs.y}px) scale(${cs.s})` }}
            >
              <div className="ev-kind">
                {KIND_LABEL[c.kind]}
                {cs.state === "retained" && <span className="ev-flag">Retained</span>}
                {cs.state === "set-aside" && <span className="ev-flag">Over ₹500</span>}
                {cs.state === "new" && <span className="ev-flag">New in revision 2</span>}
              </div>
              <h3 className="ev-title">{c.title}</h3>
              <p className="ev-meta">{c.meta}</p>
            </article>
          );
        })}
        {rewound && (
          <div className="shelf-label" style={{ left: L.shelf[0]!.x, top: L.shelf[0]!.y - 22, opacity: rev2Fade }}>
            Set aside for this revision, still in history
          </div>
        )}
      </div>

      <figcaption className="stage-status">
        <span className={`rev-chip ${statusRev === 2 ? "is-2" : ""}`}>
          <b className="num">Revision {statusRev}</b>
          {statusRev === 1 ? (
            <span className="num">{r1Count ? `${r1Count} findings from 2 searches` : started ? "Listening" : "Ready"}</span>
          ) : (
            <span className="num">Customer research retained. 1 search refreshed, 1 added.</span>
          )}
        </span>
        <span className="stage-note">Illustration with invented brands and sample data.</span>
        <button className="btn btn-quiet stage-replay" onClick={restart} disabled={playing} aria-label="Replay the walkthrough">
          {playing ? "Playing" : "Replay"}
        </button>
      </figcaption>
    </figure>
  );
}
