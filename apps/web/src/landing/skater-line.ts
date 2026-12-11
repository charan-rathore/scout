/**
 * The skater, as a motion-graphics line drawing (the "mask" look: cream outlines on the set,
 * the set's own colour inside the body, a haldi print offset behind).
 *
 * How it stays human:
 *  - Proportions from a ~7-head figure (thigh = shin, upper arm a little longer than forearm,
 *    shoulders over the hips, head counter-tilted to keep the eyes level).
 *  - Motion is keyframed the way an animator blocks a push: contact, push, toe-off, recovery,
 *    reach. Feet are positioned by keyframes; knees and elbows are solved by two-bone IK with a
 *    fixed bend direction (knees forward, elbows back), so joints never flip.
 *  - Weight: the hips drop on the push and rise on the recovery, the torso leans into speed,
 *    the arms counter-swing the pushing leg, the hoodie strings lag on a spring.
 *  - Ollie is blocked in six beats: crouch, pop (tail strikes, nose rises), level (front foot
 *    drags up the grip), tuck at the peak, extend, absorb.
 *
 * Drawing: every body part is a union of tapered capsules and splined outlines. Each part is
 * painted twice, a wide cream stroke and then the stage fill on top, so only the outer half of the
 * stroke survives: a clean silhouette outline with hidden lines removed by painter's order.
 *
 * Frame: +x forward (direction of travel), +y down, y = 0 is the ground under the board.
 */

const NS = "http://www.w3.org/2000/svg";
type V = { x: number; y: number };
const v = (x: number, y: number): V => ({ x, y });
const add = (a: V, b: V) => v(a.x + b.x, a.y + b.y);
const sub = (a: V, b: V) => v(a.x - b.x, a.y - b.y);
const mul = (a: V, k: number) => v(a.x * k, a.y * k);
const len = (a: V) => Math.hypot(a.x, a.y);
const norm = (a: V) => {
  const l = len(a) || 1;
  return v(a.x / l, a.y / l);
};
const rot = (a: V, t: number) => v(a.x * Math.cos(t) - a.y * Math.sin(t), a.x * Math.sin(t) + a.y * Math.cos(t));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ease = (t: number) => ((t = clamp(t)), t * t * (3 - 2 * t));

/** Two-bone IK: the joint between root a and end c. side = +1 bends one way, -1 the other. */
export function ik(a: V, c: V, l1: number, l2: number, side: 1 | -1): V {
  const d = Math.min(len(sub(c, a)), l1 + l2 - 1e-3);
  const base = Math.atan2(c.y - a.y, c.x - a.x);
  const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d || 1), -1, 1);
  const ang = base + side * Math.acos(cosA);
  return v(a.x + Math.cos(ang) * l1, a.y + Math.sin(ang) * l1);
}

/* ------------------------------------------------------------------ path builders */

const f1 = (n: number) => n.toFixed(1);

/** A closed Catmull-Rom spline through the points, as cubic Béziers. */
function smoothClosed(p: V[], k = 1): string {
  const n = p.length;
  let d = `M${f1(p[0]!.x)},${f1(p[0]!.y)}`;
  for (let i = 0; i < n; i++) {
    const p0 = p[(i - 1 + n) % n]!, p1 = p[i]!, p2 = p[(i + 1) % n]!, p3 = p[(i + 2) % n]!;
    const c1 = add(p1, mul(sub(p2, p0), k / 6));
    const c2 = sub(p2, mul(sub(p3, p1), k / 6));
    d += `C${f1(c1.x)},${f1(c1.y)} ${f1(c2.x)},${f1(c2.y)} ${f1(p2.x)},${f1(p2.y)}`;
  }
  return d + "Z";
}
function smoothOpen(p: V[]): string {
  let d = `M${f1(p[0]!.x)},${f1(p[0]!.y)}`;
  for (let i = 0; i < p.length - 1; i++) {
    const p0 = p[Math.max(0, i - 1)]!, p1 = p[i]!, p2 = p[i + 1]!, p3 = p[Math.min(p.length - 1, i + 2)]!;
    const c1 = add(p1, mul(sub(p2, p0), 1 / 6));
    const c2 = sub(p2, mul(sub(p3, p1), 1 / 6));
    d += `C${f1(c1.x)},${f1(c1.y)} ${f1(c2.x)},${f1(c2.y)} ${f1(p2.x)},${f1(p2.y)}`;
  }
  return d;
}
/**
 * Hair locks: a closed path through alternating valley and tip points, each side bowed by a quadratic curve, so the
 * sides are curved but every tip stays sharp (a spline would round the tips off).
 */
function locksPath(p: V[], bow: number): string {
  let d = `M${f1(p[0]!.x)},${f1(p[0]!.y)}`;
  for (let i = 0; i < p.length; i++) {
    const a = p[i]!, b = p[(i + 1) % p.length]!;
    const ab = sub(b, a);
    const n = v(-ab.y, ab.x);
    const c = add(mul(add(a, b), 0.5), mul(n, bow));
    d += `Q${f1(c.x)},${f1(c.y)} ${f1(b.x)},${f1(b.y)}`;
  }
  return d + "Z";
}
const line = (...p: V[]) => p.map((q, i) => `${i ? "L" : "M"}${f1(q.x)},${f1(q.y)}`).join("");

