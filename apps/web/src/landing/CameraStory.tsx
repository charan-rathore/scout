import { useEffect, useRef, useState } from "react";
import { Damped, catmullChain, clamp, lerp, smootherstep, springEasing, type Pt } from "../lib/motion";
import { useReducedMotion } from "../lib/hooks";
import { createCreature } from "./creature";

/** A koi in cream and marigold, swimming across the rani-pink set. */
const KOI = { body: ["#fff6ea", "#ffd9b8"] as [string, string], fin: "rgba(255,246,234,0.55)", spots: "#ff8a1f", eye: "#141414", trail: [255, 194, 51] as [number, number, number], shadow: "rgba(110,0,40,0.35)" };

/**
 * The story as a camera move over one research canvas (think Figma, but filmed).
 *
 * Game-camera rig, in three layers:
 *  1. Rail: scroll progress → a point on a centripetal Catmull-Rom spline through
 *     the chapter keyframes. Each chapter holds, then travels with smootherstep (C2),
 *     so the camera never jolts. Zoom is interpolated in log space, which is how
 *     zoom is perceived (½× → 1× feels like 1× → 2×).
 *  2. Lag: the camera chases the rail through a critically damped follow, so a fast
 *     flick of the wheel turns into a weighty glide instead of a jump.
 *  3. Bank: the camera rolls a little into lateral motion, proportional to its own
 *     velocity, the way a dolly or a racing-game chase cam does.
 */

interface Key {
  x: number;
  y: number;
  z: number;
  title: string;
  line: string;
}

const KEYS: Key[] = [
  { x: 110, y: 195, z: 1.15, title: "Notice", line: "You're scrolling. An opening grabs you. Scout freezes that exact second." },
  { x: 450, y: 60, z: 1.05, title: "Say it", line: "Speak the way you think, in Hinglish if you like. No prompt engineering." },
  { x: 1290, y: -150, z: 0.8, title: "Scout searches", line: "Comparable ads and real customer posts, inside a budget you set, each with its source." },
  { x: 1500, y: -205, z: 0.72, title: "Change your mind", line: "Only under ₹500, keep the customer research. Only what depends on price is redone." },
  { x: 2545, y: 10, z: 1.02, title: "Take it with you", line: "A brief where every line points back to its evidence. Google Docs or Obsidian." },
];

const RIBBON = "2 OF 4 SEARCHES ✶ 1 REUSED ✶ CUSTOMER RESEARCH RETAINED ✶ ₹349 VERIFIED ✶ 4 OF 6 POSTS MENTION WHITE CAST ✶ EVERY LINE SOURCED ✶ ".repeat(4);
const SAY = "Yeh opening interesting hai. Find similar Indian sunscreen ads and check if customers complain about white cast.";

type Card = { id: string; x: number; y: number; r: number; kind: "ad" | "post" | "pattern" | "hyp"; title: string; meta: string; fate?: "out" | "new" | "kept" };
const CARDS: Card[] = [
  { id: "a1", x: 900, y: -470, r: -2.2, kind: "ad", title: "Invisible in 10 seconds", meta: "Kesari Skin · ₹349" },
  { id: "a2", x: 1170, y: -470, r: 1.4, kind: "ad", title: "No ghost face. Ever.", meta: "Sunveil · ₹549", fate: "out" },
  { id: "a3", x: 1440, y: -470, r: -1, kind: "ad", title: "Dermatologist recommended", meta: "Lumière Derm · ₹1,150", fate: "out" },
  { id: "p1", x: 900, y: 90, r: 1.8, kind: "post", title: "“Every sunscreen under 500 leaves a white cast on me.”", meta: "r/IndianSkincareAddicts", fate: "kept" },
  { id: "p2", x: 1170, y: 90, r: -1.6, kind: "post", title: "“White cast vs sticky feel: which do you hate more?”", meta: "r/IndianSkincareAddicts", fate: "kept" },
  { id: "p3", x: 1440, y: 90, r: 2.4, kind: "pattern", title: "4 of 6 customer posts mention white cast", meta: "Counted by Scout, 4 sources", fate: "kept" },
  { id: "a4", x: 1170, y: -232, r: -1.2, kind: "ad", title: "Built for humidity", meta: "Monsoon Botanica · ₹299", fate: "new" },
  { id: "h1", x: 1440, y: -232, r: 1.6, kind: "hyp", title: "Name the white cast in the first 3 seconds", meta: "Hypothesis to test", fate: "new" },
];
const CW = 240;
const CH = 120;
const KIND: Record<Card["kind"], string> = { ad: "Comparable ad", post: "Customer said", pattern: "Inferred", hyp: "Hypothesis" };

