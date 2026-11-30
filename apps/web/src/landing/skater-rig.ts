/**
 * An original cartoon skater, drawn and posed by code (no sprite sheet, no traced artwork).
 *
 * Drawing: every limb is two strokes, a wide ink stroke under a narrower colour stroke, which
 * gives a clean cel outline that stays the same weight at any zoom. Body parts are SVG nodes
 * created once; each frame only rewrites their geometry.
 *
 * Posing: legs and arms are two-bone IK chains (law of cosines), so feet stay planted on the
 * deck while the hips crouch, and hands reach for balance targets. Pose comes from a few
 * numbers the caller animates: crouch, lean, push phase, air height, board pitch and flip.
 *
 * Local frame: +x is forward, +y is down, y = 0 is where the wheels touch the surface.
 */

const NS = "http://www.w3.org/2000/svg";
const INK = "#141414";

export const SKATER_COLORS = {
  hoodie: "#FFC233",
  hoodieShade: "#E39A12",
  pants: "#22264A",
  shoe: "#FFF6EA",
  skin: "#B8764C",
  beanie: "#3C5BD8",
  cuff: "#FFF6EA",
  deckTop: "#1D0C13",
  deckUnder: "#FFF6EA",
  wheel: "#FFF6EA",
};

export interface Pose {
  /** 0 = tall, 1 = deep crouch */
  crouch: number;
  /** forward lean of the torso, radians */
  lean: number;
  /** -1 = no push; 0..1 = phase of the back foot's push stroke */
  push: number;
  /** height of the board above the surface, px */
  air: number;
  /** board pitch, radians (negative = nose up) */
  pitch: number;
  /** board roll for kickflips, radians (0 = grip up) */
  flip: number;
  /** extra lift of both feet off the deck while the board flips, px */
  feetUp: number;
  /** arm swing, -1..1 */
  swing: number;
  /** wheel rotation, radians */
  wheel: number;
}

export const restPose = (): Pose => ({ crouch: 0.32, lean: 0.14, push: -1, air: 0, pitch: 0, flip: 0, feetUp: 0, swing: 0, wheel: 0 });

type V = { x: number; y: number };
const v = (x: number, y: number): V => ({ x, y });

/** Two-bone IK: the joint between `a` (root) and `c` (end) with bone lengths l1, l2. `side` picks which way it bends. */
export function ik(a: V, c: V, l1: number, l2: number, side: 1 | -1): V {
  const dx = c.x - a.x;
  const dy = c.y - a.y;
  const d = Math.min(Math.hypot(dx, dy), l1 + l2 - 1e-3);
  const base = Math.atan2(dy, dx);
  const cosA = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d || 1)));
  const ang = base + side * Math.acos(cosA);
  return v(a.x + Math.cos(ang) * l1, a.y + Math.sin(ang) * l1);
}