/**
 * A tapered capsule from a (radius ra) to b (radius rb), with optional bulges on either side
 * (a calf behind the shin, a quad in front of the thigh). Always wound the same way, so unions of
 * capsules fill cleanly under the nonzero rule.
 */
function capsule(a: V, b: V, ra: number, rb: number, bulgeL = 0, bulgeR = 0, at = 0.4): V[] {
  const d = norm(sub(b, a)), n = v(-d.y, d.x), L = len(sub(b, a));
  const pts: V[] = [];
  const N = 7;
  const bump = (t: number) => Math.pow(Math.max(0, Math.sin(Math.PI * clamp((t - at + 0.5) / 1))), 1.4);
  for (let i = 0; i <= N; i++) {
    const t = i / N, w = lerp(ra, rb, t) + bulgeL * bump(t);
    pts.push(add(add(a, mul(d, t * L)), mul(n, w)));
  }
  for (let i = 1; i < 6; i++) {
    const th = (i / 6) * Math.PI;
    pts.push(add(b, add(mul(n, Math.cos(th) * rb), mul(d, Math.sin(th) * rb))));
  }
  for (let i = N; i >= 0; i--) {
    const t = i / N, w = lerp(ra, rb, t) + bulgeR * bump(t);
    pts.push(add(add(a, mul(d, t * L)), mul(n, -w)));
  }
  for (let i = 1; i < 6; i++) {
    const th = (i / 6) * Math.PI;
    pts.push(add(a, add(mul(n, -Math.cos(th) * ra), mul(d, -Math.sin(th) * ra))));
  }
  return pts;
}
const capsulePath = (...args: Parameters<typeof capsule>) => smoothClosed(capsule(...args), 0.9);

/** Points given in a local frame (origin o, x axis at angle th; y down), drawn into the world. */
const local = (o: V, th: number, s = 1, sx = 1) => (p: [number, number]) => add(o, rot(v(p[0] * s * sx, p[1] * s), th));

/* ------------------------------------------------------------------ keyframes */

type Key = Record<string, number>;
/** Samples keyed tracks at time t with Catmull-Rom between keys (clamped at the ends, or looping). */
function sample(keys: Array<[number, Key]>, t: number, loop = false): Key {
  const n = keys.length;
  if (loop) t = ((t % 1) + 1) % 1;
  let i = 0;
  while (i < n - 1 && keys[i + 1]![0] <= t) i++;
  if (!loop && i >= n - 1) return { ...keys[n - 1]![1] };
  const get = (j: number) => {
    if (loop) {
      const w = ((j % n) + n) % n, wrap = Math.floor(j / n);
      return { t: keys[w]![0] + wrap, k: keys[w]![1] };
    }
    const c = Math.max(0, Math.min(n - 1, j));
    return { t: keys[c]![0], k: keys[c]![1] };
  };
  const A = get(i - 1), B = get(i), C = get(i + 1), D = get(i + 2);
  const span = C.t - B.t || 1;
  const u = clamp((t - B.t) / span);
  const out: Key = {};
  for (const name of Object.keys(B.k)) {
    const p0 = A.k[name]!, p1 = B.k[name]!, p2 = C.k[name]!, p3 = D.k[name]!;
    // Catmull-Rom (uniform) through p1→p2
    const u2 = u * u, u3 = u2 * u;
    out[name] = 0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u3);
  }
  return out;
}

/** Deck top sits 13.2 above the ground; an ankle stands 8.5 above whatever the shoe is on. */
const DECK = -13.2;
const ANK = 8.5;

// One push: contact → push → toe-off → recovery → reach. bx/by: back ankle (ground frame), ba: foot pitch.
const PUSH: Array<[number, Key]> = [
  [0.0, { hx: -5, hy: -92, lean: 0.3, bx: 4, by: -ANK, ba: 0, arm: -0.6, fs: 1 }],
  [0.16, { hx: -7, hy: -88, lean: 0.34, bx: -12, by: -ANK, ba: 0, arm: -0.1, fs: 1 }],
  [0.34, { hx: -10, hy: -86.5, lean: 0.37, bx: -30, by: -ANK, ba: 0.1, arm: 0.55, fs: 1 }],
  [0.46, { hx: -11, hy: -88, lean: 0.36, bx: -41, by: -ANK - 1.5, ba: 0.55, arm: 0.9, fs: 1 }],
  [0.6, { hx: -9, hy: -92, lean: 0.31, bx: -36, by: -27, ba: 0.4, arm: 0.6, fs: 1 }],
  [0.76, { hx: -6, hy: -95, lean: 0.27, bx: -16, by: -36, ba: 0.05, arm: -0.2, fs: 1 }],
  [0.9, { hx: -4, hy: -94, lean: 0.28, bx: 2, by: -22, ba: -0.1, arm: -0.6, fs: 1 }],
];
const CRUISE: Key = { hx: -7, hy: -97, lean: 0.13, bx: -26, by: DECK - ANK, ba: 0, arm: 0, fs: 0.72 };

