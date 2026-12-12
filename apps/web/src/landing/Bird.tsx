import { useEffect, useId, useRef, type MutableRefObject } from "react";
import { useGaze } from "../lib/gaze";

/**
 * Scout's mark: a round, fluffy little songbird seen from the front, painted rather than drawn.
 * Soft gradient body and a warm gradient chest, big dark eyes that blink, a tiny beak that opens
 * when it chirps, and a painterly edge (SVG turbulence displacement) so it reads like a brush, not a
 * vector. Original artwork for Scout.
 *
 * `tile` sets it on its icy painted square for app-icon use. Add the `is-chirp` class to the svg to
 * open the beak (Landing does this together with the synthesized chirp).
 */
export function Bird({ size = 28, tile = true, blink = true, look, follow = false, pose = "stand", voice, title, className }: {
  size?: number; tile?: boolean; blink?: boolean;
  /** Live voice level 0..1 read each frame (no re-render): the head lifts and tilts with the owner's voice. */
  voice?: MutableRefObject<number>;
  /** "scan": Scout glances left and right while it works (loading screens). "left"/"right": looks that way and stays. */
  look?: "scan" | "left" | "right";
  /** Follow the pointer in real time: the face, eyes and beak turn towards it; the body keeps its shape. */
  follow?: boolean;
  /** "sit": tucked down over its legs, resting (waiting for the owner). "stand": up on its legs (listening). */
  pose?: "sit" | "stand";
  title?: string;
  className?: string;
}) {
  const id = useId().replace(/:/g, "");
  const ref = useRef<SVGSVGElement>(null);
  useGaze(ref, follow && !look);
  const head = useRef<SVGGElement>(null);
  useEffect(() => {
    if (!voice) { head.current?.removeAttribute("transform"); return; }
    let raf = 0;
    let last = -1;
    const loop = () => {
      // Round to 0.01 so an idle bird writes the attribute once, not every frame.
      const v = Math.round(Math.min(1, Math.max(0, voice.current)) * 100) / 100;
      if (v !== last) {
        last = v;
        head.current?.setAttribute("transform", `translate(0 ${(-v * 1.6).toFixed(2)}) rotate(${(Math.sin(v * 9) * v * 4).toFixed(2)} 32 38)`);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [voice]);
  const f = (n: string) => `${n}-${id}`;
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} ref={ref} className={["bird", look && `bird-look-${look}`, pose === "sit" && "is-sitting", className].filter(Boolean).join(" ")}>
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
        {/* a dry-brush edge: displace the outline by a little noise */}
        <filter id={f("brush")} x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency=".55" numOctaves="2" seed="7" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="1.15" />
        </filter>
        {/* paper-and-snow speckle over the tile */}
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

      <g className="bird-bob">
        {/* shadow on the snow */}
        <ellipse cx="32" cy="55.2" rx="12" ry="2.2" fill="#2f5f73" opacity=".28" />
        {/* legs */}
        <g className="bird-legs" stroke="#2b2b30" strokeWidth="1.1" strokeLinecap="round" fill="none">
          <path d="M28.6 49.5v5.2M35.4 49.5v5.2M27 54.9h3.2M33.8 54.9h3.2" />
        </g>
        <g className="bird-pose">
        <g className="bird-turn">
        <g filter={`url(#${f("brush")})`}>
          {/* body */}
          <ellipse cx="32" cy="34" rx="18.6" ry="18.2" fill={`url(#${f("body")})`} />
          {/* little tuft: at the back of the head, so it drifts the other way when Scout turns */}
          <path className="bird-tuft" d="M30.4 16.6c.4-2.2 1.6-3.4 2.8-3.8-.2 1.2 0 2.2.6 3.2" fill="#5d6270" />
          {/* chest */}
          <g className="bird-chest">
            <ellipse cx="32" cy="35.6" rx="13.4" ry="13.6" fill={`url(#${f("chest")})`} />
            <ellipse cx="32" cy="41" rx="11" ry="7.6" fill={`url(#${f("belly")})`} />
          </g>
          {/* a soft highlight on the crown */}
          <ellipse cx="27" cy="22" rx="6.5" ry="3.2" fill="#fff" opacity=".12" />
        </g>
        {/* the face turns as one piece (bird-face); eyes sit a little deeper (bird-gaze), the beak a little nearer */}
        <g ref={head} className="bird-head">
        <g className="bird-face">
        <g className="bird-gaze">
          <g className={blink ? "bird-eye" : undefined}>
            <ellipse cx="24.6" cy="27.4" rx="2.6" ry="2.8" fill="#16161a" />
            <ellipse cx="39.4" cy="27.4" rx="2.6" ry="2.8" fill="#16161a" />
            <circle cx="25.4" cy="26.4" r=".85" fill="#fff" />
            <circle cx="40.2" cy="26.4" r=".85" fill="#fff" />
          </g>
        </g>
        {/* beak: two halves, the lower one drops when it chirps */}
        <g className="bird-beak">
          <path d="M30.2 28.8 32 26.6l1.8 2.2z" fill="#2b2420" />
          <path className="bird-jaw" d="M30.4 28.9h3.2L32 30.6z" fill="#3b302a" />
        </g>
        {/* cheeks */}
        <ellipse cx="22.4" cy="31.4" rx="2.4" ry="1.5" fill="#ff9e8a" opacity=".45" />
        <ellipse cx="41.6" cy="31.4" rx="2.4" ry="1.5" fill="#ff9e8a" opacity=".45" />
        </g>
        </g>
        </g>
        </g>
      </g>
    </svg>
  );
}
