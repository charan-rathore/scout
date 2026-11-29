/**
 * Motion math for Scout. Pure functions of time, no DOM.
 *
 * Why pure functions of t (and not per-frame integration)?
 *  - The hero is scrubbable and replayable: any t gives the same frame.
 *  - prefers-reduced-motion is trivial: evaluate at the end time.
 *  - No frame-rate dependence (the classic `a = lerp(a, b, k)` per-frame bug).
 *
 * References: Freya Holmér on splines and arc length; the closed-form damped
 * harmonic oscillator; Emil Kowalski's "Great Animations" (UI motion < 300 ms,
 * ease-out for entrances, springs where things should feel physical).
 */

export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const invLerp = (a: number, b: number, v: number) => (a === b ? 0 : (v - a) / (b - a));
export const remap = (a: number, b: number, c: number, d: number, v: number) => lerp(c, d, clamp(invLerp(a, b, v)));
export const smoothstep = (t: number) => ((t = clamp(t)), t * t * (3 - 2 * t));
export const easeOutCubic = (t: number) => 1 - Math.pow(1 - clamp(t), 3);
/** Inverse of easeOutCubic: given progress y, when (0..1) is it reached? */
export const invEaseOutCubic = (y: number) => 1 - Math.cbrt(1 - clamp(y));
export const easeOutQuint = (t: number) => 1 - Math.pow(1 - clamp(t), 5);
export const easeInOutSine = (t: number) => -(Math.cos(Math.PI * clamp(t)) - 1) / 2;

/**
 * Step response of a damped spring released at t=0 from 0 toward 1.
 * omega: natural frequency (rad/s), zeta: damping ratio (1 = critical, <1 = overshoot).
 * Closed form, so it is exact at any t.
 */
export function spring(t: number, omega = 14, zeta = 0.72): number {
  if (t <= 0) return 0;
  if (zeta >= 1) return 1 - (1 + omega * t) * Math.exp(-omega * t);
  const wd = omega * Math.sqrt(1 - zeta * zeta);
  return 1 - Math.exp(-zeta * omega * t) * (Math.cos(wd * t) + ((zeta * omega) / wd) * Math.sin(wd * t));
}

/** Apple-style parameters → (omega, zeta). duration ≈ perceptual settle time, bounce 0..1. */
export function springParams(duration = 0.5, bounce = 0.15) {
  const zeta = 1 - bounce;
  const omega = (2 * Math.PI) / duration;
  return { omega, zeta };
}

/** Frame-rate independent exponential smoothing (for pointer-following). */
export const expDecay = (a: number, b: number, decay: number, dt: number) => b + (a - b) * Math.exp(-decay * dt);

/* ------------------------------------------------------------- Béziers */

export type Pt = { x: number; y: number };
export type Cubic = [Pt, Pt, Pt, Pt];

export function cubicAt([p0, p1, p2, p3]: Cubic, t: number): Pt {
  const u = 1 - t;
  const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return { x: a * p0.x + b * p1.x + c * p2.x + d * p3.x, y: a * p0.y + b * p1.y + c * p2.y + d * p3.y };
}

export const line = (a: Pt, b: Pt): Cubic => [a, { x: lerp(a.x, b.x, 1 / 3), y: lerp(a.y, b.y, 1 / 3) }, { x: lerp(a.x, b.x, 2 / 3), y: lerp(a.y, b.y, 2 / 3) }, b];

/**
 * A path of cubic segments with an arc-length table. `t` on a Bézier is not
 * distance: equal steps in t move at uneven speed. Drawing the thread at a
 * steady pace, and placing beads at exact distances, needs the table.
 */
export class ArcPath {
  readonly length: number;
  private samples: Array<{ s: number; p: Pt }> = [];

  constructor(public readonly segments: Cubic[], resolution = 64) {
    let s = 0;
    let prev = segments[0]![0];
    this.samples.push({ s: 0, p: prev });
    for (const seg of segments) {
      for (let i = 1; i <= resolution; i++) {
        const p = cubicAt(seg, i / resolution);
        s += Math.hypot(p.x - prev.x, p.y - prev.y);
        this.samples.push({ s, p });
        prev = p;
      }
    }
    this.length = s;
  }

  /** Point at arc length s (binary search + lerp between samples). */
  at(s: number): Pt {
    const xs = this.samples;
    if (s <= 0) return xs[0]!.p;
    if (s >= this.length) return xs[xs.length - 1]!.p;
    let lo = 0, hi = xs.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (xs[mid]!.s < s) lo = mid;
      else hi = mid;
    }
    const a = xs[lo]!, b = xs[hi]!;
    const k = (s - a.s) / (b.s - a.s || 1);
    return { x: lerp(a.p.x, b.p.x, k), y: lerp(a.p.y, b.p.y, k) };
  }

  /** Arc length of the sample nearest to x (paths here are monotone in x or y). */
  distanceNear(target: Pt): number {
    let best = 0, bd = Infinity;
    for (const { s, p } of this.samples) {
      const d = (p.x - target.x) ** 2 + (p.y - target.y) ** 2;
      if (d < bd) (bd = d), (best = s);
    }
    return best;
  }

  toD(): string {
    const [first] = this.segments;
    if (!first) return "";
    const f = (n: number) => n.toFixed(1);
    return `M${f(first[0].x)},${f(first[0].y)}` + this.segments.map((c) => ` C${f(c[1].x)},${f(c[1].y)} ${f(c[2].x)},${f(c[2].y)} ${f(c[3].x)},${f(c[3].y)}`).join("");
  }
}

/* --------------------------------------------------------------- noise */

const hash = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};
/** Smooth 1-D value noise in [0,1]. */
export function noise1(x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  return lerp(hash(i), hash(i + 1), smoothstep(f));
}

/**
 * A speech-like amplitude envelope: syllables at ~4–6 Hz, phrase-level swell,
 * and silence between words. Drives the dictation waveform.
 */
export function speechEnvelope(t: number, seed = 0): number {
  const syllable = 0.5 + 0.5 * Math.sin(t * 2 * Math.PI * (4.6 + noise1(t * 0.7 + seed) * 1.4));
  const phrase = 0.55 + 0.45 * noise1(t * 1.3 + seed * 3);
  const gap = smoothstep(remap(0.18, 0.32, 0, 1, noise1(t * 2.1 + seed * 7)));
  return clamp(syllable * phrase * gap);
}
