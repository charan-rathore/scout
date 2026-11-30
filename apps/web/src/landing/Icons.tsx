import { useId, type ReactNode } from "react";

/**
 * Scout's own icon tiles. Superellipse ("squircle", |x|^n + |y|^n = 1, n = 5): the corner
 * curvature ramps up continuously instead of jumping like a rounded rect, which is why
 * it reads as premium. Layers: base gradient, glyph, specular sheen, inner hairline.
 */
function squircle(size = 64, n = 5, steps = 96): string {
  const r = size / 2;
  const pts: string[] = [];
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const c = Math.cos(t), s = Math.sin(t);
    const x = r + r * Math.sign(c) * Math.abs(c) ** (2 / n);
    const y = r + r * Math.sign(s) * Math.abs(s) ** (2 / n);
    pts.push(`${x.toFixed(2)},${y.toFixed(2)}`);
  }
  return `M${pts.join("L")}Z`;
}
const SQ = squircle();

function Tile({ from, to, children, dark = false }: { from: string; to: string; children: ReactNode; dark?: boolean }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 64 64" className="icon-tile" aria-hidden>
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor={from} />
          <stop offset="1" stopColor={to} />
        </linearGradient>
        <linearGradient id={`s${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity={dark ? 0.22 : 0.5} />
          <stop offset="0.45" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={`c${id}`}>
          <path d={SQ} />
        </clipPath>
      </defs>
      <path d={SQ} fill={`url(#g${id})`} />
      <g clipPath={`url(#c${id})`}>
        {children}
        <rect width="64" height="34" fill={`url(#s${id})`} />
      </g>
      <path d={SQ} fill="none" stroke="#fff" strokeOpacity={dark ? 0.12 : 0.45} strokeWidth="1" transform="translate(0.5 0.5) scale(0.984)" />
    </svg>
  );
}

/** A moment in a video: play glyph with a scrubber, playhead marked in marigold. */
export const ReelIcon = () => (
  <Tile from="#ffb45c" to="#ff5a4e">
    <path d="M26 20.5c0-1.6 1.7-2.5 3-1.7l13 8.3c1.2.8 1.2 2.6 0 3.4l-13 8.3c-1.3.8-3-.1-3-1.7Z" fill="#fff" />
    <rect x="15" y="46" width="34" height="3" rx="1.5" fill="#fff" opacity=".45" />
    <rect x="15" y="46" width="11" height="3" rx="1.5" fill="#fff" />
    <circle cx="26" cy="47.5" r="3.4" fill="#ffc233" stroke="#fff" strokeWidth="1.6" />
  </Tile>
);

/** Your voice: a waveform with a natural envelope. */
export const VoiceIcon = () => (
  <Tile from="#2b2b2b" to="#0d0d0d" dark>
    {[10, 18, 28, 20, 34, 24, 14, 22, 12].map((h, i) => (
      <rect key={i} x={14 + i * 4.2} y={32 - h / 2} width="2.4" height={h} rx="1.2" fill={i === 4 ? "#ffc233" : "#fff"} />
    ))}
  </Tile>
);

/** What customers said: two overlapping bubbles. */
export const VoicesIcon = () => (
  <Tile from="#6d7cff" to="#3c47d6">
    <path d="M14 22a7 7 0 0 1 7-7h16a7 7 0 0 1 7 7v8a7 7 0 0 1-7 7h-9l-7 6v-6a7 7 0 0 1-7-7Z" fill="#fff" opacity=".55" />
    <path d="M24 30a6 6 0 0 1 6-6h14a6 6 0 0 1 6 6v7a6 6 0 0 1-6 6v5l-6-5h-8a6 6 0 0 1-6-6Z" fill="#fff" />
    <circle cx="31" cy="33.5" r="1.7" fill="#3c47d6" />
    <circle cx="37" cy="33.5" r="1.7" fill="#3c47d6" />
    <circle cx="43" cy="33.5" r="1.7" fill="#3c47d6" />
  </Tile>
);

/** A verified price. */
export const PriceIcon = () => (
  <Tile from="#ffd75e" to="#ffb31a">
    <path d="M17 26.5 26.5 17H46a1 1 0 0 1 1 1v28a1 1 0 0 1-1 1H26.5L17 37.5Z" fill="#fff" opacity=".92" />
    <circle cx="25" cy="32" r="2.6" fill="#ffb31a" />
    <text x="38" y="38.5" textAnchor="middle" fontFamily="Newsreader Variable, Georgia, serif" fontSize="18" fontWeight="600" fill="#141414">
      ₹
    </text>
  </Tile>
);

/** The brief: a page whose lines end in source marks, sealed. */
export const BriefIcon = () => (
  <Tile from="#ffffff" to="#ecebe6">
    <rect x="17" y="13" width="30" height="38" rx="4" fill="#fff" stroke="#141414" strokeOpacity=".1" />
    {[21, 27, 33].map((y, i) => (
      <g key={y}>
        <rect x="22" y={y} width={i === 1 ? 14 : 18} height="2.6" rx="1.3" fill="#141414" opacity=".75" />
        <circle cx={i === 1 ? 39.5 : 43.5} cy={y + 1.3} r="1.6" fill="#d6195f" />
      </g>
    ))}
    <circle cx="44" cy="46" r="8" fill="#d6195f" />
    <path d="m40.4 46 2.5 2.5 4.6-4.9" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </Tile>
);

/** Rewind: a branch that keeps its history. */
export const RewindIcon = () => (
  <Tile from="#2fd49a" to="#0f9f78">
    <path d="M22 16v32M22 26c0 8 20 4 20 14v8" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
    <circle cx="22" cy="18" r="4" fill="#fff" />
    <circle cx="22" cy="46" r="4" fill="#fff" opacity=".6" />
    <circle cx="42" cy="46" r="4.5" fill="#ffc233" stroke="#fff" strokeWidth="2" />
  </Tile>
);

/** Understanding: a sentence becoming three structured slots. */
export const UnderstandIcon = () => (
  <Tile from="#ff7aa8" to="#d6195f">
    <rect x="13" y="17" width="38" height="7" rx="3.5" fill="#fff" opacity=".55" />
    <path d="M32 26v6" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
    <rect x="13" y="34" width="11" height="13" rx="3" fill="#fff" />
    <rect x="26.5" y="34" width="11" height="13" rx="3" fill="#fff" />
    <rect x="40" y="34" width="11" height="13" rx="3" fill="#ffc233" />
  </Tile>
);

/** Search: a lens over three sources. */
export const SearchIcon = () => (
  <Tile from="#3a3a3a" to="#111" dark>
    <circle cx="29" cy="29" r="11" fill="none" stroke="#fff" strokeWidth="3.4" />
    <path d="m37.5 37.5 9 9" stroke="#ffc233" strokeWidth="4.2" strokeLinecap="round" />
    <circle cx="25.5" cy="26" r="2.2" fill="#fff" opacity=".7" />
  </Tile>
);
