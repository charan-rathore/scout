/**
 * Motion math for Scout. Pure functions, no DOM.
 * Entrances use a real damped spring, sampled into CSS `linear()` easing.
 */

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