const BUBBLE = { x: 330, y: -30, w: 330 };
const CHIP = { x: 1760, y: -175 };
const BRIEF = { x: 2380, y: -250, w: 330, h: 500 };
const PLAYHEAD = { x: 48, y: 380 };

/**
 * A cubic whose tangents at both ends are horizontal. Every thread leaving the same point
 * shares one tangent there, so the fan is G1-continuous: it reads as one strand splitting, not lines glued on.
 */
const fan = (a: Pt, b: Pt, k = 0.5) => {
  const raw = (b.x - a.x) * k;
  const dx = Math.sign(raw || 1) * Math.max(60, Math.abs(raw));
  return `M${a.x},${a.y} C${a.x + dx},${a.y} ${b.x - dx},${b.y} ${b.x},${b.y}`;
};

export function CameraStory() {
  const reduced = useReducedMotion();
  const section = useRef<HTMLElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const koi = useRef<HTMLCanvasElement>(null);
  const [chapter, setChapter] = useState(0);
  const [typed, setTyped] = useState(0);

  useEffect(() => {
    if (!koi.current) return;
    const c = createCreature(koi.current, { reduced, palette: KOI });
    return () => c.destroy();
  }, [reduced]);

  useEffect(() => {
    const sec = section.current, wd = world.current, gr = grid.current;
    if (!sec || !wd || !gr) return;
    const n = KEYS.length - 1;
    const pts = KEYS.map((k) => ({ x: k.x, y: k.y }));
    const cam = new Damped([KEYS[0]!.x, KEYS[0]!.y, Math.log(KEYS[0]!.z)]);
    let raf = 0, last = performance.now(), lastCh = -1, lastTyped = -1;

    const progress = () => {
      const r = sec.getBoundingClientRect();
      return clamp(-r.top / Math.max(1, r.height - innerHeight));
    };
    const railAt = (p: number) => {
      const f = p * n;
      const i = Math.min(n - 1, Math.floor(f));
      const local = f - i;
      const travel = smootherstep((local - 0.38) / 0.62); // hold, then glide
      const xy = catmullChain(pts, i + travel);
      const z = lerp(Math.log(KEYS[i]!.z), Math.log(KEYS[i + 1]!.z), travel);
      return { target: [xy.x, xy.y, z], ch: clamp(Math.round(f - 0.12), 0, n), local, i };
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const p = progress();
      const { target, ch, local, i } = railAt(p);
      if (reduced) cam.snap(target);
      else cam.step(target, 0.32, dt);
      const [x, y, lz] = cam.x as [number, number, number];
      const fit = Math.min(innerWidth / 1320, innerHeight / 820);
      const z = Math.exp(lz) * clamp(fit, 0.5, 1.25);
      const bank = reduced ? 0 : clamp(-cam.v[0]! * 0.0016, -2.2, 2.2);
      // frame the subject right of centre on wide screens, leaving the left for the caption (a HUD-aware camera)
      const ax = innerWidth > 900 ? innerWidth * 0.6 : innerWidth / 2;
      const ay = innerWidth > 900 ? innerHeight * 0.43 : innerHeight * 0.4;
      wd.style.transform = `translate3d(${ax}px, ${ay}px, 0) rotate(${bank}deg) scale(${z}) translate3d(${-x}px, ${-y}px, 0)`;
      // the dotted canvas is a parallax layer at 0.85 depth
      const g = 28 * z;
      gr.style.backgroundSize = `${g}px ${g}px`;
      gr.style.backgroundPosition = `${ax - x * z * 0.85}px ${ay - y * z * 0.85}px`;
      if (ch !== lastCh) setChapter((lastCh = ch));
      const t = i === 0 ? clamp((local - 0.55) / 0.4) : i >= 1 ? 1 : 0; // scrolling types the sentence
      const tc = Math.round(t * SAY.length);
      if (tc !== lastTyped) setTyped((lastTyped = tc));
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [reduced]);

  const shows = (c: Card) => (c.fate === "new" ? chapter >= 3 : chapter >= 2);
  const state = (c: Card) => (chapter >= 3 && c.fate ? c.fate : "");
  const anchor = (c: Card) => ({ x: c.x, y: c.y + CH / 2 });
  const out = (c: Card) => ({ x: c.x + CW, y: c.y + CH / 2 });
  const inBrief = CARDS.filter((c) => c.fate !== "out");

  return (
    <section className="story" ref={section} aria-label="How Scout works, as one camera move" style={{ ["--spring" as string]: springEasing(13, 0.62, 0.9) }}>
      <div className="story-pin">
        <div className="story-grid" ref={grid} aria-hidden />
        <canvas className="story-koi" ref={koi} aria-hidden />
        <div className="story-world" ref={world} data-ch={chapter} aria-hidden>
          {/* a ticker ribbon draped across the set, its text flowing along a Bézier (SVG textPath) */}
          <svg className="story-ribbon" width="1" height="1">
            <path id="ribbon-path" d="M-420,520 C 200,430 700,560 1250,370 S 2200,330 3050,430" />
            <use href="#ribbon-path" className="ribbon-band" />
            <text className="ribbon-text">
              <textPath href="#ribbon-path" startOffset="0">
                {RIBBON}
                <animate attributeName="startOffset" from="0" to="-1400" dur="26s" repeatCount="indefinite" />
              </textPath>
            </text>
          </svg>
          <svg className="story-threads" width="1" height="1">
            <path pathLength={1} className={`th ${chapter >= 1 ? "on" : ""}`} d={fan(PLAYHEAD, { x: BUBBLE.x, y: BUBBLE.y + 40 }, 0.6)} />
            {CARDS.filter((c) => c.fate !== "new").map((c, k) => (
              <path key={c.id} pathLength={1} className={`th th-${c.kind} ${chapter >= 2 ? "on" : ""} ${state(c) === "out" ? "is-out" : ""}`} style={{ transitionDelay: `${k * 70}ms` }} d={fan({ x: BUBBLE.x + BUBBLE.w, y: BUBBLE.y + 40 }, anchor(c))} />
            ))}
            {CARDS.filter((c) => c.fate === "new").map((c, k) => (
              <path key={c.id} pathLength={1} className={`th th-new ${chapter >= 3 ? "on" : ""}`} style={{ transitionDelay: `${300 + k * 90}ms` }} d={fan({ x: CHIP.x, y: CHIP.y + 30 }, { x: c.x + CW, y: c.y + CH / 2 })} />
            ))}
            {inBrief.map((c, k) => (
              <path key={c.id} pathLength={1} className={`th th-brief ${chapter >= 4 ? "on" : ""}`} style={{ transitionDelay: `${k * 60}ms` }} d={fan(out(c), { x: BRIEF.x, y: BRIEF.y + 300 + k * 22 }, 0.55)} />
            ))}
          </svg>

          {/* 1. the moment */}
          <div className="w-reel" style={{ left: 0, top: 0 }}>
            <div className="w-reel-sky" />
            <div className="w-reel-sun" />
            <b className="w-reel-brand">Kesari Skin</b>
            <div className="w-reel-tube">
              <span>SPF 50</span>
            </div>
            <p className="w-reel-cap">Tired of the white cast?</p>
            <div className="w-reel-bar">
              <i />
            </div>
            <span className={`w-pin ${chapter >= 0 ? "on" : ""}`} />
            <span className="w-reel-chip">Captured at 0:03</span>
          </div>

          {/* 2. what you said */}
          <div className={`w-bubble ${chapter >= 1 ? "on" : ""}`} style={{ left: BUBBLE.x, top: BUBBLE.y, width: BUBBLE.w }}>
            <span className="w-wave">
              <i />
              <i />
              <i />
              <i />
              <i />
            </span>
            <p lang="hi-Latn">
              {SAY.slice(0, typed)}
              <span className="caret" />
            </p>
          </div>

          {/* 3–4. evidence */}
          <span className={`w-label ${chapter >= 2 ? "on" : ""}`} style={{ left: 900, top: -520 }}>
            Comparable ads
          </span>
          <span className={`w-label ${chapter >= 2 ? "on" : ""}`} style={{ left: 900, top: 40 }}>
            What customers said
          </span>
          {CARDS.map((c, k) => (
            <article
              key={c.id}
              className={`w-card w-${c.kind} ${shows(c) ? "on" : ""} ${state(c) ? `is-${state(c)}` : ""}`}
              style={{ left: c.x, top: c.y, width: CW, minHeight: CH, rotate: `${c.r}deg`, transitionDelay: shows(c) ? `${(c.fate === "new" ? 350 : 0) + k * 55}ms` : "0ms" }}
            >
              <span className="w-kind">
                {KIND[c.kind]}
                {state(c) === "out" && <em>Over ₹500</em>}
                {state(c) === "new" && <em>New</em>}
                {state(c) === "kept" && <em>Retained</em>}
              </span>
              <h4>{c.title}</h4>
              <span className="w-meta">{c.meta}</span>
            </article>
          ))}

          <div className={`w-chip ${chapter >= 3 ? "on" : ""}`} style={{ left: CHIP.x, top: CHIP.y }}>
            <b>Revision 2</b>
            <span>“Actually, only under ₹500. Keep the customer research.”</span>
            <ul>
              <li className="k">Customer research retained</li>
              <li className="r">Ads refreshed for price</li>
              <li className="o">2 ads set aside, still in history</li>
            </ul>
          </div>

          {/* 5. the brief */}
          <div className={`w-brief ${chapter >= 4 ? "on" : ""}`} style={{ left: BRIEF.x, top: BRIEF.y, width: BRIEF.w, minHeight: BRIEF.h }}>
            <small>Creative brief · revision 2</small>
            <h4>Sunscreen ads and white cast, under ₹500</h4>
            <p>
              Customers raise white cast more often than ads answer it <sup>1–3</sup>. Two in-budget ads lead with blend tests <sup>4, 5</sup>.
            </p>
            <p className="w-hyp">Test: name the white cast in the first 3 seconds.</p>
            <ol>
              {inBrief.map((c) => (
                <li key={c.id}>{c.meta}</li>
              ))}
            </ol>
          </div>
        </div>

        <div className="story-hud">
          <ol className="story-steps" aria-hidden>
            {KEYS.map((k, i) => (
              <li key={k.title} className={i === chapter ? "is-on" : i < chapter ? "is-done" : ""}>
                {k.title}
              </li>
            ))}
          </ol>
          <div className="story-caption" key={chapter}>
            <h3>
              <span className="num">{chapter + 1}</span> {KEYS[chapter]!.title}
            </h3>
            <p>{KEYS[chapter]!.line}</p>
          </div>
          <p className="story-note">Illustration. Brands and posts are invented.</p>
        </div>
      </div>
      {/* screen-reader version of the same story */}
      <ol className="sr-only">
        {KEYS.map((k) => (
          <li key={k.title}>
            {k.title}: {k.line}
          </li>
        ))}
      </ol>
    </section>
  );
}
