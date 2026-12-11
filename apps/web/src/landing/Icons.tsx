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
