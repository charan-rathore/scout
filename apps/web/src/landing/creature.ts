import { Damped, clamp, noise1, type Pt } from "../lib/motion";

/**
 * The scout: a procedural creature, animated the way game developers rig snakes and koi.
 *  1. The head chases a target through a critically damped follow (no overshoot, no jitter).
 *  2. Every joint keeps a fixed distance to the one ahead (follow-the-leader constraint)
 *     and may bend at most MAX_BEND from it, which is what makes the body swim instead of fold.
 *  3. The outline is offset from the spine by a width profile and drawn as a closed
 *     Catmull-Rom spline converted to cubic Béziers, so the silhouette is C1 smooth at any speed.
 *  4. It leaves a thread behind it: the history of its head, faded by age.
 */

const N = 16;
const SPACING = 13;
const MAX_BEND = 0.32; // radians between consecutive segments
const WIDTH = (i: number) => 4 + 21 * Math.sin(Math.PI * Math.pow((i + 1) / (N + 1), 0.55)) * (1 - i / (N * 1.3));

export interface Creature {
  /** Point the scout should swim to (CSS px in canvas space). null = wander. */
  setFocus(p: Pt | null): void;
  /** Where the head is now, in canvas CSS px (for hit-testing a click on the fish). */
  head(): Pt;
  destroy(): void;
}

export interface Palette {
  body: [string, string];
  fin: string;
  spots: string;
  eye: string;
  trail: [number, number, number];
  shadow: string;
}
const DEFAULT: Palette = { body: ["#2f6b52", "#1e4d3a"], fin: "rgba(47,107,82,0.55)", spots: "rgba(227,169,43,0.9)", eye: "#f6f5ee", trail: [227, 169, 43], shadow: "rgba(15,42,31,0.28)" };

