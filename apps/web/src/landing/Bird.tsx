import { useEffect, useId, useRef, useState } from "react";
import { play } from "../lib/sound";

/**
 * Scout's mark: a round, fluffy robin seen from the front. Original artwork for Scout.
 *
 * Painted, not drawn: a soft grey body with a brushed edge, a warm orange chest, big eyes, a tiny
 * diamond beak. When alive, the brushed edge keeps flickering (its noise drifts), the tuft on top
 * flickers like a small flame, it glances left and right, blinks, and now and then tucks its legs
 * away to sit before standing again. Click it and it sings while the beak opens and notes float off.
 *
 * `tile` sets it on its icy square for app-icon use. Adding the `is-chirp` class to the svg from
 * outside (Landing does this on first gesture) plays the same beak and hop animation silently.
 */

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
          <stop offset="0" stopColor="#cdebf3" />
          <stop offset=".55" stopColor="#9fd2e2" />
          <stop offset="1" stopColor="#7fbdd2" />
        </radialGradient>
        <radialGradient id={f("body")} cx="38%" cy="30%" r="75%">
          <stop offset="0" stopColor="#8a8f99" />
          <stop offset=".55" stopColor="#5d6270" />
          <stop offset="1" stopColor="#3f4350" />
        </radialGradient>
        <radialGradient id={f("chest")} cx="45%" cy="32%" r="75%">
          <stop offset="0" stopColor="#ffb064" />
          <stop offset=".45" stopColor="#ff7a2e" />
          <stop offset=".85" stopColor="#e2522a" />
          <stop offset="1" stopColor="#c8432a" />
        </radialGradient>
        <radialGradient id={f("belly")} cx="50%" cy="80%" r="60%">
          <stop offset="0" stopColor="#b8432d" stopOpacity=".55" />
          <stop offset="1" stopColor="#b8432d" stopOpacity="0" />
        </radialGradient>
        {/* the dry-brush edge; when alive its noise drifts, so the fur flickers */}
        <filter id={f("brush")} x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency=".55" numOctaves="2" seed="7" result="n">
            {live && <animate attributeName="baseFrequency" values=".55;.62;.5;.58;.55" dur="1.8s" repeatCount="indefinite" />}
          </feTurbulence>
          <feDisplacementMap in="SourceGraphic" in2="n" scale="1.3" />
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

      {/* shadow on the snow */}
      <ellipse className="bird-shadow" cx="32" cy="55.2" rx="12" ry="2.2" fill="#2f5f73" opacity=".28" />

      <g className="bird-stance">
        {/* legs, as drawn: straight with flat feet; they fold away when it sits */}
        <g className="bird-legs" stroke="#2b2b30" strokeWidth="1.5" strokeLinecap="round" fill="none">
          <path d="M28.6 49.5v5.2M35.4 49.5v5.2M27 54.9h3.4M33.6 54.9h3.4" />
        </g>
        <g className="bird-body">
          <g filter={`url(#${f("brush")})`}>
            <ellipse cx="32" cy="34" rx="18.6" ry="18.2" fill={`url(#${f("body")})`} />
            {/* the tuft: a small flame on the crown */}
            <path className="bird-crest" d="M30.2 16.8c.1-2.6 1.4-4.6 3.1-5.6-.3 1.4.1 2.6.9 3.6.2-.9.6-1.5 1.2-1.9-.1 1.6-.2 2.8-1 4.1" fill="#5d6270" />
            <ellipse cx="32" cy="35.6" rx="13.4" ry="13.6" fill={`url(#${f("chest")})`} />
            <ellipse cx="32" cy="41" rx="11" ry="7.6" fill={`url(#${f("belly")})`} />
            <ellipse cx="27" cy="22" rx="6.5" ry="3.2" fill="#fff" opacity=".12" />
          </g>
          <g className="bird-face">
            <g className={blink ? "bird-eye" : undefined}>
              <ellipse cx="24.6" cy="27.4" rx="2.6" ry="2.8" fill="#16161a" />
              <ellipse cx="39.4" cy="27.4" rx="2.6" ry="2.8" fill="#16161a" />
              <circle cx="25.4" cy="26.4" r=".85" fill="#fff" />
              <circle cx="40.2" cy="26.4" r=".85" fill="#fff" />
            </g>
            <path d="M30.2 28.8 32 26.6l1.8 2.2z" fill="#2b2420" />
            <path className="bird-jaw" d="M30.4 28.9h3.2L32 30.6z" fill="#3b302a" />
            <ellipse cx="22.4" cy="31.4" rx="2.4" ry="1.5" fill="#ff9e8a" opacity=".45" />
            <ellipse cx="41.6" cy="31.4" rx="2.4" ry="1.5" fill="#ff9e8a" opacity=".45" />
          </g>
        </g>
      </g>

      {singOnClick && (
        <g className="bird-notes" fill="#1f1f24">
          <path d="M49 18.5v-5.6l3.2-.9v5.3" stroke="#1f1f24" strokeWidth=".7" fill="none" />
          <ellipse cx="48.2" cy="18.7" rx="1.1" ry=".85" />
          <ellipse cx="51.4" cy="17.4" rx="1.1" ry=".85" />
          <path d="M14 14.5v-4.4" stroke="#1f1f24" strokeWidth=".7" />
          <ellipse cx="13.2" cy="14.7" rx="1.05" ry=".8" />
        </g>
      )}
    </svg>
  );
}
