import { useEffect, useRef, useState } from "react";
import { Damped, catmullChain, clamp, lerp, smootherstep, springEasing, type Pt } from "../lib/motion";
import { useReducedMotion } from "../lib/hooks";
import { play, roll } from "../lib/sound";
import { createSkater, restPose, trick, type Pose } from "./skater-rig";
import { AdPhone, PHONE_PIN } from "./AdPhone";
import { createCreature, type Creature } from "./creature";

/** A koi in cream and marigold that swims in while Scout searches. Click it for a tip. */
const KOI = { body: ["#fff6ea", "#ffd9b8"] as [string, string], fin: "rgba(255,246,234,0.55)", spots: "#ff8a1f", eye: "#141414", trail: [255, 194, 51] as [number, number, number], shadow: "rgba(110,0,40,0.35)" };
const TIPS = [
  "Say “keep the customer research” and Scout reuses it. No new searches, no cost.",
  "“Only under ₹1,500” redoes just the ads that depend on price.",
  "Say “go back to the first version”. Restoring a revision is free.",
  "Speak Hinglish. Scout keeps your words in the brief, exactly as said.",
];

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
  { x: 110, y: 195, z: 1.15, title: "Notice", line: "9:40 pm, Jaipur. Meera runs a block-print studio. A rival's reel opens on the block hitting the cloth, and she stops scrolling." },
  { x: 450, y: 60, z: 1.05, title: "Say it", line: "She holds one key and says it in Hinglish, the way she'd tell her cousin. No prompt to write." },
  { x: 1290, y: -150, z: 0.8, title: "Scout searches", line: "Similar block-print ads and what buyers actually say, inside the budget she set. Every card keeps its source." },
  { x: 1500, y: -205, z: 0.72, title: "Change your mind", line: "Next morning: “Only under ₹1,500. Keep the customer research.” Only the ads are searched again." },
  { x: 2545, y: 10, z: 1.02, title: "Take it with you", line: "By 11, she walks into the shoot with a brief where every line points to its proof." },
];

const RIBBON = "2 OF 4 SEARCHES ✶ 1 REUSED ✶ CUSTOMER RESEARCH RETAINED ✶ ₹1,299 VERIFIED ✶ 5 OF 8 BUYERS ASK IF IT'S REAL HAND BLOCK ✶ EVERY LINE SOURCED ✶ ".repeat(4);
const SAY = "Yeh opening interesting hai. Find similar block-print kurta ads and check what buyers complain about.";

type Card = { id: string; x: number; y: number; r: number; kind: "ad" | "post" | "pattern" | "hyp"; title: string; meta: string; fate?: "out" | "new" | "kept" };
/** What a card's receipt says when you hover it: where it came from and how Scout got it. */
const RECEIPT: Record<Card["kind"], string> = { ad: "Meta Ad Library · via Treg · 18:04", post: "Reddit search · via Treg · 18:04", pattern: "Counted by Scout from 4 posts", hyp: "Scout's suggestion, labelled as one" };
const CARDS: Card[] = [
  { id: "a1", x: 900, y: -470, r: -2.2, kind: "ad", title: "Printed by hand. Not by machine.", meta: "Sanganer Studio · ₹1,299" },
  { id: "a2", x: 1170, y: -470, r: 1.4, kind: "ad", title: "Dabu indigo from Bagru", meta: "Neel Ghar · ₹1,890", fate: "out" },
  { id: "a3", x: 1440, y: -470, r: -1, kind: "ad", title: "Festive sets, hand-stamped", meta: "Rangrez & Co · ₹2,450", fate: "out" },
  { id: "p1", x: 900, y: 90, r: 1.8, kind: "post", title: "“Colour ran in the first wash. Was it even hand block?”", meta: "r/IndianFashionAddicts", fate: "kept" },
  { id: "p2", x: 1170, y: 90, r: -1.6, kind: "post", title: "“How do I tell real hand block from screen print?”", meta: "r/jaipur", fate: "kept" },
  { id: "p3", x: 1440, y: 90, r: 2.4, kind: "pattern", title: "5 of 8 buyer posts doubt it's real hand block", meta: "Counted by Scout, 5 sources", fate: "kept" },
  { id: "a4", x: 1170, y: -232, r: -1.2, kind: "ad", title: "Cotton block print under ₹999", meta: "Jaipur Haat · ₹949", fate: "new" },
  { id: "h1", x: 1440, y: -232, r: 1.6, kind: "hyp", title: "Show the block hitting the cloth in the first 3 seconds", meta: "Hypothesis to test", fate: "new" },
];
/** The 3D skater's canvas, in world px; RIDER_FOOT is where the wheels touch, measured from its top. */
const RIDER = 320;
const RIDER_FOOT = RIDER / 2 + (84 * RIDER) / 208;
const CW = 240;
const CH = 120;
const KIND: Record<Card["kind"], string> = { ad: "Comparable ad", post: "Customer said", pattern: "Inferred", hyp: "Hypothesis" };

