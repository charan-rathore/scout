import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { play } from "../lib/sound";

/**
 * Scout's mark: a round, fluffy robin seen from the front. Original artwork for Scout.
 *
 * It is alive when shown large enough to notice: the fur at its edge ruffles in a breeze (a ring of
 * small tufts that sway on their roots, plus a slowly drifting turbulence displacement), it looks
 * left and right, blinks, and now and then tucks its legs away to sit fluffed up before standing
 * again. Click it and it sings a short phrase while the beak opens and two notes float off.
 *
 * `tile` sets it on its icy square for app-icon use. Adding the `is-chirp` class to the svg from
 * outside (Landing does this on first gesture) plays the same beak and hop animation silently.
 */

const CX = 32;
const CY = 34;
const R = 17.8;

/** A deterministic jitter so the fur is identical on server, client and favicon. */
const j = (i: number, k: number) => {
  const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

type Tuft = { d: string; ox: number; oy: number; fill: string; delay: number; amp: number };

const TUFTS: Tuft[] = (() => {
  // Flame-licked fur: every tuft sweeps upward and in toward the crown, longest at the top centre,
  // so the silhouette rises into one sharp tip like a candle flame instead of radiating like a sun.
  const out: Tuft[] = [];
  const N = 72;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 + j(i, 1) * 0.06;
    const rx = Math.cos(a), ry = Math.sin(a);
    const top = Math.max(0, -ry); // 1 at the crown, 0 at the equator and below
    const centre = Math.exp(-((a + Math.PI / 2 + (a > Math.PI / 2 ? -2 * Math.PI : 0)) ** 2) / 0.12); // a narrow bump at the very top
    const len = 1.5 + top * top * 4.0 + centre * 4.4 + j(i, 2) * 0.9 - Math.max(0, ry) * 0.5;
    // direction: radial, bent up and toward the centre line
    let dx = rx * (1 - 0.55 * top) - rx * 0.35 * top, dy = ry * (1 - 0.6) - 0.6 - top * 0.2;
    if (ry > 0.2) { dx = rx; dy = ry * 0.8 - 0.2; } // underside: short, soft, mostly radial
    const dl = Math.hypot(dx, dy) || 1;
    dx /= dl; dy /= dl;
    const w = 0.085 + j(i, 3) * 0.03;
    const bx = (ang: number) => [CX + Math.cos(ang) * (R - 1.4), CY + Math.sin(ang) * (R - 1.4)] as const;
    const [b1x, b1y] = bx(a - w), [b2x, b2y] = bx(a + w);
    const [ox, oy] = [CX + rx * (R - 1), CY + ry * (R - 1)];
    const tx = ox + dx * len, ty = oy + dy * len;
    // the lick curves: control points start radial, the tip turns into the flow
    const c1x = ox + rx * len * 0.45 - dy * 0.5, c1y = oy + ry * len * 0.45 + dx * 0.5;
    const c2x = ox + rx * len * 0.35 + dy * 0.5, c2y = oy + ry * len * 0.35 - dx * 0.5;
    const shade = 0.5 - ry * 0.5;
    const l = Math.round(58 + shade * 52 + j(i, 5) * 12);
    const f = (n: number) => n.toFixed(2);
    out.push({
      d: `M${f(b1x)} ${f(b1y)}Q${f(c1x)} ${f(c1y)} ${f(tx)} ${f(ty)}Q${f(c2x)} ${f(c2y)} ${f(b2x)} ${f(b2y)}Z`,
      ox,
      oy,
      fill: `rgb(${l},${l + 4},${l + 14})`,
      delay: -(j(i, 6) * 1.6 + (rx + 1) * 0.3),
      amp: (4 + j(i, 7) * 6 + top * 4) * (rx < 0 ? -1 : 1),
    });
  }
  return out;
})();

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const m = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!m) return;
    setReduced(m.matches);
    const on = () => setReduced(m.matches);
    m.addEventListener?.("change", on);
    return () => m.removeEventListener?.("change", on);
  }, []);
  return reduced;
}

