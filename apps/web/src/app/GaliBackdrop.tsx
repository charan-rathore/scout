import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";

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
/** Road names along the lanes, the way a printed city map labels them. */
const ROAD_NAMES = ["Station Road", "Civil Lines Marg", "Gandhi Bazaar", "Kali Bari Road"];

type Kind = "auto" | "scooter" | "bus" | "car" | "cycle" | "walker";
/** Who moves along which lane: [lane, seconds per trip, delay, kind]. Slower things take longer, as on a real street. */
const MOVERS: Array<[number, number, number, Kind]> = [
  [0, 26, 0, "auto"], [0, 44, -20, "cycle"], [0, 34, -11, "scooter"],
  [1, 38, -6, "bus"], [1, 24, -15, "scooter"], [1, 52, -30, "walker"],
  [2, 30, -9, "car"], [2, 48, -27, "walker"],
  [3, 22, -3, "scooter"], [3, 32, -18, "auto"],
  // the market hour: more people on foot and on two wheels, staggered so they never bunch up
  [0, 58, -40, "walker"], [0, 30, -5, "scooter"],
  [1, 62, -44, "walker"], [1, 40, -24, "cycle"],
  [2, 26, -16, "auto"], [2, 56, -8, "walker"],
  [3, 46, -36, "cycle"], [3, 28, -12, "car"],
];

/**
 * Vehicles seen from above, nose pointing along +x so animateMotion's `rotate="auto"` steers them down the road.
 * Drawn, not photographed: an auto-rickshaw in green and haldi, a scooter with its rider, a red city bus, a car,
 * a cyclist, a person walking.
 */