const BUBBLE = { x: 330, y: -30, w: 330 };
const CHIP = { x: 1760, y: -175 };
const BRIEF = { x: 2380, y: -250, w: 330, h: 500 };
const PLAYHEAD = { x: PHONE_PIN.x, y: PHONE_PIN.y - 50 };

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
  const rider = useRef<SVGGElement>(null);
  const rider3 = useRef<HTMLCanvasElement>(null);
  const threads = useRef<SVGSVGElement>(null);
  const [chapter, setChapter] = useState(0);
  const [typed, setTyped] = useState(0);
  const koi = useRef<HTMLCanvasElement>(null);
  const koiRef = useRef<Creature | null>(null);
  const [tip, setTip] = useState<{ i: number; x: number; y: number } | null>(null);

  useEffect(() => {
    if (!koi.current) return;
    const c = createCreature(koi.current, { reduced, palette: KOI });
    koiRef.current = c;
    return () => c.destroy();
  }, [reduced]);

  // the koi only swims in while the research is on the table; a click on it shows a tip
  const koiOn = chapter >= 2 && chapter <= 3;
  const onPinClick = (e: React.MouseEvent) => {
    const c = koiRef.current, cv = koi.current;
    if (!c || !cv || !koiOn) return;
    const r = cv.getBoundingClientRect();
    const h = c.head();
    if (Math.hypot(e.clientX - r.left - h.x, e.clientY - r.top - h.y) > 46) return;
    play("pop");
    setTip((t) => ({ i: t ? (t.i + 1) % TIPS.length : 0, x: h.x, y: h.y }));
  };
  useEffect(() => {
    if (!tip) return;
    const id = setTimeout(() => setTip(null), 5200);
    return () => clearTimeout(id);
  }, [tip]);

  useEffect(() => {
    const sec = section.current, wd = world.current, gr = grid.current, rg = rider.current;
    if (!sec || !wd || !gr || !rg) return;
    const skate = createSkater(rg);
    // the 3D skater loads on demand (three.js is its own chunk); until then, or without WebGL, the 2D rig rides
    const cv = rider3.current;
    let s3: import("./skater3d").Skater3D | null = null, alive = true, res = 0;
    if (cv)
      void import("./skater3d").then((m) => {
        if (!alive) return;
        s3 = m.createSkater3D(cv, { style: "line", line: 0xfff6ea });
        if (s3) {
          cv.style.display = "block";
          rg.style.display = "none";
        }
      });
    let wheel = 0;
    const track = rideTrack(document.getElementById("ribbon-path") as unknown as SVGPathElement | null);
    const sk = new Damped([KEYS[0]!.x]);
    const pose: Pose = restPose();
    let pushPhase = -1, facing = 1, trickKind: "ollie" | "kickflip" | null = null, trickAt = 0, popped = false, landed = false;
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
      // the skater rides the ribbon, chasing a spot just ahead of the camera's centre
      if (track) {
        // keep clear of the evidence: once the cards are on the table, ride on their right, past the last column
        const lane = innerWidth > 900 ? (ch >= 2 ? 0.9 : 0.8) : ch >= 2 ? 0.8 : 0.62;
        const want = x + (lane * innerWidth - ax) / z;
        if (reduced) sk.snap([want]);
        else sk.step([want], 0.55, dt);
        const sx = sk.x[0]!, speed = sk.v[0]!;
        const at = track(sx);
        if (Math.abs(speed) > 45) facing = speed > 0 ? 1 : -1;
        Object.assign(pose, restPose());
        pose.lean = 0.1 + clamp(Math.abs(speed) / 1400, 0, 0.22);
        wheel = (wheel + (speed * dt) / 5) % (Math.PI * 2);
        pose.wheel = wheel;
        if (trickKind) {
          const tr = trick(trickKind, now - trickAt);
          if (tr.popped && !popped) (popped = true), play("pop");
          if (tr.landed && !landed) (landed = true), play("land");
          if (tr.done) trickKind = null;
          else Object.assign(pose, { crouch: tr.crouch, air: tr.air, pitch: tr.pitch, flip: tr.flip, feetUp: tr.feetUp, swing: tr.swing });
        } else if (!reduced && Math.abs(speed) > 160) {
          pushPhase = (pushPhase < 0 ? 0 : pushPhase + dt * 1.5) % 1;
          pose.push = pushPhase;
        } else pushPhase = -1;
        if (s3 && cv) {
          const r = sec.getBoundingClientRect();
          if (r.bottom > 0 && r.top < innerHeight) {
            const want = Math.min(2.5, Math.round(devicePixelRatio * Math.max(1, z) * 4) / 4);
            if (want !== res) s3.resize(RIDER, (res = want));
            s3.pose(pose);
            s3.render();
          }
          cv.style.left = `${(at.x - RIDER / 2).toFixed(1)}px`;
          cv.style.top = `${(at.y - RIDER_FOOT).toFixed(1)}px`;
          cv.style.transform = `rotate(${at.deg.toFixed(2)}deg) scaleX(${facing})`;
        } else skate.pose(pose);
        rg.setAttribute("transform", `translate(${at.x.toFixed(1)} ${at.y.toFixed(1)}) rotate(${at.deg.toFixed(2)}) scale(${(1.6 * facing).toFixed(2)} 1.6)`);
        roll(reduced || trickKind ? 0 : clamp(Math.abs(speed) / 900));
      }
      if (ch !== lastCh) {
        if (lastCh >= 0 && ch > lastCh && !reduced) {
          trickKind = ch === 3 ? "kickflip" : "ollie";
          trickAt = now;
          popped = landed = false;
        }
        setChapter((lastCh = ch));
      }
      const t = i === 0 ? clamp((local - 0.55) / 0.4) : i >= 1 ? 1 : 0; // scrolling types the sentence
      const tc = Math.round(t * SAY.length);
      if (tc !== lastTyped) setTyped((lastTyped = tc));
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      roll(0);
      skate.root.remove();
      alive = false;
      s3?.dispose();
    };
  }, [reduced]);

  const shows = (c: Card) => (c.fate === "new" ? chapter >= 3 : chapter >= 2);
  const state = (c: Card) => (chapter >= 3 && c.fate ? c.fate : "");
  const anchor = (c: Card) => ({ x: c.x, y: c.y + CH / 2 });
  const out = (c: Card) => ({ x: c.x + CW, y: c.y + CH / 2 });
  const inBrief = CARDS.filter((c) => c.fate !== "out");

  return (
    <section className="story" ref={section} aria-label="How Scout works, as one camera move" style={{ ["--spring" as string]: springEasing(13, 0.62, 0.9) }}>
      <div className="story-pin" onClick={onPinClick}>
        <canvas className={`story-koi ${koiOn ? "on" : ""}`} ref={koi} aria-hidden />
        {tip && (
          <p className="koi-tip" role="status" style={{ left: tip.x, top: tip.y }}>
            <b>Tip</b> {TIPS[tip.i]}
          </p>
        )}
        <div className="story-grid" ref={grid} aria-hidden />
        <div className="story-world" ref={world} data-ch={chapter} aria-hidden>
          {/* a ticker ribbon draped across the set, its text flowing along a Bézier (SVG textPath) */}
          <svg className="story-ribbon" width="1" height="1">
            <path id="ribbon-path" d="M-420,560 C 200,470 700,610 1250,430 S 2200,390 3050,480" />
            <use href="#ribbon-path" className="ribbon-band" />
            <text className="ribbon-text">
              <textPath href="#ribbon-path" startOffset="0">
                {RIBBON}
                <animate attributeName="startOffset" from="0" to="-1400" dur="26s" repeatCount="indefinite" />
              </textPath>
            </text>
          </svg>
          <svg className="story-threads" width="1" height="1" ref={threads}>
            {[
              { id: "say", cls: "", on: chapter >= 1, delay: 0, d: fan(PLAYHEAD, { x: BUBBLE.x, y: BUBBLE.y + 40 }, 0.6) },
              ...CARDS.filter((c) => c.fate !== "new").map((c, k) => ({ id: c.id, cls: `th-${c.kind} ${state(c) === "out" ? "is-out" : ""}`, on: chapter >= 2, delay: k * 70, d: fan({ x: BUBBLE.x + BUBBLE.w, y: BUBBLE.y + 40 }, anchor(c)) })),
              ...CARDS.filter((c) => c.fate === "new").map((c, k) => ({ id: c.id, cls: "th-new", on: chapter >= 3, delay: 300 + k * 90, d: fan({ x: CHIP.x, y: CHIP.y + 30 }, { x: c.x + CW, y: c.y + CH / 2 }) })),
              ...inBrief.map((c, k) => ({ id: `b-${c.id}`, cls: "th-brief", on: chapter >= 4, delay: k * 60, d: fan(out(c), { x: BRIEF.x, y: BRIEF.y + 300 + k * 22 }, 0.55) })),
            ].map((t, k) => (
              <g key={t.id}>
                <path pathLength={1} className={`th ${t.cls} ${t.on ? "on" : ""}`} style={{ transitionDelay: `${t.delay}ms` }} d={t.d} />
                {/* a bead of light travelling along each live thread: evidence flowing, not a static chart */}
                <path pathLength={1} className={`th-pulse ${t.cls} ${t.on ? "on" : ""}`} style={{ animationDelay: `${(k % 7) * -0.43}s` }} d={t.d} />
              </g>
            ))}
          </svg>

          {/* 1. the moment */}
          <div className="w-reel" style={{ left: 0, top: -50 }}>
            <AdPhone captured={chapter >= 0} />
          </div>

          {/* the skater rides above the reel but under the evidence, so it never covers a card's words */}
          <svg className="story-rider" width="1" height="1">
            <g ref={rider} />
          </svg>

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
              onPointerEnter={() => play("tick", 0.7)}
              className={`w-card w-${c.kind} ${shows(c) ? "on" : ""} ${state(c) ? `is-${state(c)}` : ""}`}
              style={{ left: c.x, top: c.y, width: CW, minHeight: CH, rotate: `${c.r}deg`, transitionDelay: shows(c) ? `${(c.fate === "new" ? 350 : 0) + k * 55}ms` : "0ms" }}
            >
              <span className="w-kind">
                {KIND[c.kind]}
                {state(c) === "out" && <em>Over ₹1,500</em>}
                {state(c) === "new" && <em>New</em>}
                {state(c) === "kept" && <em>Retained</em>}
              </span>
              <h4>{c.title}</h4>
              <span className="w-meta">{c.meta}</span>
              <span className="w-rcpt">{RECEIPT[c.kind]}</span>
            </article>
          ))}

          <div className={`w-chip ${chapter >= 3 ? "on" : ""}`} style={{ left: CHIP.x, top: CHIP.y }}>
            <b>Revision 2</b>
            <span>“Actually, only under ₹1,500. Keep the customer research.”</span>
            <ul>
              <li className="k">Customer research retained</li>
              <li className="r">Ads refreshed for price</li>
              <li className="o">2 ads set aside, still in history</li>
            </ul>
          </div>

          {/* 5. the brief */}
          <div className={`w-brief ${chapter >= 4 ? "on" : ""}`} style={{ left: BRIEF.x, top: BRIEF.y, width: BRIEF.w, minHeight: BRIEF.h }}>
            <small>Creative brief · revision 2</small>
            <h4>Block-print kurta ads, under ₹1,500</h4>
            <p>
              Buyers doubt it's real hand block more often than ads prove it <sup>1–3</sup>. Two in-budget ads open on the block in action <sup>4, 5</sup>.
            </p>
            <p className="w-hyp">Test: show the block hitting the cloth in the first 3 seconds.</p>
            <ol>
              {inBrief.map((c) => (
                <li key={c.id}>{c.meta}</li>
              ))}
            </ol>
          </div>
          <canvas className="story-rider3" ref={rider3} style={{ width: RIDER, height: RIDER, transformOrigin: `${RIDER / 2}px ${RIDER_FOOT}px` }} />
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

