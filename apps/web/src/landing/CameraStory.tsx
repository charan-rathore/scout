import { useEffect, useRef, useState } from "react";
import { Damped, catmullChain, clamp, lerp, smootherstep, springEasing, type Pt } from "../lib/motion";
import { useReducedMotion } from "../lib/hooks";
import { play, roll } from "../lib/sound";
import { createLineSkater, type Gesture } from "./skater-line";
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
  { x: 1010, y: -160, z: 0.78, title: "Scout searches", line: "Similar block-print ads and what buyers actually say, inside the budget she set. Every card keeps its source." },
  { x: 1500, y: -205, z: 0.72, title: "Change your mind", line: "Next morning: “Only under ₹1,500. Keep the customer research.” Only the ads are searched again." },
  { x: 2545, y: 10, z: 1.02, title: "Get the reel", line: "By 11, she has a brief, a storyboard and a 30-second reel, and every line points to its proof." },
];

/** The receipt Scout prints as the story plays: the skater rides the paper it is printing. */
const TAPE: Array<[string, string]> = [
  ["SCOUT · RECEIPT", "9:40 PM"],
  ["HEARD", "HINGLISH · 1 SENTENCE"],
  ["SEARCH 1 · AD LIBRARY", "3 RIVAL ADS"],
  ["SEARCH 2 · REDDIT", "2 BUYER POSTS"],
  ["SEARCH 3 · AMAZON.IN", "1 PRICE"],
  ["₹1,299", "VERIFIED"],
  ["5 OF 8 BUYERS", "DOUBT HAND BLOCK"],
  ["REVISION 2 · ≤ ₹1,500", "1 REUSED"],
  ["2 ADS SET ASIDE", "STILL IN HISTORY"],
  ["BRIEF", "9 SOURCES"],
  ["REEL", "30 S · READY TO POST"],
  ["EVERY LINE SOURCED", "✶ THANK YOU ✶"],
];
/**
 * The skater's part in each chapter: a gesture, a thought, and the trick on the way in. Land the trick,
 * take the headphones off to the neck, think the line (a cloud above his head, never covering him), then
 * put them back on and ride on.
 */