// Ollie, in seconds. Board: air (lift), pitch (radians, negative = nose up). Feet in board frame.
const OLLIE: Array<[number, Key]> = [
  [0.0, { hy: -97, hx: -7, lean: 0.13, air: 0, pitch: 0, fx: 14, bx: -26, tuck: 0, armUp: 0 }],
  [0.2, { hy: -78, hx: -9, lean: 0.34, air: 0, pitch: 0, fx: 6, bx: -29, tuck: 0, armUp: -0.6 }],
  [0.28, { hy: -102, hx: -7, lean: 0.16, air: 6, pitch: -0.42, fx: 6, bx: -30, tuck: 0, armUp: 0.6 }],
  [0.4, { hy: -82, hx: -6, lean: 0.18, air: 40, pitch: -0.1, fx: 16, bx: -24, tuck: 1, armUp: 1 }],
  [0.5, { hy: -84, hx: -6, lean: 0.2, air: 44, pitch: 0.02, fx: 15, bx: -24, tuck: 0.9, armUp: 0.9 }],
  [0.62, { hy: -92, hx: -6, lean: 0.2, air: 10, pitch: 0, fx: 14, bx: -25, tuck: 0.2, armUp: 0.5 }],
  [0.68, { hy: -78, hx: -8, lean: 0.32, air: 0, pitch: 0, fx: 14, bx: -26, tuck: 0, armUp: -0.2 }],
  [0.95, { hy: -97, hx: -7, lean: 0.13, air: 0, pitch: 0, fx: 14, bx: -26, tuck: 0, armUp: 0 }],
];
const OLLIE_LEN = 0.95;

/* ------------------------------------------------------------------ the rig */

export type Gesture = "point" | "headphones" | "wave" | "present";

export interface LineSkater {
  /** Advance by dt seconds at a signed speed (world px/s). */
  update: (dt: number, speed: number) => void;
  ollie: (kind?: "ollie" | "kickflip") => void;
  /** A held gesture, eased in and out: point up-forward, take the headphones off, wave, or none. */
  gesture: (g: Gesture | Gesture[] | null) => void;
  /** For tests and the lab page: jump to a push phase with full push weight. */
  debugPush: (phase: number) => void;
  /** The top of the head (hair crown) in the rig's own frame, as last drawn. A caption anchors above this, never on it. */
  head: () => { x: number; y: number };
  readonly root: SVGGElement;
}

const THIGH = 43, SHIN = 42, TORSO = 50, UPPER = 28, FORE = 25;

