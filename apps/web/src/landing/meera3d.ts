import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Pose } from "./skater-rig";

/**
 * Meera, the Jaipur block-print seller from the story, on a skateboard. Original character,
 * modelled from primitives and rendered the way cel-shaded motion pieces are: a three-band toon
 * ramp, flat colours and an inverted-hull ink outline. Nothing is loaded from the network.
 *
 * Wardrobe: an indigo dabu kurta (the cloth she prints), off-white joggers, white sneakers with
 * haldi soles, and a haldi dupatta that streams behind her. Small gold jhumkas. A long ponytail.
 *
 * Motion: legs and arms are two-bone IK (feet stay on the deck); the dupatta and the ponytail are
 * Verlet chains with gravity and wind from her own speed, so cloth and hair follow through after
 * every push and ollie. Units are centimetres; she is about 162 cm tall.
 */

const INK = 0x1a0d12;
const C = {
  kurta: 0x3c4fb8,
  kurtaShade: 0x2e3d96,
  butti: 0xf4ead8,
  joggers: 0xf1e7d6,
  shoe: 0xffffff,
  sole: 0xffc233,
  skin: 0xb5744a,
  hair: 0x1d1410,
  dupatta: 0xffc233,
  gold: 0xe7b23a,
  deck: 0x1d0c13,
  deckEdge: 0xffc233,
  truck: 0xc4c6cf,
  wheel: 0xfff6ea,
};

export interface MeeraPose extends Pose {
  /** seconds since the last frame, for the cloth and hair */
  dt?: number;
  /** her speed along the board, cm/s (positive = forward) */
  speed?: number;
}

export interface Meera {
  pose: (p: MeeraPose) => void;
  render: () => void;
  resize: (cssPx: number, dpr: number) => void;
  dispose: () => void;
}

type V3 = THREE.Vector3;
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = v3(0, 1, 0);

function ik3(a: V3, c: V3, l1: number, l2: number, pole: V3): V3 {
  const ac = c.clone().sub(a);
  const d = Math.min(ac.length(), l1 + l2 - 1e-3);
  const dir = ac.normalize();
  const cosA = THREE.MathUtils.clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d || 1), -1, 1);
  const along = l1 * cosA;
  const up = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const toPole = pole.clone().sub(a);
  const bend = toPole.sub(dir.clone().multiplyScalar(toPole.dot(dir))).normalize();
  return a.clone().add(dir.multiplyScalar(along)).add(bend.multiplyScalar(up));
}

/** A rope of points integrated with Verlet: the root is pinned, the rest keep their spacing. */
class Chain {
  p: V3[];
  q: V3[];
  constructor(n: number, readonly seg: number, at: V3) {
    this.p = Array.from({ length: n }, (_, i) => at.clone().add(v3(-i * seg, -i * 0.5, 0)));
    this.q = this.p.map((x) => x.clone());
  }
  step(root: V3, dt: number, force: V3, damping = 0.9) {
    this.p[0]!.copy(root);
    this.q[0]!.copy(root);
    const d2 = dt * dt;
    for (let i = 1; i < this.p.length; i++) {
      const p = this.p[i]!, q = this.q[i]!;
      const vel = p.clone().sub(q).multiplyScalar(damping);
      q.copy(p);
      p.add(vel).addScaledVector(force, d2);
    }
    for (let k = 0; k < 4; k++)
      for (let i = 1; i < this.p.length; i++) {
        const a = this.p[i - 1]!, b = this.p[i]!;
        const d = b.clone().sub(a);
        const len = d.length() || 1e-6;
        b.copy(a).addScaledVector(d, this.seg / len);
      }
  }
}