const ACT: Array<{ g: Gesture | null; say: string; trick: "ollie" | "kickflip" }> = [
  { g: "point", say: "Wait. That opening!", trick: "ollie" },
  { g: null, say: "Bas bol do.", trick: "ollie" },
  { g: "point", say: "Every card has a receipt.", trick: "ollie" },
  { g: null, say: "Under ₹1,500? Kickflip.", trick: "kickflip" },
  { g: "wave", say: "Brief's ready. Shoot at 11!", trick: "ollie" },
];
const HOLD_MS = 3600;
const TAPE_D = "M-420,560 C 200,470 700,610 1250,430 S 2200,390 3050,480";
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
  const reveal = useRef<SVGPathElement>(null);
  const printer = useRef<SVGGElement>(null);
  const zoom = useRef(1);
  const bubble = useRef<HTMLDivElement>(null);
  const [talking, setTalking] = useState(false);
  const threads = useRef<SVGSVGElement>(null);
  const [chapter, setChapter] = useState(0);
  // The sentence types as the owner scrolls. Written straight into the DOM: a React state per character re-rendered the
  // whole story (phone, cards, tape) on every scroll frame and was a large part of the lag.
  const sayRef = useRef<HTMLSpanElement>(null);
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
    const skate = createLineSkater(rg, { fill: "#D3175D" });
    const tapePath = document.getElementById("tape-path") as unknown as SVGPathElement | null;
    const tapeLen = tapePath?.getTotalLength?.() ?? 1;
    const track = rideTrack(tapePath);
    let shown = 0;
    let drawnShown = -1;
    let drawnPrinter = "";
    const sk = new Damped([KEYS[0]!.x]);
    let facing = 1, beat1 = 0, beat2 = 0;
    const thought = { x: 0, y: 0, init: false };
    const n = KEYS.length - 1;
    const pts = KEYS.map((k) => ({ x: k.x, y: k.y }));
    const cam = new Damped([KEYS[0]!.x, KEYS[0]!.y, Math.log(KEYS[0]!.z)]);
    let raf = 0, last = performance.now(), lastCh = -1, lastTyped = -1;

    // The section's place on the page, measured only when it can change (resize, fonts, content). Reading it every
    // frame, right after writing the camera's transforms, forced a full layout per frame: the landing's main jank.
    const pin = sec.firstElementChild as HTMLElement;
    let secTop = 0, secH = 1, pinW = 1, pinH = 1, pinTop = 0;
    const measure = () => {
      const r = sec.getBoundingClientRect();
      secTop = r.top + scrollY;
      secH = r.height;
      pinW = pin.clientWidth;
      pinH = pin.clientHeight;
      pinTop = parseFloat(getComputedStyle(pin).top) || 0; // where the stage sticks, below the nav
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(sec);
    ro.observe(document.body);
    // scrollY is read in the scroll event, where layout is still clean; read inside the frame (after other loops wrote
    // styles) it forced a layout every frame
    let sy = scrollY;
    const onScroll = () => { sy = scrollY; };
    addEventListener("scroll", onScroll, { passive: true });
    const progress = () => clamp((sy + pinTop - secTop) / Math.max(1, secH - pinH));
    const filling = () => sy + innerHeight > secTop + innerHeight * 0.33 && sy < secTop + secH - innerHeight * 0.33;
    const railAt = (p: number) => {
      const f = p * n;
      const i = Math.min(n - 1, Math.floor(f));
      const local = f - i;
      const travel = smootherstep((local - 0.55) / 0.45); // hold long enough to read the scene, then glide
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
      // the left rail holds the caption, so the camera frames the set in the space to its right
      const railW = innerWidth > 900 ? clamp(pinW * 0.3, 340, 420) : 0;
      const fit = Math.min((pinW - railW) / 1100, pinH / 820);
      const z = Math.exp(lz) * clamp(fit, 0.5, 1.25);
      zoom.current = z;
      const bank = reduced ? 0 : clamp(-cam.v[0]! * 0.0016, -2.2, 2.2);
      // frame the subject right of centre on wide screens, leaving the left for the caption (a HUD-aware camera)
      const ax = railW + (pinW - railW) * 0.5;
      const ay = pinH * 0.48;
      wd.style.transform = `translate3d(${ax}px, ${ay}px, 0) rotate(${bank}deg) scale(${z}) translate3d(${-x}px, ${-y}px, 0)`;
      // the dotted canvas is a parallax layer at 0.85 depth, moved by transform only (no repaint): shift by the dot
      // spacing modulo, so the oversized sheet always covers the screen
      const g = 22 * z; // the bandhani dot spacing
      const ox = (((ax - x * z * 0.85) % g) + g) % g - g;
      const oy = (((ay - y * z * 0.85) % g) + g) % g - g;
      gr.style.transform = `translate3d(${ox.toFixed(1)}px, ${oy.toFixed(1)}px, 0) scale(${z.toFixed(4)})`;
      // the receipt prints ahead of the story; the skater rides the printed paper, never past the printer
      const want01 = reduced ? 1 : clamp(0.16 + p * 0.95);
      shown += (want01 - shown) * Math.min(1, dt * 3);
      // write only visible changes: any change inside the world repaints the whole world layer
      // the mask is redrawn in 1/150 steps: each change re-rasterises the whole tape at the camera's zoom
      if (reveal.current && Math.abs(shown - drawnShown) > 1 / 150) {
        drawnShown = shown;
        reveal.current.style.strokeDasharray = `${shown.toFixed(4)} 2`;
      }
      let headX = Infinity;
      if (tapePath && printer.current) {
        const L = shown * tapeLen;
        const a = tapePath.getPointAtLength(L), b = tapePath.getPointAtLength(Math.min(tapeLen, L + 2));
        headX = a.x;
        const pt = `translate(${a.x.toFixed(0)} ${a.y.toFixed(0)}) rotate(${((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI).toFixed(0)})`;
        if (pt !== drawnPrinter) printer.current.setAttribute("transform", (drawnPrinter = pt));
      }
      if (track) {
        // keep clear of the evidence: once the cards are on the table, ride on their right
        const lane = ch >= 2 ? 0.94 : 0.78;
        const want = Math.min(headX - 110, x + (railW + lane * (pinW - railW) - ax) / z);
        if (reduced) sk.snap([want]);
        else sk.step([want], 0.55, dt);
        const sx = sk.x[0]!, speed = sk.v[0]!;
        const at = track(sx);
        if (Math.abs(speed) > 45) facing = speed > 0 ? 1 : -1;
        skate.update(reduced ? 0 : dt, reduced ? 0 : speed);
        rg.setAttribute("transform", `translate(${at.x.toFixed(1)} ${at.y.toFixed(1)}) rotate(${at.deg.toFixed(2)}) scale(${(1.4 * facing).toFixed(2)} 1.4)`);
        // the thought rises from the head: anchored to the rig's real crown (raised hands included), never on top of him
        if (bubble.current) {
          const h = skate.head(), r = (at.deg * Math.PI) / 180, lx = h.x * 1.4 * facing, ly = h.y * 1.4;
          const hx = at.x + lx * Math.cos(r) - ly * Math.sin(r), hy = at.y + lx * Math.sin(r) + ly * Math.cos(r);
          // ease the anchor so the cloud floats instead of bobbing with every push
          const k = reduced ? 1 : Math.min(1, dt * 7);
          thought.x += (hx - thought.x) * (thought.init ? k : 1);
          thought.y += (hy - thought.y) * (thought.init ? k : 1);
          thought.init = true;
          bubble.current.style.transform = `translate(${thought.x.toFixed(1)}px, ${thought.y.toFixed(1)}px)`;
          bubble.current.dataset.face = facing > 0 ? "r" : "l";
        }
        // the wheels only roll while the story fills the screen; past it, or in another tab, they are silent
        roll(reduced || !filling() ? 0 : clamp(Math.abs(speed) / 900));
      }
      if (ch !== lastCh) {
        if (lastCh >= 0 && ch !== lastCh && !reduced) {
          const act = ACT[ch]!;
          skate.ollie(act.trick);
          // The story is silent while it scrolls: sounds on every chapter felt loud and added work to each frame.
          // after the landing: headphones down to the neck, then the gesture and the line
          clearTimeout(beat1);
          clearTimeout(beat2);
          beat1 = window.setTimeout(() => {
            skate.gesture(act.g ? ["headphones", act.g] : ["headphones"]);
            setTalking(true);
          }, 760);
          // then headphones back on, and ride
          beat2 = window.setTimeout(() => {
            skate.gesture(null);
            setTalking(false);
          }, 760 + HOLD_MS);
        }
        setChapter((lastCh = ch));
      }
      const t = i === 0 ? clamp((local - 0.55) / 0.4) : i >= 1 ? 1 : 0; // scrolling types the sentence
      const tc = Math.round(t * SAY.length);
      if (tc !== lastTyped && sayRef.current) sayRef.current.textContent = SAY.slice(0, (lastTyped = tc));
      raf = onScreen ? requestAnimationFrame(frame) : 0;
    };
    // Run the camera only while the story is on screen; elsewhere on the page it cost every frame for nothing.
    let onScreen = true;
    const io = new IntersectionObserver(([e]) => {
      const was = onScreen;
      onScreen = !!e?.isIntersecting;
      if (!onScreen) roll(0);
      if (onScreen && !was && !raf) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    }, { rootMargin: "200px 0px" });
    io.observe(sec);
    raf = requestAnimationFrame(frame);
    return () => {
      io.disconnect();
      ro.disconnect();
      removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
      roll(0);
      skate.root.remove();
      clearTimeout(beat1);
      clearTimeout(beat2);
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
          <p className="koi-tip" role="status" style={{ ["--tip-x" as string]: `${tip.x + 24}px`, top: tip.y }}>
            <b>Tip</b> {TIPS[tip.i]}
          </p>
        )}
        <div className="story-grid" ref={grid} aria-hidden />
        <div className="story-world" ref={world} data-ch={chapter} aria-hidden>
          {/* the receipt tape: printed on as the story goes, with a torn, perforated edge */}
          <svg className="story-tape" width="1" height="1">
            <defs>
              <path id="tape-path" d={TAPE_D} />
              <mask id="tape-reveal" maskUnits="userSpaceOnUse" x="-600" y="0" width="4000" height="900">
                <path ref={reveal} d={TAPE_D} pathLength={1} className="tape-mask" />
              </mask>
            </defs>
            <g mask="url(#tape-reveal)">
              <use href="#tape-path" className="tape-shadow" />
              <use href="#tape-path" className="tape-teeth" />
              <use href="#tape-path" className="tape-band" />
              <use href="#tape-path" className="tape-rule" />
              <text className="tape-text" dy="5">
                <textPath href="#tape-path" startOffset="40">
                  {TAPE.map(([a, b], i) => (
                    <tspan key={i}>
                      <tspan className="tape-k">{a}</tspan>
                      {"  ·····  "}
                      <tspan className="tape-v">{b}</tspan>
                      <tspan className="tape-sep">{"   ✶   "}</tspan>
                    </tspan>
                  ))}
                </textPath>
              </text>
            </g>
          </svg>
          {/* the printer head, always at the end of the paper: its own layer, so moving it never repaints the tape */}
          <svg className="story-tape story-printer" width="1" height="1">
            <g ref={printer} className="tape-printer">
              <rect x="-14" y="-42" width="40" height="84" rx="10" />
              <rect x="-6" y="-30" width="4" height="60" rx="2" className="slot" />
              <circle cx="14" cy="-28" r="3.5" className="led" />
            </g>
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

          {/* his thoughts: a cloud that floats clear above his head, joined to it by two rising puffs */}
          <div className={`sk-bubble sk-thought ${talking ? "on" : ""}`} ref={bubble} data-face="r" aria-hidden>
            <i className="sk-puff p1" />
            <i className="sk-puff p2" />
            <p key={chapter}>{ACT[chapter]!.say}</p>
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
              <span ref={sayRef} />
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
              {...dragFlip(zoom)}
              className={`w-card w-${c.kind} ${shows(c) ? "on" : ""} ${state(c) ? `is-${state(c)}` : ""}`}
              style={{ left: c.x, top: c.y, width: CW, minHeight: CH, ["--r" as string]: `${c.r}deg`, transitionDelay: shows(c) ? `${(c.fate === "new" ? 350 : 0) + k * 55}ms` : "0ms" }}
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
        </div>

        <div className="story-hud">
          <h2 className="story-h">How it works</h2>
          <ol className="story-steps">
            {KEYS.map((k, i) => (
              <li key={k.title} className={i === chapter ? "is-on" : i < chapter ? "is-done" : ""}>
                <button type="button" onClick={() => jumpTo(section.current, i, KEYS.length - 1)} aria-current={i === chapter ? "step" : undefined}>
                  <span className="num">{i + 1}</span>
                  <span className="t">{k.title}</span>
                </button>
                {i === chapter && (
                  <p className="story-line" key={chapter}>
                    {k.line}
                  </p>
                )}
              </li>
            ))}
          </ol>
          <p className="story-note">Illustration. Brands and posts are invented. Drag a card, or click it to flip.</p>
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

