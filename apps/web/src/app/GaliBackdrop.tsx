import { useEffect, useRef, useState } from "react";

/**
 * The research screen's backdrop: the owner's gali (street), alive. Lanes with scooters and people moving along them,
 * neighbour shopfronts with striped awnings and their names in Hindi, and catchment rings around the shop in the middle,
 * where Scout sits. The street leans gently towards the pointer and a soft light follows it; the shopfront nearest the
 * pointer lifts and its awning flutters. While Scout researches, a sweep turns and the shops light up one by one, the
 * way the real research reads nearby listings, reviews and ads.
 * SVG with CSS transforms; decorative, hidden from assistive tech. Reduced motion: a still street.
 */
type Shop = { x: number; y: number; name: string; hi: string; tone: "haldi" | "rani" | "indigo" | "forest" };
const SHOPS: Shop[] = [
  { x: -300, y: -120, name: "kirana", hi: "किराना", tone: "haldi" },
  { x: -210, y: 150, name: "mithai", hi: "मिठाई", tone: "rani" },
  { x: -110, y: -230, name: "chai", hi: "चाय", tone: "forest" },
  { x: 160, y: -190, name: "medical", hi: "दवाई", tone: "indigo" },
  { x: 280, y: -40, name: "bakery", hi: "बेकरी", tone: "haldi" },
  { x: 235, y: 175, name: "kapda", hi: "कपड़ा", tone: "rani" },
  { x: -350, y: 60, name: "dairy", hi: "डेयरी", tone: "indigo" },
  { x: 60, y: 250, name: "sabzi", hi: "सब्ज़ी", tone: "forest" },
  { x: 380, y: 110, name: "tailor", hi: "दर्ज़ी", tone: "haldi" },
];
const LANES = [
  "M-480 -60 C -260 -40, -120 -90, 40 -70 S 320 -10, 480 -40",
  "M-480 110 C -300 90, -160 140, 10 120 S 300 80, 480 140",
  "M-150 -320 C -130 -150, -170 -10, -140 140 S -110 260, -130 320",
  "M140 -320 C 120 -180, 170 -40, 150 90 S 120 240, 160 320",
];
/** Who moves along which lane: [lane, seconds per trip, delay, kind]. */
const MOVERS: Array<[number, number, number, "scooter" | "walker"]> = [
  [0, 22, 0, "scooter"], [0, 38, -14, "walker"], [1, 26, -6, "scooter"], [1, 44, -30, "walker"],
  [2, 30, -9, "walker"], [3, 24, -3, "scooter"], [3, 40, -22, "walker"],
];

export function GaliBackdrop({ phase }: { phase: "idle" | "connecting" | "listening" | "thinking" | "speaking" }) {
  const root = useRef<HTMLDivElement>(null);
  const shops = useRef<Array<SVGGElement | null>>([]);
  // A phone is portrait: pull the shops in so the street still has shops on screen, not only lanes.
  const [narrow, setNarrow] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 640px)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 640px)");
    const on = () => setNarrow(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const k = narrow ? 0.36 : 1;

  // The pointer: the street leans towards it (parallax by depth), a light follows it, the nearest shop lifts.
  useEffect(() => {
    const el = root.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    let tx = 0, ty = 0, cx = 0, cy = 0, px = -1, py = -1;
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      tx = (e.clientX - r.left) / r.width - 0.5;
      ty = (e.clientY - r.top) / r.height - 0.5;
      px = e.clientX;
      py = e.clientY;
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const tick = () => {
      raf = 0;
      cx += (tx - cx) * 0.12;
      cy += (ty - cy) * 0.12;
      el.style.setProperty("--mx", cx.toFixed(4));
      el.style.setProperty("--my", cy.toFixed(4));
      el.style.setProperty("--lx", `${px}px`);
      el.style.setProperty("--ly", `${py}px`);
      let best = -1, bestD = 140;
      shops.current.forEach((s, i) => {
        if (!s) return;
        const b = s.getBoundingClientRect();
        const d = Math.hypot(b.x + b.width / 2 - px, b.y + b.height / 2 - py);
        if (d < bestD) { bestD = d; best = i; }
      });
      shops.current.forEach((s, i) => s?.classList.toggle("is-near", i === best));
      if (Math.abs(tx - cx) > 0.001 || Math.abs(ty - cy) > 0.001) raf = requestAnimationFrame(tick);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div className="gali" data-phase={phase} aria-hidden="true" ref={root}>
      <div className="gali-light" />
      <svg viewBox={narrow ? "-250 -320 500 640" : "-480 -320 960 640"} preserveAspectRatio="xMidYMid slice">
        <defs>
          {LANES.map((d, i) => <path key={i} id={`gali-lane-${i}`} d={d} />)}
        </defs>
        <g className="gali-layer gali-far">
          <g className="gali-lanes">
            {LANES.map((d, i) => <path key={i} d={d} />)}
            <path d="M-480 -240 C -330 -230, -200 -260, -40 -250" className="is-faint" />
            <path d="M220 260 C 320 250, 400 280, 480 270" className="is-faint" />
          </g>
          <g className="gali-rings">
            <circle r="120" /><circle r="215" /><circle r="310" />
            <text x="0" y="-126">200 m</text><text x="0" y="-221">500 m</text><text x="0" y="-316">1 km</text>
          </g>
          <g className="gali-movers">
            {MOVERS.map(([lane, dur, delay, kind], i) => (
              <g key={i} className={`gali-mover is-${kind}`}>
                {kind === "scooter" ? <><rect x="-7" y="-3.5" width="14" height="7" rx="3.5" /><circle cx="-5" cy="4" r="2.4" /><circle cx="5" cy="4" r="2.4" /></> : <circle r="3.2" />}
                <animateMotion dur={`${dur}s`} begin={`${delay}s`} repeatCount="indefinite" rotate={kind === "scooter" ? "auto" : undefined}>
                  <mpath href={`#gali-lane-${lane}`} />
                </animateMotion>
              </g>
            ))}
          </g>
          <g className="gali-sweep"><path d="M0 0 L 0 -330 A 330 330 0 0 1 233 -233 Z" /></g>
        </g>
        <g className="gali-layer gali-near">
          {SHOPS.map((s, i) => (
            <g key={s.name} transform={`translate(${s.x * k} ${s.y * (narrow ? 1.12 : 1)})`}>
              <g className={`gali-shop is-${s.tone}`} style={{ ["--i" as string]: i }} ref={(n) => { shops.current[i] = n; }}>
                <circle className="gali-ping" r="16" />
                <rect className="gali-front" x="-17" y="-8" width="34" height="22" rx="3" />
                <rect className="gali-door" x="-5" y="2" width="10" height="12" rx="1.5" />
                <g className="gali-awning">
                  <path d="M-20 -8 L20 -8 L17 -17 L-17 -17 Z" />
                  {[-12, -4, 4, 12].map((x) => <path key={x} className="gali-stripe" d={`M${x - 3} -8 L${x + 3} -8 L${x + 2.4} -17 L${x - 2.4} -17 Z`} />)}
                </g>
                <text className="gali-hi" y="30">{s.hi}</text>
                <text className="gali-en" y="42">{s.name}</text>
              </g>
            </g>
          ))}
        </g>
      </svg>
    </div>
  );
}
