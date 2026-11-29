import { useEffect, useRef } from "react";
import { Damped, clamp, lerp } from "../lib/motion";
import { play } from "../lib/sound";

/**
 * A small skater who rides a line to show progress. Original drawing: a board, two wheels and a
 * stick figure built from a few strokes, posed by code every frame.
 *
 * - `progress` (0..1) sets where along the line the skater should be. A critically damped follow
 *   (SmoothDamp) gives the ride weight, and the lean comes from velocity.
 * - Each time `pops` increases, the skater ollies: crouch, tail snap, lift, land. With sound on,
 *   the snap and the landing click.
 * - `marks` (0..1) are drawn as small rails on the line: the steps of a run, or the page's sections.
 * - Reduced motion: no ollies, the skater just sits at the right place.
 */
export function Skater({ progress, pops, marks = [], tone = "ink", label }: { progress: number; pops: number; marks?: number[]; tone?: "ink" | "cream"; label: string }) {
  const svg = useRef<SVGSVGElement>(null);
  const target = useRef(progress);
  const popCount = useRef(pops);
  const ollieAt = useRef(-1);
  target.current = progress;

  useEffect(() => {
    if (pops > popCount.current && ollieAt.current < 0) ollieAt.current = performance.now();
    popCount.current = pops;
  }, [pops]);

  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const rider = el.querySelector<SVGGElement>(".sk-rider")!;
    const board = el.querySelector<SVGGElement>(".sk-board")!;
    const body = el.querySelector<SVGPathElement>(".sk-body")!;
    const head = el.querySelector<SVGCircleElement>(".sk-head")!;
    const trail = el.querySelector<SVGLineElement>(".sk-trail")!;
    const pos = new Damped([target.current]);
    let last = performance.now();
    let popped = false;
    let raf = 0;

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (reduce) pos.snap([target.current]);
      else pos.step([target.current], 0.35, dt);
      const u = clamp(pos.x[0]!);
      const vel = pos.v[0]!;
      const x = lerp(24, 576, u);

      // Ollie timeline (ms): 0–120 crouch, 120 pop, 120–420 air, 420 land, 420–560 absorb.
      let lift = 0;
      let tilt = 0;
      let crouch = 0;
      if (ollieAt.current >= 0 && !reduce) {
        const t = now - ollieAt.current;
        if (t < 120) crouch = t / 120;
        else if (t < 420) {
          if (!popped) {
            popped = true;
            play("pop");
          }
          const a = (t - 120) / 300;
          lift = Math.sin(Math.PI * a) * 18;
          tilt = a < 0.35 ? -16 * (a / 0.35) : -16 * (1 - (a - 0.35) / 0.65);
          crouch = 1 - Math.sin(Math.PI * a) * 0.6;
        } else if (t < 560) {
          if (popped) {
            popped = false;
            play("land");
          }
          crouch = 1 - (t - 420) / 140;
        } else ollieAt.current = -1;
      }
      const lean = clamp(vel * 8, -1, 1) * 10;
      const k = crouch * 6; // knee bend in px

      rider.setAttribute("transform", `translate(${x} ${-lift})`);
      board.setAttribute("transform", `rotate(${tilt})`);
      body.setAttribute(
        "d",
        `M-7 -4 L${-3 - k * 0.3} ${-14 + k} L0 ${-26 + k} L${3 + k * 0.3} ${-14 + k} L7 -4 ` +
          `M0 ${-26 + k} L${lean * 0.25} ${-40 + k * 1.4} ` +
          `M${lean * 0.2 - 9} ${-34 + k} L${lean * 0.25} ${-36 + k * 1.2} L${lean * 0.2 + 10} ${-31 + k}`,
      );
      head.setAttribute("cx", String(lean * 0.35));
      head.setAttribute("cy", String(-46 + k * 1.4));
      trail.setAttribute("x2", String(Math.max(0, x - 18)));
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <svg ref={svg} className={`skater skater-${tone}`} viewBox="0 0 600 72" role="img" aria-label={label} preserveAspectRatio="xMidYMax meet">
      <line className="sk-line" x1="0" y1="66" x2="600" y2="66" />
      <line className="sk-trail" x1="0" y1="66" x2="0" y2="66" />
      {marks.map((m) => (
        <rect key={m} className="sk-mark" x={lerp(24, 576, m) - 6} y="62" width="12" height="4" rx="2" />
      ))}
      <g className="sk-rider" transform="translate(24 0)">
        <g transform="translate(0 58)">
          <g className="sk-board">
            <path className="sk-deck" d="M-16 0 Q-19 -3 -15 -3 L15 -3 Q19 -3 16 0 Z" />
            <circle className="sk-wheel" cx="-10" cy="3.5" r="3" />
            <circle className="sk-wheel" cx="10" cy="3.5" r="3" />
          </g>
          <path className="sk-body" d="" />
          <circle className="sk-head" r="5" />
        </g>
      </g>
    </svg>
  );
}

/** Nav control for the synthesized sounds. Off by default; the click that turns it on unlocks audio. */
export function SoundToggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" className="sound-toggle" aria-pressed={on} onClick={() => onChange(!on)} title={on ? "Turn sound off" : "Turn sound on"}>
      <svg viewBox="0 0 20 20" aria-hidden width="16" height="16">
        <path d="M3 8h3l4-3v10l-4-3H3z" fill="currentColor" />
        {on ? <path d="M13 7.5a3.5 3.5 0 0 1 0 5M15 5.5a6.5 6.5 0 0 1 0 9" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" /> : <path d="M13 8l4 4M17 8l-4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />}
      </svg>
      <span>{on ? "Sound on" : "Sound off"}</span>
    </button>
  );
}