export function createCreature(canvas: HTMLCanvasElement, opts: { reduced: boolean; palette?: Palette }): Creature {
  const P = opts.palette ?? DEFAULT;
  const ctx = canvas.getContext("2d")!;
  let w = 0, h = 0, dpr = 1;
  const resize = () => {
    dpr = Math.min(2, devicePixelRatio || 1);
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  };
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);

  const start = { x: w * 0.78, y: h * 0.62 };
  const joints: Pt[] = Array.from({ length: N }, (_, i) => ({ x: start.x + i * SPACING, y: start.y }));
  const head = new Damped([start.x, start.y]);
  const trail: Array<Pt & { t: number }> = [];
  let pointer: (Pt & { t: number }) | null = null;
  let focus: Pt | null = null;
  let time = 0;
  let raf = 0;
  let visible = true;

  const onMove = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    pointer = { x: e.clientX - r.left, y: e.clientY - r.top, t: time };
  };
  window.addEventListener("pointermove", onMove, { passive: true });
  const io = new IntersectionObserver(([e]) => (visible = !!e?.isIntersecting));
  io.observe(canvas);

  function target(): Pt {
    if (focus) return focus;
    if (pointer && time - pointer.t < 2.5) return { x: pointer.x + 40, y: pointer.y + 30 };
    // idle: a slow Lissajous wander, perturbed by noise so it never repeats exactly
    return {
      x: w * (0.62 + 0.26 * Math.sin(time * 0.21) + 0.06 * (noise1(time * 0.3) - 0.5)),
      y: h * (0.6 + 0.2 * Math.sin(time * 0.33 + 1.3) + 0.08 * (noise1(time * 0.27 + 9) - 0.5)),
    };
  }

  function solve(dt: number) {
    const tg = target();
    const [hx, hy] = head.step([tg.x, tg.y], focus ? 0.55 : 0.9, dt);
    joints[0] = { x: hx!, y: hy! };
    for (let i = 1; i < N; i++) {
      const a = joints[i - 1]!;
      const b = joints[i]!;
      let ang = Math.atan2(b.y - a.y, b.x - a.x);
      if (i > 1) {
        const prev = joints[i - 2]!;
        const ref = Math.atan2(a.y - prev.y, a.x - prev.x);
        let diff = ang - ref;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        ang = ref + clamp(diff, -MAX_BEND, MAX_BEND);
      }
      joints[i] = { x: a.x + Math.cos(ang) * SPACING, y: a.y + Math.sin(ang) * SPACING };
    }
    const last = trail[trail.length - 1];
    if (!last || Math.hypot(last.x - hx!, last.y - hy!) > 6) trail.push({ x: hx!, y: hy!, t: time });
    while (trail.length && time - trail[0]!.t > 3.2) trail.shift();
  }

  /** Closed Catmull-Rom → cubic Bézier path through pts. */
  function smoothClosed(pts: Pt[]) {
    const n = pts.length;
    ctx.moveTo(pts[0]!.x, pts[0]!.y);
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n]!, p1 = pts[i]!, p2 = pts[(i + 1) % n]!, p3 = pts[(i + 2) % n]!;
      ctx.bezierCurveTo(p1.x + (p2.x - p0.x) / 6, p1.y + (p2.y - p0.y) / 6, p2.x - (p3.x - p1.x) / 6, p2.y - (p3.y - p1.y) / 6, p2.x, p2.y);
    }
  }

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // the thread it leaves behind
    if (trail.length > 3) {
      ctx.lineCap = "round";
      for (let i = 1; i < trail.length; i++) {
        const a = trail[i - 1]!, b = trail[i]!;
        const age = (time - b.t) / 3.2;
        ctx.strokeStyle = `rgba(${P.trail.join(",")},${0.55 * (1 - age) ** 2})`;
        ctx.lineWidth = 2.2 * (1 - age) + 0.4;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }

    // body outline: offset the spine along its normals by the width profile
    const left: Pt[] = [], right: Pt[] = [];
    for (let i = 0; i < N; i++) {
      const a = joints[Math.max(0, i - 1)]!, b = joints[Math.min(N - 1, i + 1)]!;
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const nx = -Math.sin(ang), ny = Math.cos(ang);
      const wd = WIDTH(i);
      left.push({ x: joints[i]!.x + nx * wd, y: joints[i]!.y + ny * wd });
      right.push({ x: joints[i]!.x - nx * wd, y: joints[i]!.y - ny * wd });
    }
    const h0 = joints[0]!, h1 = joints[1]!;
    const hAng = Math.atan2(h0.y - h1.y, h0.x - h1.x);
    const nose = { x: h0.x + Math.cos(hAng) * 10, y: h0.y + Math.sin(hAng) * 10 };
    const tail = joints[N - 1]!;

    // fins first, so the body sits on top
    const fin = (j: number, side: 1 | -1, len: number, sweep: number) => {
      const p = joints[j]!, q = joints[j + 1]!;
      const ang = Math.atan2(p.y - q.y, p.x - q.x) + side * (Math.PI / 2 + sweep);
      ctx.beginPath();
      ctx.ellipse(p.x + Math.cos(ang) * len * 0.7, p.y + Math.sin(ang) * len * 0.7, len, len * 0.38, ang + side * 0.5, 0, Math.PI * 2);
      ctx.fill();
    };
    ctx.fillStyle = P.fin;
    const wave = Math.sin(time * 6) * 0.25;
    fin(3, 1, 13, 0.5 + wave);
    fin(3, -1, 13, 0.5 - wave);
    fin(9, 1, 8, 0.7 - wave);
    fin(9, -1, 8, 0.7 + wave);
    // tail fin: two lobes that lag behind the last segment
    const tAng = Math.atan2(tail.y - joints[N - 2]!.y, tail.x - joints[N - 2]!.x);
    ctx.beginPath();
    ctx.moveTo(tail.x, tail.y);
    ctx.quadraticCurveTo(tail.x + Math.cos(tAng + 0.6) * 22, tail.y + Math.sin(tAng + 0.6) * 22, tail.x + Math.cos(tAng + 0.25) * 26, tail.y + Math.sin(tAng + 0.25) * 26);
    ctx.lineTo(tail.x + Math.cos(tAng - 0.25) * 26, tail.y + Math.sin(tAng - 0.25) * 26);
    ctx.quadraticCurveTo(tail.x + Math.cos(tAng - 0.6) * 22, tail.y + Math.sin(tAng - 0.6) * 22, tail.x, tail.y);
    ctx.fill();

    const g = ctx.createLinearGradient(nose.x, nose.y, tail.x, tail.y);
    g.addColorStop(0, P.body[0]);
    g.addColorStop(1, P.body[1]);
    ctx.fillStyle = g;
    ctx.shadowColor = P.shadow; // it swims above the page: a soft contact shadow
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 14;
    ctx.beginPath();
    smoothClosed([nose, ...left, ...right.reverse()]);
    ctx.closePath();
    ctx.fill();
    ctx.shadowColor = "transparent";

    // haldi markings along the spine (the "noticed" colour), and eyes
    ctx.fillStyle = P.spots;
    for (const j of [2, 5, 8]) {
      ctx.beginPath();
      ctx.arc(joints[j]!.x, joints[j]!.y, WIDTH(j) * 0.32, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = P.eye;
    for (const s of [1, -1]) {
      const ex = h0.x + Math.cos(hAng + s * 1.1) * 7, ey = h0.y + Math.sin(hAng + s * 1.1) * 7;
      ctx.beginPath();
      ctx.arc(ex, ey, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  let last = performance.now();
  const loop = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (visible && !document.hidden) {
      time += dt;
      solve(dt);
      draw();
    }
    raf = requestAnimationFrame(loop);
  };
  if (opts.reduced) {
    for (let i = 0; i < 240; i++) solve(1 / 60); // settle into a pose, draw once
    draw();
  } else raf = requestAnimationFrame(loop);

  return {
    setFocus: (p) => (focus = p),
    head: () => joints[0]!,
    destroy: () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener("pointermove", onMove);
    },
  };
}