function Vehicle({ kind }: { kind: Kind }) {
  switch (kind) {
    case "auto":
      return (
        <g className="veh veh-auto">
          <ellipse cx="0" cy="0" rx="12" ry="7.5" className="veh-shadow" />
          <path d="M-10 -6 H4 Q11 -6 12 0 Q11 6 4 6 H-10 Z" className="veh-body" />
          <rect x="-9" y="-5" width="11" height="10" rx="2.5" className="veh-roof" />
          <rect x="6" y="-3" width="3" height="6" rx="1" className="veh-glass" />
        </g>
      );
    case "scooter":
      return (
        <g className="veh veh-scooter">
          <ellipse cx="0" cy="0" rx="9" ry="4" className="veh-shadow" />
          <rect x="-8" y="-1.6" width="16" height="3.2" rx="1.6" className="veh-frame" />
          <rect x="5" y="-4" width="1.6" height="8" rx="0.8" className="veh-bar" />
          <circle cx="-1" cy="0" r="3.2" className="veh-rider" />
          <circle cx="-1" cy="0" r="1.8" className="veh-helmet" />
        </g>
      );
    case "bus":
      return (
        <g className="veh veh-bus">
          <rect x="-24" y="-8" width="48" height="16" rx="3" className="veh-shadow" />
          <rect x="-23" y="-7" width="46" height="14" rx="2.5" className="veh-body" />
          <rect x="-20" y="-4" width="38" height="8" rx="1.5" className="veh-roof" />
          <rect x="19" y="-5.5" width="3" height="11" rx="1" className="veh-glass" />
        </g>
      );
    case "car":
      return (
        <g className="veh veh-car">
          <rect x="-12" y="-6.5" width="24" height="13" rx="4" className="veh-shadow" />
          <rect x="-11" y="-5.5" width="22" height="11" rx="3.5" className="veh-body" />
          <rect x="-4" y="-4.5" width="9" height="9" rx="2" className="veh-glass" />
        </g>
      );
    case "cycle":
      return (
        <g className="veh veh-cycle">
          <rect x="-7" y="-0.8" width="14" height="1.6" rx="0.8" className="veh-frame" />
          <circle cx="-1" cy="0" r="2.6" className="veh-rider" />
        </g>
      );
    default:
      return <circle r="2.6" className="veh veh-walker" />;
  }
}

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

  // The visitor's own neighbourhood: real road and shop names around their city, once per visit. A miss keeps the drawn street.
  const [near, setNear] = useState<{ roads: string[]; shops: Array<{ name: string; hi: string }> } | null>(() => {
    try { return JSON.parse(sessionStorage.getItem("scout.near") ?? "null"); } catch { return null; }
  });
  useEffect(() => {
    if (near) return;
    const ctl = new AbortController();
    api.nearMe(ctl.signal).then((n) => {
      if (!n.roads.length && !n.shops.length) return;
      const v = { city: n.city, roads: n.roads, shops: n.shops };
      try { sessionStorage.setItem("scout.near", JSON.stringify(v)); } catch { /* private mode */ }
      setNear(v);
      dispatchEvent(new CustomEvent("scout:near", { detail: v })); // the search box offers these shops as examples
    }).catch(() => {});
    return () => ctl.abort();
  }, [near]);
  const roadNames = ROAD_NAMES.map((n, i) => near?.roads[i] ?? n);
  const shopList = SHOPS.map((s, i) => (near?.shops[i] ? { ...s, name: near.shops[i]!.name, hi: near.shops[i]!.hi } : s));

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
          {/* the map under the street: contour lines, a river, a park, blocks of houses */}
          <g className="gali-contours">
            {[0, 1, 2, 3, 4].map((i) => (
              <path key={i} d={`M-520 ${-300 + i * 22} C -380 ${-330 + i * 30}, -240 ${-250 + i * 18}, -60 ${-290 + i * 26} S 260 ${-260 + i * 20}, 520 ${-300 + i * 28}`} />
            ))}
            {[0, 1, 2, 3].map((i) => <ellipse key={`h${i}`} cx="380" cy="-230" rx={40 + i * 26} ry={22 + i * 15} />)}
          </g>
          <path className="gali-river" d="M-520 250 C -380 220, -300 300, -160 280 S 60 330, 200 300 S 420 330, 520 290" />
          <path className="gali-park" d="M-440 -250 h120 a14 14 0 0 1 14 14 v62 a14 14 0 0 1 -14 14 h-120 a14 14 0 0 1 -14 -14 v-62 a14 14 0 0 1 14 -14 z" />
          <g className="gali-blocks">
            {[[-420, -10], [-330, 190], [-40, -160], [40, 170], [300, 30], [330, -130], [-250, 30], [210, 210]].map(([x, y], i) => (
              <g key={i} transform={`translate(${x} ${y})`}>
                <rect x="0" y="0" width="54" height="34" rx="4" /><rect x="60" y="0" width="30" height="34" rx="4" /><rect x="0" y="40" width="90" height="22" rx="4" />
              </g>
            ))}
          </g>
          <g className="gali-lanes">
            {LANES.map((d, i) => <path key={i} d={d} />)}
            <path d="M-480 -240 C -330 -230, -200 -260, -40 -250" className="is-faint" />
            <path d="M220 260 C 320 250, 400 280, 480 270" className="is-faint" />
          </g>
          <g className="gali-centre">{LANES.map((d, i) => <path key={i} d={d} />)}</g>
          <g className="gali-roadnames">
            {roadNames.map((n, i) => (
              <text key={i} dy="-16"><textPath href={`#gali-lane-${i}`} startOffset={i < 2 ? "62%" : "72%"}>{n}</textPath></text>
            ))}
          </g>
          {/* landmarks that bring people past a shop (the same kinds Scout counts from OpenStreetMap) */}
          <g className="gali-marks">
            <g transform="translate(-360 -150)"><path d="M-7 8 h14 v-6 l-3 -2 l-2 -9 l-2 -4 l-2 4 l-2 9 l-3 2 z" className="mark-temple" /><text y="22">मंदिर</text></g>
            <g transform="translate(420 -40)"><rect x="-9" y="-6" width="18" height="13" rx="1.5" className="mark-school" /><path d="M-11 -6 L0 -13 L11 -6 Z" className="mark-school" /><text y="22">स्कूल</text></g>
            <g transform="translate(-60 -130)"><rect x="-2" y="-12" width="3" height="16" className="mark-stop" /><rect x="-7" y="-15" width="13" height="7" rx="2" className="mark-stop" /><text y="18">बस स्टॉप</text></g>
            <text x="-380" y="-200" className="mark-park">पार्क</text>
            <text x="-60" y="318" className="mark-river">नदी</text>
          </g>
          <g className="gali-compass" transform="translate(440 -270)">
            <circle r="18" /><path d="M0 -15 L4 0 L0 15 L-4 0 Z" /><path d="M0 -15 L4 0 L-4 0 Z" className="north" /><text y="-22">N</text>
          </g>
          <g className="gali-scale" transform="translate(-460 300)">
            <path d="M0 0 h80 M0 -4 v8 M40 -3 v6 M80 -4 v8" /><text x="0" y="-8">0</text><text x="74" y="-8">100 m</text>
          </g>
          <g className="gali-rings">
            <circle r="120" /><circle r="215" /><circle r="310" />
            <text x="0" y="-126">200 m</text><text x="0" y="-221">500 m</text><text x="0" y="-316">1 km</text>
          </g>
          <g className="gali-movers">
            {MOVERS.map(([lane, dur, delay, kind], i) => (
              <g key={i} className={`gali-mover is-${kind}`}>
                {/* keep left, as Indian traffic does: vehicles ride a few px off the centre line */}
                <g transform={`translate(0 ${kind === "walker" ? 13 : i % 2 ? 5 : -5})`}><Vehicle kind={kind} /></g>
                <animateMotion dur={`${dur}s`} begin={`${delay}s`} repeatCount="indefinite" rotate="auto">
                  <mpath href={`#gali-lane-${lane}`} />
                </animateMotion>
              </g>
            ))}
          </g>
          <g className="gali-sweep"><path d="M0 0 L 0 -330 A 330 330 0 0 1 233 -233 Z" /></g>
        </g>
        <g className="gali-layer gali-near">
          {shopList.map((s, i) => (
            <g key={i} transform={`translate(${s.x * k} ${s.y * (narrow ? 1.12 : 1)})`}>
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