const poly = (...p: V[]) => p.map((q, i) => `${i ? "L" : "M"}${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(" ");

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, parent: SVGElement): SVGElementTagNameMap[K] {
  const n = document.createElementNS(NS, tag);
  for (const [k, val] of Object.entries(attrs)) n.setAttribute(k, String(val));
  parent.appendChild(n);
  return n;
}

/** A limb drawn as outline + colour. Returns a setter for its points. */
function limb(parent: SVGElement, width: number, color: string) {
  const o = el("path", { fill: "none", stroke: INK, "stroke-width": width + 5, "stroke-linecap": "round", "stroke-linejoin": "round" }, parent);
  const c = el("path", { fill: "none", stroke: color, "stroke-width": width, "stroke-linecap": "round", "stroke-linejoin": "round" }, parent);
  return (...p: V[]) => {
    const d = poly(...p);
    o.setAttribute("d", d);
    c.setAttribute("d", d);
  };
}

export interface SkaterRig {
  root: SVGGElement;
  pose: (p: Pose) => void;
}

export function createSkater(parent: SVGElement, colors = SKATER_COLORS): SkaterRig {
  const root = el("g", { class: "skater-rig" }, parent);
  const shadow = el("ellipse", { cx: 0, cy: 2, rx: 40, ry: 5, fill: "rgba(40,0,15,0.35)" }, root);
  const body = el("g", {}, root);

  // back to front: back arm, back leg, board, torso, front leg, head, front arm
  const backArm = limb(body, 7, colors.hoodieShade);
  const backHand = el("circle", { r: 4.2, fill: colors.skin, stroke: INK, "stroke-width": 2.5 }, body);
  const backLeg = limb(body, 10, colors.pants);
  const backShoe = el("path", { fill: colors.shoe, stroke: INK, "stroke-width": 2.5, "stroke-linejoin": "round" }, body);

  const board = el("g", {}, body);
  const boardFlip = el("g", {}, board);
  const deckO = el("path", { d: "M-45,-22 Q-40,-14 -32,-13 L32,-13 Q40,-14 45,-22", fill: "none", stroke: INK, "stroke-width": 9, "stroke-linecap": "round" }, boardFlip);
  const deckU = el("path", { d: "M-45,-21 Q-40,-13 -32,-12 L32,-12 Q40,-13 45,-21", fill: "none", stroke: colors.deckUnder, "stroke-width": 3, "stroke-linecap": "round" }, boardFlip);
  el("path", { d: "M-44,-23.5 Q-40,-16 -32,-15 L32,-15 Q40,-16 44,-23.5", fill: "none", stroke: colors.deckTop, "stroke-width": 2, "stroke-linecap": "round" }, boardFlip);
  for (const x of [-24, 24]) el("rect", { x: x - 6, y: -11, width: 12, height: 4, rx: 1.5, fill: INK }, boardFlip);
  const wheels = [-24, 24].map((x) => {
    const g = el("g", { transform: `translate(${x} -4.5)` }, boardFlip);
    el("circle", { r: 5, fill: colors.wheel, stroke: INK, "stroke-width": 2.5 }, g);
    return el("line", { x1: -2.6, y1: 0, x2: 2.6, y2: 0, stroke: INK, "stroke-width": 1.6, "stroke-linecap": "round" }, g);
  });
  void deckO;
  void deckU;

  const torsoO = el("path", { fill: "none", stroke: INK, "stroke-width": 28, "stroke-linecap": "round" }, body);
  const torsoC = el("path", { fill: "none", stroke: colors.hoodie, "stroke-width": 23, "stroke-linecap": "round" }, body);
  const torsoShade = el("path", { fill: "none", stroke: colors.hoodieShade, "stroke-width": 6, "stroke-linecap": "round", opacity: 0.9 }, body);
  const pocket = el("path", { fill: "none", stroke: INK, "stroke-width": 1.8, "stroke-linecap": "round" }, body);

  const frontLeg = limb(body, 10, colors.pants);
  const frontShoe = el("path", { fill: colors.shoe, stroke: INK, "stroke-width": 2.5, "stroke-linejoin": "round" }, body);

  const head = el("g", {}, body);
  el("circle", { cx: 10.5, cy: 2.5, r: 3, fill: colors.skin, stroke: INK, "stroke-width": 2.5 }, head); // nose
  el("circle", { cx: 0, cy: 0, r: 12, fill: colors.skin, stroke: INK, "stroke-width": 2.8 }, head);
  el("circle", { cx: 5.5, cy: -1, r: 1.7, fill: INK }, head); // eye
  el("path", { d: "M4,7 Q7,8.5 9,6.5", fill: "none", stroke: INK, "stroke-width": 1.6, "stroke-linecap": "round" }, head); // grin
  el("path", { d: "M-4,-1 q-4,2 -1,6", fill: "none", stroke: INK, "stroke-width": 1.6, "stroke-linecap": "round" }, head); // ear
  el("path", { d: "M-12.5,-2 Q-13,-15 0,-16 Q13,-15 12.5,-3 Z", fill: colors.beanie, stroke: INK, "stroke-width": 2.6, "stroke-linejoin": "round" }, head);
  el("path", { d: "M-13,-3.5 Q0,-7.5 13,-4", fill: "none", stroke: colors.cuff, "stroke-width": 4, "stroke-linecap": "round" }, head);
  el("circle", { cx: -3, cy: -17.5, r: 3.4, fill: colors.cuff, stroke: INK, "stroke-width": 2.2 }, head); // pom

  const frontArm = limb(body, 7, colors.hoodie);
  const frontHand = el("circle", { r: 4.2, fill: colors.skin, stroke: INK, "stroke-width": 2.5 }, body);

  const shoe = (n: SVGPathElement, a: V, ang: number) => {
    // a chunky sneaker: heel under the ankle, toe forward, rotated with the board
    const c = Math.cos(ang), s = Math.sin(ang);
    const p = (x: number, y: number) => `${(a.x + x * c - y * s).toFixed(1)},${(a.y + x * s + y * c).toFixed(1)}`;
    n.setAttribute("d", `M${p(-7, -4)} L${p(4, -5)} Q${p(13, -4)} ${p(14, 2)} L${p(14, 4)} L${p(-8, 4)} Q${p(-9, 0)} ${p(-7, -4)} Z`);
  };

  const pose = (q: Pose) => {
    const up = -q.air;
    // board
    const bc = Math.cos(q.pitch), bs = Math.sin(q.pitch);
    const onDeck = (x: number) => v(x * bc - -15 * bs, up + x * bs + -15 * bc);
    board.setAttribute("transform", `translate(0 ${up.toFixed(1)}) rotate(${((q.pitch * 180) / Math.PI).toFixed(1)})`);
    boardFlip.setAttribute("transform", `translate(0 -9) scale(1 ${Math.cos(q.flip).toFixed(3)}) translate(0 9)`);
    for (const w of wheels) w.setAttribute("transform", `rotate(${((q.wheel * 180) / Math.PI).toFixed(0)})`);
    shadow.setAttribute("rx", String(40 - Math.min(24, q.air * 0.35)));
    shadow.setAttribute("opacity", String(Math.max(0.25, 1 - q.air / 90)));

    // feet: front foot on the deck; back foot on the tail, or pushing along the ground
    const front = onDeck(14);
    front.y -= q.feetUp + 6;
    let back = onDeck(-22);
    back.y -= q.feetUp + 6;
    if (q.push >= 0) {
      const p = q.push;
      if (p < 0.2) back = lerpV(back, v(-2, -6), p / 0.2);
      else if (p < 0.62) back = v(-2 - ((p - 0.2) / 0.42) * 30, -6);
      else {
        const t = (p - 0.62) / 0.38;
        back = lerpV(v(-32, -6), back, t);
        back.y -= Math.sin(Math.PI * t) * 12;
      }
    }

    // hips and spine
    // pushing: the front knee folds so the back foot can reach the ground
    const reach = q.push >= 0 ? Math.sin(Math.PI * Math.min(1, q.push / 0.75)) : 0;
    const hipH = 50 - q.crouch * 20 - reach * 13;
    const hip = v(-3 + q.lean * 10, up - 15 - hipH);
    const spine = 30;
    const sh = v(hip.x + Math.sin(q.lean) * spine, hip.y - Math.cos(q.lean) * spine);

    // legs: knees bend forward
    const fk = ik(hip, front, 27, 27, -1);
    const bk = ik(hip, back, 27, 27, -1);
    frontLeg(hip, fk, front);
    backLeg(hip, bk, back);
    shoe(frontShoe, v(front.x + 2, front.y + 2), q.pitch);
    shoe(backShoe, v(back.x + 2, back.y + 2), q.push >= 0 && q.push > 0.2 && q.push < 0.62 ? 0 : q.pitch);

    // torso as a hoodie pill, with a cel-shaded back edge and a pocket line
    const d = poly(hip, sh);
    torsoO.setAttribute("d", d);
    torsoC.setAttribute("d", d);
    const nx = -Math.cos(q.lean), ny = -Math.sin(q.lean); // toward the back
    torsoShade.setAttribute("d", poly(v(hip.x + nx * 7, hip.y + ny * 7), v(sh.x + nx * 7, sh.y + ny * 7)));
    const mid = lerpV(hip, sh, 0.25);
    pocket.setAttribute("d", poly(v(mid.x - 3, mid.y), v(mid.x + 7, mid.y + 1)));

    // head rides the spine
    const hc = v(sh.x + Math.sin(q.lean) * 19, sh.y - Math.cos(q.lean) * 19);
    head.setAttribute("transform", `translate(${hc.x.toFixed(1)} ${hc.y.toFixed(1)}) rotate(${((q.lean * 0.4 * 180) / Math.PI).toFixed(1)})`);

    // arms reach for balance: front forward and low, back behind; swing trades them
    const s = q.swing;
    const fh = v(sh.x + 20 + s * 6, sh.y + 16 - q.crouch * 6 - s * 4);
    const bh = v(sh.x - 22 - s * 6, sh.y + 12 + s * 5 - q.air * 0.15);
    const fe = ik(sh, fh, 17, 16, 1);
    const be = ik(sh, bh, 17, 16, -1);
    frontArm(sh, fe, fh);
    backArm(sh, be, bh);
    frontHand.setAttribute("cx", fh.x.toFixed(1));
    frontHand.setAttribute("cy", fh.y.toFixed(1));
    backHand.setAttribute("cx", bh.x.toFixed(1));
    backHand.setAttribute("cy", bh.y.toFixed(1));
  };

  pose(restPose());
  return { root, pose };
}

const lerpV = (a: V, b: V, t: number) => v(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);

/**
 * Trick timelines. Each maps elapsed ms to pose offsets; `done` says when it ends.
 * Ollie: crouch, tail snap (board pitches nose-up), float, level out, land and absorb.
 * Kickflip: an ollie with the feet lifted and the board rolling a full turn under them.
 */
export function trick(kind: "ollie" | "kickflip", ms: number) {
  const T = kind === "kickflip" ? 760 : 620;
  const t = ms / T;
  const out = { crouch: 0, air: 0, pitch: 0, flip: 0, feetUp: 0, swing: 0, done: t >= 1, popped: t >= 0.16, landed: t >= 0.78 };
  if (t < 0.16) out.crouch = t / 0.16;
  else if (t < 0.78) {
    const a = (t - 0.16) / 0.62;
    out.air = Math.sin(Math.PI * a) * (kind === "kickflip" ? 64 : 52);
    out.pitch = a < 0.3 ? (-0.42 * a) / 0.3 : -0.42 * (1 - (a - 0.3) / 0.7);
    out.crouch = 0.9 - Math.sin(Math.PI * a) * 0.3;
    out.swing = Math.sin(Math.PI * a);
    if (kind === "kickflip") {
      out.flip = a < 0.15 ? 0 : a > 0.8 ? Math.PI * 2 : ((a - 0.15) / 0.65) * Math.PI * 2;
      out.feetUp = Math.sin(Math.PI * a) * 14;
    }
  } else if (t < 1) out.crouch = 1 - (t - 0.78) / 0.22;
  return out;
}