/** Scrolls so chapter i sits in its hold. */
function jumpTo(sec: HTMLElement | null, i: number, n: number) {
  if (!sec) return;
  const pin = sec.firstElementChild as HTMLElement;
  const top = sec.getBoundingClientRect().top + scrollY - (parseFloat(getComputedStyle(pin).top) || 0);
  const span = sec.offsetHeight - pin.offsetHeight;
  scrollTo({ top: top + (span * Math.min(1, (i + (i === n ? 0 : 0.18)) / n)) + 2, behavior: "smooth" });
}

/**
 * Cards on the table can be picked up: drag one (it follows the pointer at the camera's zoom and
 * springs home on release), or click it to flip it over to its receipt.
 */
function dragFlip(zoom: { current: number }) {
  let sx = 0, sy = 0, moved = false, id = -1;
  return {
    onPointerDown(e: React.PointerEvent<HTMLElement>) {
      const el = e.currentTarget;
      if (!el.classList.contains("on")) return;
      id = e.pointerId;
      sx = e.clientX;
      sy = e.clientY;
      moved = false;
      el.setPointerCapture(id);
      el.classList.add("is-held");
    },
    onPointerMove(e: React.PointerEvent<HTMLElement>) {
      if (e.pointerId !== id) return;
      const dx = (e.clientX - sx) / zoom.current, dy = (e.clientY - sy) / zoom.current;
      if (Math.hypot(dx, dy) > 4) moved = true;
      e.currentTarget.style.translate = `${dx.toFixed(1)}px ${dy.toFixed(1)}px`;
      e.currentTarget.style.setProperty("--tilt", `${clamp(dx * 0.05, -8, 8).toFixed(1)}deg`);
    },
    onPointerUp(e: React.PointerEvent<HTMLElement>) {
      if (e.pointerId !== id) return;
      const el = e.currentTarget;
      id = -1;
      el.classList.remove("is-held");
      el.style.translate = "";
      el.style.setProperty("--tilt", "0deg");
      if (!moved) {
        el.classList.toggle("is-flipped");
        play("tick");
      } else play("pop", 0.6);
    },
    onPointerCancel(e: React.PointerEvent<HTMLElement>) {
      id = -1;
      e.currentTarget.classList.remove("is-held");
      e.currentTarget.style.translate = "";
    },
  };
}