/**
 * Samples the ribbon once into a table and returns a lookup by world x: the point on the
 * ribbon's top edge (offset along the normal by half the band width) and the slope there.
 */
function rideTrack(path: SVGPathElement | null) {
  if (!path || typeof path.getTotalLength !== "function") return null;
  const len = path.getTotalLength();
  const N = 480, half = 27;
  const rows: Array<{ x: number; y: number; deg: number }> = [];
  for (let i = 0; i <= N; i++) {
    const a = path.getPointAtLength((len * i) / N);
    const b = path.getPointAtLength(Math.min(len, (len * i) / N + 2));
    const tx = b.x - a.x, ty = b.y - a.y, m = Math.hypot(tx, ty) || 1;
    rows.push({ x: a.x + (ty / m) * half, y: a.y + (-tx / m) * half, deg: (Math.atan2(ty, tx) * 180) / Math.PI });
  }
  return (wx: number) => {
    let lo = 0, hi = rows.length - 1;
    if (wx <= rows[0]!.x) return rows[0]!;
    if (wx >= rows[hi]!.x) return rows[hi]!;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (rows[mid]!.x < wx) lo = mid;
      else hi = mid;
    }
    const A = rows[lo]!, B = rows[hi]!, t = (wx - A.x) / (B.x - A.x || 1);
    return { x: wx, y: A.y + (B.y - A.y) * t, deg: A.deg + (B.deg - A.deg) * t };
  };
}