export function createMeera(canvas: HTMLCanvasElement): Meera | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, premultipliedAlpha: true });
  } catch {
    return null;
  }
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const data = new Uint8Array([105, 105, 105, 255, 185, 185, 185, 255, 255, 255, 255, 255]);
  const ramp = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
  ramp.needsUpdate = true;
  scene.add(new THREE.HemisphereLight(0xfff1df, 0x7a1238, 1.15));
  const key = new THREE.DirectionalLight(0xffffff, 2.1);
  key.position.set(-140, 260, 240);
  scene.add(key);

  const half = 100;
  const cam = new THREE.OrthographicCamera(-half, half, half, -half, 1, 2000);
  cam.position.set(230, 140, 620);
  cam.lookAt(0, 86, 0);

  const root = new THREE.Group();
  scene.add(root);
  const mats = new Map<number, THREE.Material>();
  const toon = (color: number, side: THREE.Side = THREE.FrontSide) => {
    const k = color + (side === THREE.DoubleSide ? 0.5 : 0);
    let m = mats.get(k);
    if (!m) mats.set(k, (m = new THREE.MeshToonMaterial({ color, gradientMap: ramp, side })));
    return m;
  };
  const hulls: THREE.ShaderMaterial[] = [];
  const hull = () => {
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: { w: { value: 1 }, color: { value: new THREE.Color(INK) } },
      vertexShader: `uniform float w; void main(){ vec3 p = position + normal * w; gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.0); }`,
      fragmentShader: `uniform vec3 color; void main(){ gl_FragColor = vec4(color,1.0); }`,
    });
    hulls.push(m);
    return m;
  };
  /** a mesh with its ink outline */
  const part = (geo: THREE.BufferGeometry, color: number, parent: THREE.Object3D = root, inked = true) => {
    const g = new THREE.Group();
    if (inked) g.add(new THREE.Mesh(geo, hull()));
    g.add(new THREE.Mesh(geo, toon(color)));
    parent.add(g);
    return g;
  };

  /**
   * A tube along a polyline (smoothed through its points), radius by profile, optionally flattened
   * across one axis (for the dupatta). Fixed topology; only positions are rewritten each frame.
   */
  const tube = (rings: number, color: number, radius: (t: number) => number, flat = 1) => {
    const RAD = 14;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(rings * RAD * 3);
    const idx: number[] = [];
    for (let i = 0; i < rings - 1; i++)
      for (let j = 0; j < RAD; j++) {
        const a0 = i * RAD + j, a1 = i * RAD + ((j + 1) % RAD), b0 = a0 + RAD, b1 = a1 + RAD;
        idx.push(a0, a1, b0, a1, b1, b0);
      }
    geo.setIndex(idx);
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    part(geo, color);
    const T = v3(), N = v3(), B = v3(), tmp = v3();
    return (pts: V3[]) => {
      const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal");
      let k = 0;
      for (let i = 0; i < rings; i++) {
        const t = i / (rings - 1);
        const P = curve.getPointAt(t);
        T.copy(curve.getTangentAt(t));
        N.set(0, 0, 1).cross(T);
        if (N.lengthSq() < 1e-4) N.set(1, 0, 0).cross(T);
        N.normalize();
        B.copy(T).cross(N);
        const end = Math.min(1, (Math.min(t, 1 - t) * rings) / 2.2);
        const r = radius(t) * Math.sqrt(Math.max(0, 1 - (1 - end) * (1 - end)));
        for (let j = 0; j < RAD; j++) {
          const th = (j / RAD) * Math.PI * 2;
          tmp.copy(N).multiplyScalar(Math.cos(th) * r).addScaledVector(B, Math.sin(th) * r * flat).add(P);
          pos[k++] = tmp.x;
          pos[k++] = tmp.y;
          pos[k++] = tmp.z;
        }
      }
      geo.attributes.position!.needsUpdate = true;
      geo.computeVertexNormals();
      geo.computeBoundingSphere();
    };
  };

  // ---------- board: black deck with a haldi edge, a kicktail at each end
  const board = new THREE.Group();
  root.add(board);
  const prof = new THREE.Shape();
  prof.moveTo(-41, 13.4);
  prof.quadraticCurveTo(-36, 9.4, -30, 9.4);
  prof.lineTo(30, 9.4);
  prof.quadraticCurveTo(36, 9.4, 41, 13.4);
  prof.lineTo(41.4, 12.4);
  prof.quadraticCurveTo(36.5, 7.8, 30, 7.8);
  prof.lineTo(-30, 7.8);
  prof.quadraticCurveTo(-36.5, 7.8, -41.4, 12.4);
  prof.closePath();
  part(new THREE.ExtrudeGeometry(prof, { depth: 21, bevelEnabled: true, bevelSize: 0.7, bevelThickness: 0.7, bevelSegments: 2, curveSegments: 10 }).translate(0, 0, -10.5), C.deck, board);
  const edge = new THREE.Mesh(new THREE.BoxGeometry(60, 1.2, 21.6), toon(C.deckEdge));
  edge.position.y = 8.2;
  board.add(edge);
  const wheels: THREE.Object3D[] = [];
  for (const x of [-23, 23]) {
    const truck = part(new RoundedBoxGeometry(5, 3.4, 16, 2, 0.8), C.truck, board);
    truck.position.set(x, 6, 0);
    for (const z of [-8.6, 8.6]) {
      const w = part(new THREE.CylinderGeometry(3.2, 3.2, 3.6, 18).rotateX(Math.PI / 2), C.wheel, board);
      w.position.set(x, 3.2, z);
      wheels.push(w);
    }
  }

  // ---------- body
  const legShape = (t: number) => (t < 0.5 ? 7.4 - t * 2.4 : 6.2 - (t - 0.5) * 2.6);
  const legF = tube(16, C.joggers, legShape), legB = tube(16, C.joggers, legShape);
  const cuff = () => part(new THREE.CylinderGeometry(4.6, 5, 4, 16), C.joggers);
  const cuffF = cuff(), cuffB = cuff();
  const armShape = (t: number) => (t < 0.55 ? 5.2 - t * 0.8 : 3.6 - (t - 0.55) * 1.2);
  const sleeveF = tube(12, C.kurta, armShape), sleeveB = tube(12, C.kurtaShade, armShape);
  const foreF = tube(10, C.skin, (t) => 3.3 - t * 0.6), foreB = tube(10, C.skin, (t) => 3.3 - t * 0.6);

  // kurta: fitted at the bust, a soft waist, flaring to mid-thigh, with block-printed buttis
  const kurtaProfile = [[17.5, -44], [16.8, -36], [14.4, -22], [12, -8], [12.6, 2], [14, 12], [13.8, 20], [11, 25], [6, 27.5], [0.1, 28]].map(
    ([r, y]) => new THREE.Vector2(r!, y!),
  );
  const kurta = part(new THREE.LatheGeometry(kurtaProfile, 32).scale(1, 1, 0.68), C.kurta);
  const buttiGeo = new THREE.CircleGeometry(1.15, 10);
  for (let i = 0; i < 26; i++) {
    const a = (i * 2.39996) % (Math.PI * 2);
    const y = -38 + ((i * 37) % 60);
    const r = 13 + (y < -20 ? (-20 - y) * 0.2 : 0);
    const dot = new THREE.Mesh(buttiGeo, toon(C.butti));
    dot.position.set(Math.cos(a) * r, y, Math.sin(a) * r * 0.68 + Math.sign(Math.sin(a)) * 0.3);
    dot.lookAt(dot.position.clone().multiplyScalar(2).setY(y));
    kurta.add(dot);
  }
  const neckline = part(new THREE.TorusGeometry(5.6, 0.9, 8, 20).rotateX(Math.PI / 2), C.gold, kurta, false);
  neckline.position.set(0, 26.6, 1);
  const neck = part(new THREE.CylinderGeometry(3.6, 4, 8, 14), C.skin);

  const head = part(new THREE.SphereGeometry(11.6, 30, 22).scale(1, 1.08, 1.02), C.skin);
  const jaw = new THREE.Mesh(new THREE.ConeGeometry(7.6, 9, 18).rotateX(Math.PI).scale(1, 1, 0.82), toon(C.skin));
  jaw.position.set(0, -9.6, 3);
  jaw.rotation.x = -0.22;
  head.add(jaw);
  const face = new THREE.Group();
  head.add(face);
  const inkMat = new THREE.MeshBasicMaterial({ color: INK });
  for (const x of [-4.2, 4.2]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10).scale(1.5, 2.1, 0.5), inkMat);
    eye.position.set(x, 0.4, 11.3);
    face.add(eye);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    glint.position.set(x + 0.5, 1.3, 11.9);
    face.add(glint);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.7, 0.6), inkMat);
    brow.position.set(x, 4.6, 11.2);
    brow.rotation.z = x < 0 ? 0.1 : -0.1;
    face.add(brow);
  }
  const smile = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.45, 6, 14, Math.PI * 0.75), inkMat);
  smile.rotation.z = Math.PI * 1.12;
  smile.position.set(0, -5.2, 11);
  face.add(smile);
  const bindi = new THREE.Mesh(new THREE.SphereGeometry(0.7, 8, 6), new THREE.MeshBasicMaterial({ color: 0xd6195f }));
  bindi.position.set(0, 6.4, 11.4);
  face.add(bindi);
  for (const x of [-11.4, 11.4]) {
    const jhumka = part(new THREE.ConeGeometry(1.6, 3, 10).rotateX(Math.PI), C.gold, head);
    jhumka.position.set(x, -6, 0.5);
  }
  // hair: a smooth cap with a centre parting, swept back to a ponytail
  const hairCap = part(new THREE.SphereGeometry(12.5, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.56), C.hair, head);
  hairCap.position.set(0, 1.4, -0.6);
  hairCap.rotation.x = -0.18;
  const sideL = part(new THREE.SphereGeometry(1, 14, 10).scale(4.2, 7.5, 6), C.hair, head);
  sideL.position.set(-9.6, 0, 1.5);
  const sideR = part(new THREE.SphereGeometry(1, 14, 10).scale(4.2, 7.5, 6), C.hair, head);
  sideR.position.set(9.6, 0, 1.5);
  const tie = part(new THREE.TorusGeometry(2.4, 1, 8, 14), C.dupatta, head);
  tie.position.set(0, 3, -12.2);
  const ponytail = tube(14, C.hair, (t) => 3.6 - t * 2.2);
  const pony = new Chain(7, 6, v3(0, 140, -14));

  const handF = part(new THREE.SphereGeometry(3.4, 14, 10).scale(1, 1.15, 0.85), C.skin);
  const handB = part(new THREE.SphereGeometry(3.4, 14, 10).scale(1, 1.15, 0.85), C.skin);

  // sneakers: cupsole with toe spring, a low upper, and the haldi sole
  const sneaker = () => {
    const g = new THREE.Group();
    root.add(g);
    const sp = new THREE.Shape();
    sp.moveTo(-11, 0);
    sp.lineTo(9, 0);
    sp.quadraticCurveTo(14, 0.4, 14.5, 3.2);
    sp.lineTo(14, 4);
    sp.lineTo(-11.6, 4);
    sp.quadraticCurveTo(-12.4, 1.8, -11, 0);
    part(new THREE.ExtrudeGeometry(sp, { depth: 9.4, bevelEnabled: true, bevelSize: 0.7, bevelThickness: 0.7, bevelSegments: 2 }).translate(0, -1, -4.7), C.sole, g);
    const up = new THREE.Shape();
    up.moveTo(-11, 3.8);
    up.lineTo(13.4, 3.8);
    up.quadraticCurveTo(13.6, 8.6, 7, 9.2);
    up.lineTo(0, 11.5);
    up.quadraticCurveTo(-4, 14.5, -9, 14);
    up.quadraticCurveTo(-12, 11, -11, 3.8);
    part(new THREE.ExtrudeGeometry(up, { depth: 8.4, bevelEnabled: true, bevelSize: 1.2, bevelThickness: 1.2, bevelSegments: 3, curveSegments: 10 }).translate(0, -1, -4.2), C.shoe, g);
    return g;
  };
  const shoeF = sneaker(), shoeB = sneaker();

  // dupatta: a long haldi scarf over the shoulder, streaming behind her
  const dupatta = tube(18, C.dupatta, (t) => 6 + t * 2.5, 0.16);
  const scarf = new Chain(9, 9.5, v3(0, 120, 0));

  let lastAir = 0;
  const pose = (q: MeeraPose) => {
    const dt = Math.min(0.05, q.dt ?? 1 / 60);
    const speed = q.speed ?? 0;
    board.position.set(0, q.air, 0);
    board.rotation.set(q.flip, 0, -q.pitch);
    for (const w of wheels) w.rotation.z = -q.wheel;
    board.updateMatrixWorld(true);
    const deck = (x: number, z: number) => v3(x, 10, z).applyMatrix4(board.matrixWorld);

    const lift = v3(0, q.feetUp, 0);
    const front = deck(14, 1).add(lift);
    let back = deck(-23, -1).add(lift);
    let backFlat = q.pitch;
    if (q.push >= 0) {
      const p = q.push;
      const ground = (x: number) => v3(x, 0, 15);
      if (p < 0.2) back = back.clone().lerp(ground(2), p / 0.2);
      else if (p < 0.62) (back = ground(2 - ((p - 0.2) / 0.42) * 32)), (backFlat = 0);
      else {
        const t = (p - 0.62) / 0.38;
        back = ground(-30).lerp(deck(-23, -1), t);
        back.y += Math.sin(Math.PI * t) * 10;
      }
    }

    const reach = q.push >= 0 ? Math.sin(Math.PI * Math.min(1, q.push / 0.75)) : 0;
    const hipY = q.air + 10 + 78 - q.crouch * 20 - reach * 12;
    const lean = q.lean;
    const hips = v3(-2 + lean * 6, hipY, 0);
    const chest = hips.clone().add(v3(Math.sin(lean) * 38, Math.cos(lean) * 38, 1.5));
    const hipF = hips.clone().add(v3(5.5, -3, 0));
    const hipB = hips.clone().add(v3(-5.5, -3, 0));
    const ankleF = front.clone().add(v3(0, 6, 0));
    const ankleB = back.clone().add(v3(0, 6, 0));
    const kneeF = ik3(hipF, ankleF, 40, 39, hipF.clone().add(v3(22, 0, 55)));
    const kneeB = ik3(hipB, ankleB, 40, 39, hipB.clone().add(v3(-8, 0, 55)));
    legF([hipF, kneeF, ankleF.clone().add(v3(0, 2, 0))]);
    legB([hipB, kneeB, ankleB.clone().add(v3(0, 2, 0))]);
    cuffF.position.copy(ankleF).add(v3(0, 2.5, 0));
    cuffB.position.copy(ankleB).add(v3(0, 2.5, 0));
    shoeF.position.copy(front).add(v3(-1, 0.2, 0));
    shoeF.rotation.set(0, 0, -q.pitch);
    shoeB.position.copy(back).add(v3(-1, 0.2, 0));
    shoeB.rotation.set(0, q.push > 0.2 && q.push < 0.62 ? 0.25 : 0, -backFlat);

    kurta.position.copy(hips.clone().lerp(chest, 0.42));
    kurta.rotation.set(0.04, 0, -lean * 0.9);
    const neckBase = chest.clone().add(v3(Math.sin(lean) * 3, 3, 0));
    neck.position.copy(neckBase);
    neck.rotation.set(0, 0, -lean);
    const hc = neckBase.clone().add(v3(Math.sin(lean) * 11, 13.5, 1.5));
    head.position.copy(hc);
    head.rotation.set(0.04, 0.5, -lean * 0.35);

    const sh = chest.clone().add(v3(0, -3, 0));
    const shF = sh.clone().add(v3(3, 0, 10));
    const shB = sh.clone().add(v3(-3, 0, -10));
    const s = q.swing;
    const hF = shF.clone().add(v3(30 + s * 8, -20 + s * 10 - q.crouch * 4, 18));
    const hB = shB.clone().add(v3(-30 - s * 8, -16 - s * 8, -14));
    const eF = ik3(shF, hF, 24, 23, shF.clone().add(v3(0, -30, -10)));
    const eB = ik3(shB, hB, 24, 23, shB.clone().add(v3(0, -30, 10)));
    // three-quarter sleeves: kurta fabric to just past the elbow, then the forearm
    const mid = (a: V3, b: V3, t: number) => a.clone().lerp(b, t);
    sleeveF([shF, eF, mid(eF, hF, 0.22)]);
    sleeveB([shB, eB, mid(eB, hB, 0.22)]);
    foreF([mid(eF, hF, 0.1), mid(eF, hF, 0.55), hF]);
    foreB([mid(eB, hB, 0.1), mid(eB, hB, 0.55), hB]);
    handF.position.copy(hF);
    handB.position.copy(hB);

    // secondary motion: wind from her own speed pushes the dupatta and ponytail back; an ollie
    // throws them up as she rises and lets them fall after she lands
    const rise = (q.air - lastAir) / Math.max(dt, 1e-3);
    lastAir = q.air;
    const wind = v3(-260 - Math.abs(speed) * 0.9, -520 - rise * 6, Math.sin(performance.now() / 260) * 60);
    head.updateMatrixWorld(true);
    pony.step(v3(0, 3, -13.5).applyMatrix4(head.matrixWorld), dt, wind, 0.88);
    ponytail(pony.p);
    scarf.step(neckBase.clone().add(v3(-2, -4, -9)), dt, wind.clone().multiplyScalar(1.15), 0.9);
    dupatta(scarf.p);
  };

  let size = 0;
  return {
    pose,
    render: () => renderer.render(scene, cam),
    resize: (cssPx: number, dpr: number) => {
      const px = Math.round(cssPx * dpr);
      if (px === size) return;
      size = px;
      renderer.setPixelRatio(1);
      renderer.setSize(px, px, false);
      const cmPerPx = (half * 2) / px;
      for (const h of hulls) h.uniforms.w!.value = Math.max(0.7, cmPerPx * 2.6);
    },
    dispose: () => {
      renderer.dispose();
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
    },
  };
}