export function Bird({
  size = 28,
  tile = true,
  blink = true,
  alive = true,
  singOnClick = true,
  title,
}: {
  size?: number;
  tile?: boolean;
  blink?: boolean;
  /** Breeze, glances, sitting down. Off for favicons and print. */
  alive?: boolean;
  singOnClick?: boolean;
  title?: string;
}) {
  const id = useId().replace(/:/g, "");
  const f = (n: string) => `${n}-${id}`;
  const ref = useRef<SVGSVGElement>(null);
  const reduced = useReducedMotion();
  const live = alive && !reduced;

  const sing = (e: React.MouseEvent) => {
    if (!singOnClick) return;
    // the bird sits inside the home link in headers: a click on the bird sings, the word still links
    e.preventDefault();
    e.stopPropagation();
    play("song");
    const el = ref.current;
    if (!el) return;
    el.classList.remove("is-chirp");
    void el.getBoundingClientRect();
    el.classList.add("is-chirp");
    window.setTimeout(() => el.classList.remove("is-chirp"), 1100);
  };

  return (
    <svg
      ref={ref}
      viewBox="0 0 64 64"
      width={size}
      height={size}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={`bird${live ? " is-alive" : ""}${singOnClick ? " is-tappable" : ""}`}
      onClick={sing}
    >
      <defs>
        <radialGradient id={f("sky")} cx="35%" cy="25%" r="90%">
          <stop offset="0" stopColor="#d6eff6" />
          <stop offset=".55" stopColor="#a7d4e3" />
          <stop offset="1" stopColor="#86bdd1" />
        </radialGradient>
        <radialGradient id={f("body")} cx="36%" cy="26%" r="78%">
          <stop offset="0" stopColor="#9097a3" />
          <stop offset=".5" stopColor="#626877" />
          <stop offset="1" stopColor="#3c404c" />
        </radialGradient>
        <radialGradient id={f("chest")} cx="42%" cy="30%" r="78%">
          <stop offset="0" stopColor="#ffb468" />
          <stop offset=".45" stopColor="#ff8a3a" />
          <stop offset=".82" stopColor="#ea5f2c" />
          <stop offset="1" stopColor="#cf4a28" />
        </radialGradient>
        <radialGradient id={f("belly")} cx="50%" cy="85%" r="60%">
          <stop offset="0" stopColor="#b8432d" stopOpacity=".5" />
          <stop offset="1" stopColor="#b8432d" stopOpacity="0" />
        </radialGradient>
        {/* the fur's ragged edge; its noise drifts slowly so the outline breathes in the breeze */}
        <filter id={f("fur")} x="-15%" y="-15%" width="130%" height="130%">
          <feTurbulence type="fractalNoise" baseFrequency=".62" numOctaves="2" seed="7" result="n">
            {live && <animate attributeName="baseFrequency" values=".58;.7;.62;.58" dur="3.4s" repeatCount="indefinite" />}
          </feTurbulence>
          <feDisplacementMap in="SourceGraphic" in2="n" scale="1.25" />
        </filter>
        <filter id={f("soft")} x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="1" seed="2" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale=".9" />
        </filter>
        <filter id={f("speck")}>
          <feTurbulence type="fractalNoise" baseFrequency="1.4" numOctaves="1" seed="3" />
          <feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 9 -6.2" />
        </filter>
      </defs>

      {tile && (
        <g>
          <rect width="64" height="64" rx="16" fill={`url(#${f("sky")})`} />
          <rect width="64" height="64" rx="16" filter={`url(#${f("speck")})`} opacity=".7" />
        </g>
      )}

      {/* shadow on the snow; it widens when the bird sits */}
      <ellipse className="bird-shadow" cx="32" cy="56.4" rx="12.5" ry="2.1" fill="#2f5f73" opacity=".26" />

      <g className="bird-stance">
        {/* legs: short, rounded, three soft toes each; they fold up when it sits */}
        <g className="bird-legs" fill="none" stroke="#26262c" strokeLinecap="round" strokeLinejoin="round">
          <path d="M28.2 49.4c-.1 1.9-.2 3.6-.3 5.4M35.8 49.4c.1 1.9.2 3.6.3 5.4" strokeWidth="1.9" />
          <path d="M27.9 54.9l-2.3 1M27.9 54.9l-.3 1.5M27.9 54.9l1.6 1.2M36.1 54.9l2.3 1M36.1 54.9l.3 1.5M36.1 54.9l-1.6 1.2" strokeWidth="1.35" />
        </g>

        <g className="bird-body">
          {/* wind-blown fur ring + the round body, roughened together */}
          <g filter={`url(#${f("fur")})`}>
            {TUFTS.map((t, i) => (
              <path
                key={i}
                className="bird-tuft"
                d={t.d}
                fill={t.fill}
                style={{ transformOrigin: `${t.ox.toFixed(2)}px ${t.oy.toFixed(2)}px`, animationDelay: `${t.delay.toFixed(2)}s`, "--amp": `${t.amp.toFixed(1)}deg` } as CSSProperties}
              />
            ))}
            <circle cx={CX} cy={CY} r={R} fill={`url(#${f("body")})`} />
            {/* crown feathers that catch the wind */}
            <path className="bird-crest" d="M29.4 17.6C29 14 30.6 11 33 8.6c-.4 2 .2 3.8 1.4 5.1.1-1.3.6-2.3 1.4-3-.3 2.6.2 4.6-.4 6.9" fill="#686e7c" />
          </g>

          {/* the orange face and chest */}
          <g filter={`url(#${f("soft")})`}>
            <circle cx="32" cy="37" r="13.6" fill={`url(#${f("chest")})`} />
            <ellipse cx="32" cy="43" rx="11" ry="7" fill={`url(#${f("belly")})`} />
          </g>
          <ellipse cx="26" cy="22.6" rx="7" ry="3" fill="#fff" opacity=".13" />

          {/* the face glances left and right as one piece */}
          <g className="bird-face">
            <g className={blink ? "bird-eye" : undefined}>
              <ellipse cx="25.6" cy="31" rx="3" ry="3.15" fill="#141418" />
              <ellipse cx="38.4" cy="31" rx="3" ry="3.15" fill="#141418" />
              <circle cx="26.6" cy="29.9" r="1" fill="#fff" />
              <circle cx="39.4" cy="29.9" r="1" fill="#fff" />
              <circle cx="24.7" cy="32.2" r=".38" fill="#fff" opacity=".7" />
              <circle cx="37.5" cy="32.2" r=".38" fill="#fff" opacity=".7" />
            </g>
            {/* beak: a small dark diamond in two halves; the lower one drops when it sings */}
            <path d="M30.5 33.1 32 31.3l1.5 1.8z" fill="#2b2420" />
            <path className="bird-jaw" d="M30.6 33.2h2.8L32 35z" fill="#3b302a" />
            <ellipse cx="23.2" cy="35.4" rx="2.5" ry="1.5" fill="#ffb3a3" opacity=".55" />
            <ellipse cx="40.8" cy="35.4" rx="2.5" ry="1.5" fill="#ffb3a3" opacity=".55" />
          </g>
        </g>
      </g>

      {/* two little notes float off when it sings */}
      {singOnClick && <g className="bird-notes" fill="#1f1f24">
        <path d="M49 18.5v-5.6l3.2-.9v5.3" stroke="#1f1f24" strokeWidth=".7" fill="none" />
        <ellipse cx="48.2" cy="18.7" rx="1.1" ry=".85" />
        <ellipse cx="51.4" cy="17.4" rx="1.1" ry=".85" />
        <path d="M14 14.5v-4.4" stroke="#1f1f24" strokeWidth=".7" />
        <ellipse cx="13.2" cy="14.7" rx="1.05" ry=".8" />
      </g>}
    </svg>
  );
}