export function createLineSkater(parent: SVGGElement, opts: { line?: string; fill?: string; print?: string; shade?: string } = {}): LineSkater {
  // anime hair and eyes read as one dark ink; everything else keeps the outline-on-stage look
  const INK = "#1F1411";
  const LINE = opts.line ?? "#FFF6EA", FILL = opts.fill ?? "#C9175A", PRINT = opts.print ?? "#FFC233", SHADE = opts.shade ?? "rgba(80,0,30,0.45)";
  const mk = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, p: Element) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, val] of Object.entries(attrs)) n.setAttribute(k, String(val));
    p.appendChild(n);
    return n;
  };
  const root = mk("g", { class: "sk-line" }, parent);
  const shadow = mk("ellipse", { fill: SHADE, cx: 0, cy: 1, rx: 36, ry: 3.6 }, root);
  const speed = mk("path", { fill: "none", stroke: LINE, "stroke-width": 1.6, "stroke-linecap": "round", opacity: 0 }, root);
  const print = mk("g", { transform: "translate(3 2.5)", fill: PRINT, opacity: 0.95 }, root);
  const body = mk("g", {}, root);

  type Part = { set: (d: string, detail?: string) => void };
  const part = (fill = FILL, lw = 2.5): Part => {
    const pr = mk("path", {}, print);
    const o = mk("path", { fill: "none", stroke: LINE, "stroke-width": lw * 2, "stroke-linejoin": "round" }, body);
    const f = mk("path", { fill }, body);
    const dt = mk("path", { fill: "none", stroke: LINE, "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round" }, body);
    return {
      set(d, detail = "") {
        pr.setAttribute("d", d);
        o.setAttribute("d", d);
        f.setAttribute("d", d);
        dt.setAttribute("d", detail);
      },
    };
  };
  // painter's order, back to front
  const P = {
    farArm: part(),
    farHand: part(),
    board: part(),
    farLeg: part(),
    farShoe: part(),
    torso: part(),
    neck: part(),
    nearLeg: part(),
    hem: part(),
    nearShoe: part(),
    head: part(),
    eye: part(INK, 0.6),
    eyeHi: part(LINE, 0.1),
    hair: part(INK),
    band: part(PRINT),
    cushion: part(INK),
    cup: part(PRINT),
    nearArm: part(),
    nearHand: part(),
  };
  const strings = mk("path", { fill: "none", stroke: LINE, "stroke-width": 1.5, "stroke-linecap": "round" }, body);
  const aglets = mk("path", { fill: "none", stroke: PRINT, "stroke-width": 3, "stroke-linecap": "round" }, body);

  // state
  // hair: lock tips lag behind the head on a spring, so the hair trails when he pushes and settles when he stops
  let hairOff: V = v(0, 0), hairVel: V = v(0, 0);
  let t = 0, phase = 0, push = 0, wheel = 0, ollieAt = -1, flipKind: "ollie" | "kickflip" = "ollie";
  // gesture weights ease toward their targets, so every change of pose is a motion, not a cut
  const gw = { point: 0, headphones: 0, wave: 0, present: 0 };
  let gWant = new Set<Gesture>();
  const str = [v(0, 0), v(0, 0)], strV = [v(0, 0), v(0, 0)]; // hoodie strings on springs
  let lastNeck = v(0, 0);
  let crown = v(0, -190);

  function draw(k: Key, board: { air: number; pitch: number; tuck: number }, front: V, back: V, backOnBoard: boolean, ba: number, fs: number, arm: number, armUp: number, dt: number) {
    // ---- board frame: origin at deck centre top; pitch about the tail when popping
    const pivot = v(-38, 0);
    const flipA = flipKind === "kickflip" && ollieAt > 0.26 && ollieAt < 0.56 ? ((ollieAt - 0.26) / 0.3) * Math.PI * 2 : 0;
    const bt = (p0: V) => {
      const p = flipA ? v(p0.x, (p0.y - 1.2) * Math.cos(flipA) + 1.2) : p0; // the deck rolls about its long axis
      const q = board.pitch < -0.02 ? add(rot(sub(p, pivot), board.pitch), pivot) : rot(p, board.pitch);
      return add(q, v(0, DECK - board.air));
    };
    const deck = [v(-41, -5.5), v(-35, -1.2), v(-27, 0), v(27, 0), v(35, -1.2), v(41, -5.5), v(42, -4), v(36, 1.6), v(27, 2.4), v(-27, 2.4), v(-36, 1.6), v(-42, -4)].map(bt);
    const truck = (x: number) => [v(x - 5, 2.4), v(x + 5, 2.4), v(x + 3.6, 6.6), v(x - 3.6, 6.6)].map(bt);
    const wheelC = [bt(v(-22, 9)), bt(v(22, 9))];
    const circle = (c: V, r: number) => smoothClosed(Array.from({ length: 8 }, (_, i) => add(c, v(Math.cos((i / 8) * 2 * Math.PI) * r, Math.sin((i / 8) * 2 * Math.PI) * r))), 1);
    const boardD = smoothClosed(deck, 0.55) + smoothClosed(truck(-22), 0.3) + smoothClosed(truck(22), 0.3) + circle(wheelC[0]!, 4.3) + circle(wheelC[1]!, 4.3);
    const spokes = wheelC.map((c) => line(add(c, rot(v(-3, 0), wheel)), add(c, rot(v(3, 0), wheel)))).join("");
    const grip = line(bt(v(-25, -0.2)), bt(v(25, -0.2)));
    P.board.set(boardD, spokes + grip);

    // ---- feet: front always on the board; back on the board or the ground
    const fAnk = bt(add(front, v(0, -ANK)));
    const bAnk = backOnBoard ? bt(add(back, v(0, -ANK))) : back;
    const footTh = board.pitch;

    // ---- hips, torso
    const hip = v(k.hx!, k.hy! - board.air);
    const lean = k.lean!;
    const up = v(Math.sin(lean), -Math.cos(lean)); // torso axis
    const fwd = v(Math.cos(lean), Math.sin(lean));
    const neckBase = add(hip, mul(up, TORSO));
    const T = (p: [number, number]) => add(add(hip, mul(fwd, p[0])), mul(up, p[1]));
    const torsoPts = (
      [
        [-11, -4], [-12.5, 6], [-12.5, 20], [-13.5, 33], [-12.5, 44], [-14.5, 50], [-9, 58], [-3, 54], [4, 51], [10, 46], [13.5, 36], [13, 22], [12.5, 8], [10.5, -4], [0, -6],
      ] as Array<[number, number]>
    ).map(T);
    const pocket = smoothOpen(([[12.6, 15], [6, 15.5], [1.5, 7], [1.5, 2]] as Array<[number, number]>).map(T));
    const seam = smoothOpen(([[-12, 44], [-4, 49], [6, 49.5]] as Array<[number, number]>).map(T));
    P.torso.set(smoothClosed(torsoPts, 0.95), pocket + seam);
    const hemPts = ([[-12.5, 6.5], [-11.4, -3.2], [-5, -5.6], [5, -5.6], [10.6, -3.4], [12.6, 6.8], [0, 6.6]] as Array<[number, number]>).map(T);
    P.hem.set(smoothClosed(hemPts, 0.35), "");

    // hoodie strings: two short pendulums hanging from the collar, lagging the body
    const anchors = [T([9, 46]), T([5.5, 47.5])];
    const neckVel = mul(sub(neckBase, lastNeck), 1 / Math.max(dt, 1e-3));
    lastNeck = neckBase;
    for (let i = 0; i < 2; i++) {
      const rest = add(anchors[i]!, v(-0.6, 11));
      const acc = add(mul(sub(rest, str[i]!), 220), mul(strV[i]!, -14));
      strV[i] = add(strV[i]!, mul(add(acc, mul(neckVel, -0.6)), dt));
      str[i] = add(str[i]!, mul(strV[i]!, dt));
      const off = sub(str[i]!, anchors[i]!);
      if (len(off) > 13) str[i] = add(anchors[i]!, mul(norm(off), 13));
      if (!Number.isFinite(str[i]!.x)) (str[i] = rest), (strV[i] = v(0, 0));
    }
    strings.setAttribute("d", line(anchors[0]!, str[0]!) + line(anchors[1]!, str[1]!));
    aglets.setAttribute("d", str.map((p) => line(p, add(p, v(0, 2.2)))).join(""));

    // ---- legs: knees forward (IK side -1); a thigh's quad bulges forward, a calf bulges back
    const hipFar = add(hip, mul(fwd, 2.5));
    const hipNear = add(hip, mul(fwd, -1.5));
    const tuckBias = board.tuck * 6;
    const leg = (h: V, a: V) => {
      const knee = add(ik(h, a, THIGH, SHIN, -1), v(tuckBias, -tuckBias * 0.4));
      return capsulePath(h, knee, 10.5, 7.2, 1.6, 0.8, 0.35) + capsulePath(knee, a, 7.2, 6.6, 0.4, 2.0, 0.35);
    };
    const knee = (h: V, a: V) => ik(h, a, THIGH, SHIN, -1);
    const crease = (h: V, a: V) => {
      const kn = knee(h, a);
      const d = norm(sub(a, kn));
      const n = v(-d.y, d.x);
      return line(add(kn, mul(n, -4)), add(add(kn, mul(n, -1)), mul(d, 3)));
    };
    // the pushing (near) leg is drawn in front; the planted front leg behind
    P.farLeg.set(leg(hipFar, fAnk), crease(hipFar, fAnk));
    P.nearLeg.set(leg(hipNear, bAnk), crease(hipNear, bAnk) + line(add(bAnk, v(-6.4, -5)), add(bAnk, v(6.4, -5))));

    // ---- shoes (a low sneaker, in a frame at the ankle)
    const shoe = (a: V, th: number, sx: number) => {
      const L = local(a, th, 1, sx);
      const outline = ([[-8, -4], [-9.6, 2], [-8.5, 8], [15, 8.2], [20.5, 6.6], [21, 2.4], [17, -0.6], [9, -2.6], [3, -7.5], [-4.5, -7.4]] as Array<[number, number]>).map(L);
      const sole = line(L([-9, 5.2]), L([20.6, 4.8]));
      const laces = line(L([6, -3.5]), L([8.6, -1.4])) + line(L([9.6, -2.6]), L([12.2, -0.6]));
      return { d: smoothClosed(outline, 0.75), detail: sole + laces };
    };
    const fs1 = shoe(fAnk, footTh, 1);
    P.farShoe.set(fs1.d, fs1.detail);
    const bs = shoe(bAnk, backOnBoard ? footTh : ba, fs);
    P.nearShoe.set(bs.d, bs.detail);

    // ---- neck and head (counter-tilted so the eyes stay level)
    const headTilt = -lean * 0.7 + Math.sin(t * 2.1) * 0.02;
    const hUp = v(Math.sin(lean + headTilt), -Math.cos(lean + headTilt));
    const hF = v(Math.cos(lean + headTilt), Math.sin(lean + headTilt));
    const neckTop = add(neckBase, add(mul(up, 6), mul(fwd, 1.5)));
    P.neck.set(capsulePath(add(neckBase, mul(up, -3)), neckTop, 5, 4.6));
    // the head is drawn a little larger than a 7-head figure's: an anime head, so the face and hair read
    const HS = 1.15;
    const H = (p: [number, number]) => add(add(neckTop, mul(hF, p[0] * HS)), mul(hUp, p[1] * HS));
    const head = ([
      [-8.5, 7], [-10.5, 16], [-7, 25], [1, 28.5], [8.5, 25.5], [11.2, 19], [11.4, 15.8], [14.4, 11.8], [11.6, 10.2], [12, 8], [11, 6.6], [11.4, 4.8], [9.4, 1.8], [4, 0.6], [-1, 2.2], [-4.5, 3],
    ] as Array<[number, number]>).map(H);
    // ---- face, anime style: a big dark eye with a catch-light and a heavy upper lash; it blinks every few seconds
    const blink = (t % 4.3) < 0.11 ? 0.15 : 1;
    const eyeC: [number, number] = [8, 15.4];
    const E = (p: [number, number]) => H([eyeC[0] + (p[0] - eyeC[0]), eyeC[1] + (p[1] - eyeC[1]) * blink]);
    const eye = ([[5.8, 15.2], [6.9, 17.3], [9.3, 17.2], [10.3, 15.6], [9.2, 13.6], [7, 13.8]] as Array<[number, number]>).map(E);
    const lash = smoothOpen(([[5.1, 15.6], [6.8, 17.9], [9.6, 17.7], [10.9, 16.2]] as Array<[number, number]>).map(E));
    const brow = smoothOpen(([[5.8, 19.6], [8, 20.4], [10.3, 19.9]] as Array<[number, number]>).map(H));
    const mouth = smoothOpen(([[9.2, 6.9], [10.1, 6.4], [10.9, 6.8]] as Array<[number, number]>).map(H));
    const nose = line(H([12.6, 12.6]), H([13.2, 11.6]));
    P.head.set(smoothClosed(head, 0.9), brow + mouth + nose);
    P.eye.set(smoothClosed(eye, 0.9), lash);
    const hi = H([8.7, 16.1]);
    P.eyeHi.set(blink < 1 ? "" : smoothClosed([v(hi.x + 0.9, hi.y), v(hi.x, hi.y + 0.9), v(hi.x - 0.9, hi.y), v(hi.x, hi.y - 0.9)], 1));
    // ---- hair: anime locks around the crown, a fringe over the forehead. Tips are pushed by the spring offset
    // (weighted: back locks trail the most, the fringe the least) plus a little sway of their own.
    const target = mul(neckVel, -0.012);
    const tl = len(target);
    const want = tl > 7 ? mul(norm(target), 7) : target;
    hairVel = add(hairVel, mul(add(mul(sub(want, hairOff), 90), mul(hairVel, -9)), dt));
    hairOff = add(hairOff, mul(hairVel, dt));
    if (!Number.isFinite(hairOff.x)) (hairOff = v(0, 0)), (hairVel = v(0, 0));
    const lock = (p: [number, number], w: number, ph: number): V => {
      const sway = Math.sin(t * 3.1 + ph) * 0.6 * w;
      return add(H(p), add(mul(hairOff, w), mul(hF, -sway)));
    };
    // swept back: long locks trailing behind, two rising off the crown and leaning back, a fringe falling forward
    const hair: V[] = [
      H([-10.6, 9.4]),
      lock([-16.8, 9.6], 1, 0), H([-12.2, 15.2]),
      lock([-21, 17.4], 1, 1.3), H([-12.6, 21.4]),
      lock([-19.4, 27.6], 0.95, 2.1), H([-8.6, 28.6]),
      lock([-9.6, 37], 0.75, 2.9), H([-1.4, 31.8]),
      lock([1.8, 38.4], 0.6, 3.7), H([6.4, 31.2]),
      lock([15.4, 29.4], 0.4, 4.4), H([11.8, 26]),
      lock([14.6, 21.4], 0.25, 5.2), H([10.4, 24.4]),
      lock([10.2, 20.2], 0.2, 5.9), H([7, 24]),
      H([2.4, 23.6]), H([-3, 21.4]), H([-5.4, 15.4]), H([-7.6, 11]),
    ];
    // the sheen: two short arcs across the crown, the anime "angel ring"
    const sheen = smoothOpen(([[-8.4, 27.2], [-5.4, 28.8], [-2.2, 29.8]] as Array<[number, number]>).map(H)) + smoothOpen(([[0.6, 30.2], [3.2, 30.1], [5.6, 29.2]] as Array<[number, number]>).map(H));
    P.hair.set(locksPath(hair, -0.16), sheen);
    // ---- headphones: a padded band over the hair, a big cup on the ear with its dark cushion showing at the front edge.
    // On the "headphones off" gesture they slide down to the neck.
    const hp = ease(gw.headphones);
    const cupAt = (p: [number, number]): V => {
      const onEar = H(p);
      const onNeck = add(neckBase, add(mul(fwd, p[0] * 0.9 + 2), mul(up, (p[1] - 12) * 0.9 + 3)));
      return v(lerp(onEar.x, onNeck.x, hp), lerp(onEar.y, onNeck.y, hp));
    };
    if (hp < 0.5) {
      const band = ([[-3.2, 20.4], [-6.2, 30.4], [-1.6, 38.6], [4.6, 39.2], [8, 35.6], [6.2, 34.2], [3.8, 36.4], [-0.4, 36], [-3.6, 29.8], [-0.2, 20.4]] as Array<[number, number]>).map(cupAt);
      P.band.set(smoothClosed(band, 0.7), smoothOpen(([[-2.6, 24], [-4, 30], [-0.8, 35.6], [3.6, 36.8]] as Array<[number, number]>).map(cupAt)));
    } else {
      P.band.set(smoothClosed([cupAt([-1.5, 13]), add(neckBase, add(mul(fwd, 10), mul(up, 2))), add(neckBase, add(mul(fwd, 12), mul(up, -2.5))), add(neckBase, add(mul(fwd, 9), mul(up, -1)))], 0.8));
    }
    // the highest point of the head, hair or band: captions must clear all of them
    crown = H([2, 39]);
    const cushion = ([[-5, 8.2], [-5.4, 16.2], [-1.4, 20.2], [3.6, 18.2], [4.6, 11], [0.8, 6.6]] as Array<[number, number]>).map(cupAt);
    P.cushion.set(smoothClosed(cushion, 0.9));
    const cup = ([[-7.4, 9.4], [-7.6, 16.4], [-4.6, 19.8], [0.2, 19.6], [2.4, 16.2], [2.2, 9.8], [-0.8, 6.6], [-4.8, 6.8]] as Array<[number, number]>).map(cupAt);
    P.cup.set(smoothClosed(cup, 0.9), smoothOpen(([[-5.8, 11], [-6, 15.4], [-3.6, 18]] as Array<[number, number]>).map(cupAt)) + line(cupAt([-2.4, 19.8]), cupAt([-2.6, 21.6])));

    // ---- arms: shoulder sits just behind the neck; elbows bend back (IK side +1)
    const shoulder = add(neckBase, add(mul(up, -5.5), mul(fwd, -2)));
    const swing = (s: number, up01: number) => {
      // hand target relative to the shoulder: counter-swing along an arc, raised for balance in the air
      const a = lerp(0.12, -0.85, up01) + s * 0.75;
      return add(shoulder, rot(v(0, UPPER + FORE - 6 - up01 * 4), -a + lean * 0.4));
    };
    let hn = swing(arm + Math.sin(t * 1.7) * 0.04, Math.max(0, armUp));
    let hf = swing(-arm * 0.85 - 0.15 + Math.sin(t * 1.5 + 1) * 0.04, Math.max(0, armUp) * 0.8);
    const mix2 = (a: V, b: V, w: number) => v(lerp(a.x, b.x, w), lerp(a.y, b.y, w));
    // point: the near arm straight out, up and forward, with the index finger extended
    const pw = ease(gw.point);
    const pointAt = add(shoulder, rot(v(UPPER + FORE - 3, 0), -0.62 + Math.sin(t * 2.2) * 0.03));
    hn = mix2(hn, pointAt, pw);
    // headphones: the near hand goes to the ear on the way on and off (a bell curve over the transition)
    const reach = Math.sin(Math.PI * clamp(gw.headphones)) ** 2;
    hn = mix2(hn, H([-2, 12]), reach * (1 - pw));
    // present: the near forearm comes forward just below the shoulder, palm open and up, "here it is"
    const prw = ease(gw.present);
    const presentAt = add(shoulder, rot(v(UPPER + FORE - 12, 0), 0.32 + Math.sin(t * 1.6) * 0.03));
    hn = mix2(hn, presentAt, prw * (1 - pw));
    // wave: the far hand up beside the head (not on top of it), open, waving from the elbow
    const ww = ease(gw.wave);
    const waveAt = add(shoulder, rot(v(0, -(UPPER + FORE - 3)), 0.72 + Math.sin(t * 9) * 0.14));
    hf = mix2(hf, waveAt, ww);
    const arms = (sh: V, hand: V) => {
      const el = ik(sh, hand, UPPER, FORE, 1);
      const wrist = hand;
      return {
        d: capsulePath(sh, el, 7.4, 5.9, 0.6, 1.2, 0.3) + capsulePath(el, wrist, 5.8, 5, 0.3, 0.6, 0.4),
        cuff: (() => {
          const d = norm(sub(wrist, el)), n = v(-d.y, d.x), c = sub(wrist, mul(d, 4));
          return line(add(c, mul(n, 5.4)), add(c, mul(n, -5.4)));
        })(),
        el,
        wrist,
      };
    };
    const hand = (wrist: V, el: V, open = 0) => {
      const th = Math.atan2(wrist.y - el.y, wrist.x - el.x) + 0.25 * (1 - open);
      const L = local(wrist, th, 1);
      if (open > 0.5) {
        // an open palm: fingers together and long, thumb out to the side
        const pts = ([[-1, -4.4], [6, -5], [14, -4.4], [16.4, -2.4], [16.4, 0.6], [14, 2.4], [8, 3.2], [6.4, 7.6], [3.6, 8.6], [2, 5.4], [-1, 4]] as Array<[number, number]>).map(L);
        return { d: smoothClosed(pts, 0.85), detail: smoothOpen([L([7, 0.2]), L([13, -0.6])]) };
      }
      const pts = ([[-1, -4.6], [4, -5.6], [6.6, -7.4], [9, -6], [8, -3.6], [11, -2.2], [12, 1.6], [10, 4.8], [4, 5.2], [-1, 4]] as Array<[number, number]>).map(L);
      return { d: smoothClosed(pts, 0.85), detail: smoothOpen([L([10.6, 1]), L([7, 2]), L([4, 1.4])]) };
    };
    const fa = arms(add(shoulder, mul(fwd, 3)), hf);
    P.farArm.set(fa.d, fa.cuff);
    const fh = hand(fa.wrist, fa.el, ww);
    P.farHand.set(fh.d, fh.detail);
    const na = arms(shoulder, hn);
    P.nearArm.set(na.d, na.cuff + smoothOpen([add(na.el, v(-3, -2)), add(na.el, v(1, 0)), add(na.el, v(4, -2))]));
    const nh = hand(na.wrist, na.el, prw * (1 - pw));
    let finger = "";
    if (pw > 0.3) {
      // the index finger: a short rounded capsule out of the fist, not a hairline
      const d = norm(sub(na.wrist, na.el));
      finger = capsulePath(add(na.wrist, mul(d, 8)), add(na.wrist, mul(d, 10 + 8 * pw)), 2.6, 2.2, 0.2, 0.2, 0.2);
    }
    P.nearHand.set(nh.d + finger, nh.detail);
    const top = Math.min(crown.y, fa.wrist.y - 18, na.wrist.y - 18);
    crown = v(crown.x, top);

    // ---- ground shadow and speed lines
    const s = 1 - clamp(board.air / 70) * 0.55;
    shadow.setAttribute("rx", f1(36 * s));
    shadow.setAttribute("opacity", f1(0.4 + 0.6 * s));
  }

  return {
    root,
    head: () => ({ x: crown.x, y: crown.y }),
    ollie(kind = "ollie") {
      if (ollieAt < 0) (ollieAt = 0), (flipKind = kind);
    },
    gesture(g) {
      gWant = new Set(g === null ? [] : Array.isArray(g) ? g : [g]);
    },
    debugPush(p) {
      phase = p;
      push = 1;
    },
    update(dt, spd) {
      dt = Math.min(dt, 0.05);
      t += dt;
      for (const g of ["point", "headphones", "wave", "present"] as const) gw[g] += ((gWant.has(g) ? 1 : 0) - gw[g]) * Math.min(1, dt * (g === "headphones" ? 2.6 : 4));
      const sp = Math.abs(spd);
      wheel += (sp * dt) / 4.3;
      // push weight eases toward 1 while there's speed to keep up; a push always finishes its stroke
      const wantPush = sp > 140 && ollieAt < 0 ? 1 : 0;
      if (wantPush || push > 0.01) phase = (phase + dt * lerp(0.95, 1.35, clamp(sp / 900))) % 1;
      const settle = wantPush ? 1 : phase > 0.82 || phase < 0.05 ? 0 : push; // only leave mid-air recovery at the reach
      push += (settle - push) * Math.min(1, dt * 6);

      let k: Key, air = 0, pitch = 0, tuck = 0, armUp = 0;
      let front = v(14, 0), back: V, backOnBoard: boolean, ba = 0, fs = 1, arm = 0;
      if (ollieAt >= 0) {
        ollieAt += dt;
        const o = sample(OLLIE, ollieAt);
        k = { hx: o.hx!, hy: o.hy!, lean: o.lean! };
        air = Math.max(0, o.air!);
        pitch = o.pitch!;
        tuck = clamp(o.tuck!);
        armUp = o.armUp!;
        front = v(o.fx!, 0);
        back = v(o.bx!, 0);
        backOnBoard = true;
        fs = 0.72;
        if (ollieAt > OLLIE_LEN) ollieAt = -1;
      } else {
        const p = sample(PUSH, phase, true);
        const w = ease(push);
        const mix = (a: number, b: number) => lerp(a, b, w);
        k = { hx: mix(CRUISE.hx!, p.hx!), hy: mix(CRUISE.hy!, p.hy!) + Math.sin(t * 1.9) * 0.8 * (1 - w), lean: mix(CRUISE.lean!, p.lean!) + clamp(sp / 2400, 0, 0.08) };
        // back foot: on the tail when cruising, on the ground while pushing
        const onTail = v(CRUISE.bx!, DECK - ANK);
        const pushAt = v(p.bx!, p.by!);
        back = v(mix(onTail.x, pushAt.x), mix(onTail.y, pushAt.y));
        backOnBoard = false;
        ba = mix(0, p.ba!);
        fs = mix(CRUISE.fs!, 1);
        arm = mix(Math.sin(t * 0.9) * 0.06, p.arm!);
        front = v(14, 0);
      }
      draw(k, { air, pitch, tuck }, front, back, backOnBoard, ba, fs, arm, armUp, dt);
      // speed lines trail behind the board when moving fast
      const sl = clamp((sp - 260) / 500);
      speed.setAttribute("opacity", f1(sl * 0.8));
      if (sl > 0) {
        const y0 = DECK - air;
        speed.setAttribute("d", line(v(-52, y0 - 4), v(-52 - 46 * sl, y0 - 4)) + line(v(-48, y0 + 4), v(-48 - 70 * sl, y0 + 4)) + line(v(-60, y0 - 30), v(-60 - 34 * sl, y0 - 30)));
      }
    },
  };
}
