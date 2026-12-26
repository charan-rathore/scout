/**
 * Motion math for Scout. Pure functions and tiny state, no DOM.
 *
 * Ideas borrowed from game development and from Freya Holmér's work on splines:
 *  - Camera rails are centripetal Catmull-Rom splines: they pass through every keyframe,
 *    are C1-continuous, and never cusp or loop on uneven spacing.
 *  - Followers use a critically damped spring step (Unity's SmoothDamp): frame-rate independent,
 *    no overshoot, interruptible at any moment. Never `a = lerp(a, b, k)` per frame.
 *  - Holds and departures use smootherstep (C2), so the camera starts and stops without a jolt.
 *  - Entrances use a real damped spring, sampled into CSS `linear()` easing.
 */

export type Pt = { x: number; y: number };

export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (t: number) => ((t = clamp(t)), t * t * (3 - 2 * t));
export const smootherstep = (t: number) => ((t = clamp(t)), t * t * t * (t * (6 * t - 15) + 10));

/**
 * Step response of a damped spring released at t=0 from 0 toward 1. Closed form, exact at any t.
 * omega: natural frequency (rad/s). zeta: damping ratio (1 = critical, < 1 overshoots).
 */
export function spring(t: number, omega = 14, zeta = 0.72): number {
  if (t <= 0) return 0;
  if (zeta >= 1) return 1 - (1 + omega * t) * Math.exp(-omega * t);
  const wd = omega * Math.sqrt(1 - zeta * zeta);
  return 1 - Math.exp(-zeta * omega * t) * (Math.cos(wd * t) + ((zeta * omega) / wd) * Math.sin(wd * t));
}

/** Sample the spring into a CSS `linear()` easing: plain CSS transitions that overshoot and settle like physics. */
export function springEasing(omega = 14, zeta = 0.6, duration = 0.7, samples = 40): string {
  const pts: string[] = [];
  for (let i = 0; i <= samples; i++) pts.push(spring((i / samples) * duration, omega, zeta).toFixed(4));
  pts[pts.length - 1] = "1";
  return `linear(${pts.join(", ")})`;
}

/* ------------------------------------------------ Catmull-Rom (camera rails) */

/** Centripetal Catmull-Rom (alpha 0.5) between p1 and p2, via the Barry–Goldman pyramid. */
export function catmullRom(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number, alpha = 0.5): Pt {
  const d = (a: Pt, b: Pt) => Math.max(1e-4, Math.pow(Math.hypot(b.x - a.x, b.y - a.y), alpha));
  const t0 = 0, t1 = d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
  const u = lerp(t1, t2, t);
  const L = (a: Pt, b: Pt, ta: number, tb: number): Pt => {
    const k = (u - ta) / (tb - ta);
    return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) };
  };
  const A1 = L(p0, p1, t0, t1), A2 = L(p1, p2, t1, t2), A3 = L(p2, p3, t2, t3);
  return L(L(A1, A2, t0, t2), L(A2, A3, t1, t3), t1, t2);
}

/** A rail through `pts`, sampled at u ∈ [0, pts.length − 1]. Mirrored phantom ends give sensible start/end tangents. */
export function catmullChain(pts: Pt[], u: number): Pt {
  const n = pts.length - 1;
  const i = clamp(Math.floor(u), 0, n - 1);
  const g = (k: number) => pts[clamp(k, 0, n)]!;
  const p0 = i === 0 ? { x: 2 * g(0).x - g(1).x, y: 2 * g(0).y - g(1).y } : g(i - 1);
  const p3 = i + 1 === n ? { x: 2 * g(n).x - g(n - 1).x, y: 2 * g(n).y - g(n - 1).y } : g(i + 2);
  return catmullRom(p0, g(i), g(i + 1), p3, clamp(u - i));
}

/* ------------------------------------------- critically damped follow */

/** SmoothDamp over N numbers (Game Programming Gems 4 §1.10). The "weight" in a game camera. */
export class Damped {
  v: number[];
  constructor(public x: number[]) {
    this.v = x.map(() => 0);
  }
  step(target: number[], smoothTime: number, dt: number) {
    const omega = 2 / Math.max(1e-4, smoothTime);
    const k = omega * dt;
    const e = 1 / (1 + k + 0.48 * k * k + 0.235 * k * k * k);
    for (let i = 0; i < this.x.length; i++) {
      const change = this.x[i]! - target[i]!;
      const temp = (this.v[i]! + omega * change) * dt;
      this.v[i] = (this.v[i]! - omega * temp) * e;
      this.x[i] = target[i]! + (change + temp) * e;
    }
    return this.x;
  }
  snap(target: number[]) {
    this.x = [...target];
    this.v = this.v.map(() => 0);
  }
}

/* --------------------------------------------------------------- noise */

const hash = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};
/** Smooth 1-D value noise in [0, 1]: idle wander that never repeats exactly. */
export const noise1 = (x: number) => lerp(hash(Math.floor(x)), hash(Math.floor(x) + 1), smoothstep(x - Math.floor(x)));
