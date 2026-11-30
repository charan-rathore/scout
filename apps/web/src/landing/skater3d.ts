import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Pose } from "./skater-rig";

/**
 * The skater in 3D: an original character modelled from primitives, lit with a three-band toon
 * ramp and drawn with an inverted-hull ink outline (the "cel" look of animated films and
 * motion-graphics spots). Nothing is loaded from the network; the whole rig is built here.
 *
 * Rig: joints are plain points computed every frame. Legs and arms are two-bone IK chains with a
 * pole vector, so knees point forward and elbows out. Each bone is a capsule stretched between
 * two joints. The board is a real kicktail deck (extruded side profile) with trucks and wheels.
 *
 * Space: +x along the board (forward), +y up, +z toward the viewer. The rider stands side-on in
 * a regular stance, chest turned toward the camera, like a skater in a three-quarter shot.
 * Units are centimetres; the rider is about 165 cm tall.
 */

const INK = 0x141414;
const C = {
  hoodie: 0xffc233,
  hood: 0xf2b21f,
  pants: 0x2b3a8c,
  shoe: 0xfff6ea,
  sole: 0xd6195f,
  skin: 0xb8764c,
  hair: 0x1d1410,
  phones: 0x141414,
  deck: 0xd6195f,
  grip: 0x1d0c13,
  truck: 0xb9bcc6,
  wheel: 0xfff6ea,
};

function toonRamp() {
  const data = new Uint8Array([90, 90, 90, 255, 175, 175, 175, 255, 255, 255, 255, 255]);
  const t = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}

/** Inverted hull: the same geometry, pushed out along its normals and drawn back-faces only. */
function outlineMaterial(width: number) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { w: { value: width }, color: { value: new THREE.Color(INK) } },
    vertexShader: `uniform float w; void main(){ vec3 p = position + normal * w; gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.0); }`,
    fragmentShader: `uniform vec3 color; void main(){ gl_FragColor = vec4(color,1.0); }`,
  });
}

type V3 = THREE.Vector3;
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = v3(0, 1, 0);

/** Two-bone IK in 3D with a pole: returns the middle joint for root a, end c, bone lengths l1, l2. */
export function ik3(a: V3, c: V3, l1: number, l2: number, pole: V3): V3 {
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

export interface Skater3D {
  pose: (p: Pose) => void;
  render: () => void;
  resize: (cssPx: number, dpr: number) => void;
  dispose: () => void;
}

export interface Skater3DOptions {
  /** "line": only the drawn outline shows (a cut-out mask; the set shows through the body). "toon": shaded and inked. */
  style?: "line" | "toon";
  /** outline colour in line mode */
  line?: number;
}

export function createSkater3D(canvas: HTMLCanvasElement, opts: Skater3DOptions = {}): Skater3D | null {
  const style = opts.style ?? "line";
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, premultipliedAlpha: true });
  } catch {
    return null; // no WebGL: the caller keeps the 2D rig
  }
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const ramp = toonRamp();
  const hemi = new THREE.HemisphereLight(0xfff3e0, 0x6a1030, 1.1);
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(-120, 260, 220);
  scene.add(hemi, key);

  // three-quarter camera, slightly above, orthographic so the outline weight is constant
  const half = 104;
  const cam = new THREE.OrthographicCamera(-half, half, half, -half, 1, 2000);
  cam.position.set(240, 150, 620);
  cam.lookAt(0, 84, 0);

  const root = new THREE.Group();
  scene.add(root);
  const mats = new Map<number, THREE.MeshToonMaterial>();
  const toon = (color: number) => {
    let m = mats.get(color);
    if (!m) mats.set(color, (m = new THREE.MeshToonMaterial({ color, gradientMap: ramp })));
    return m;
  };
  const outlines: THREE.ShaderMaterial[] = [];
  /** Adds a mesh with its ink hull. `ow` is outline width in cm. */
  const part = (geo: THREE.BufferGeometry, color: number, parent: THREE.Object3D = root, ow = 1.25) => {
    const g = new THREE.Group();
    const m = new THREE.Mesh(geo, toon(color));
    const om = outlineMaterial(ow);
    outlines.push(om);
    const o = new THREE.Mesh(geo, om);
    g.add(o, m);
    parent.add(g);
    return g;
  };

  // ---------- board: a kicktail deck from its side profile, extruded across its width
  const board = new THREE.Group();
  const boardFlip = new THREE.Group();
  board.add(boardFlip);
  root.add(board);
  const prof = new THREE.Shape();
  prof.moveTo(-40, 13);
  prof.quadraticCurveTo(-36, 9.4, -30, 9.4);
  prof.lineTo(30, 9.4);
  prof.quadraticCurveTo(36, 9.4, 40, 13);
  prof.lineTo(40.6, 12.3);
  prof.quadraticCurveTo(36.5, 8, 30, 8);
  prof.lineTo(-30, 8);
  prof.quadraticCurveTo(-36.5, 8, -40.6, 12.3);
  prof.closePath();
  const deckGeo = new THREE.ExtrudeGeometry(prof, { depth: 20, bevelEnabled: true, bevelSize: 0.6, bevelThickness: 0.6, bevelSegments: 2, curveSegments: 10 });
  deckGeo.translate(0, 0, -10);
  part(deckGeo, C.deck, boardFlip, 0.9);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(60, 0.4, 19), toon(C.grip));
  grip.position.set(0, 9.75, 0);
  boardFlip.add(grip);
  const wheels: THREE.Object3D[] = [];
  for (const x of [-22, 22]) {
    const truck = part(new RoundedBoxGeometry(5, 3.4, 15, 2, 0.8), C.truck, boardFlip, 0.7);
    truck.position.set(x, 6, 0);
    for (const z of [-8.2, 8.2]) {
      const w = part(new THREE.CylinderGeometry(3, 3, 3.4, 18).rotateX(Math.PI / 2), C.wheel, boardFlip, 0.7);
      w.position.set(x, 3, z);
      wheels.push(w);
    }
  }

  // ---------- body parts (unit capsules stretched between joints each frame)
  /**
   * A whole limb as one smooth tube (hip→knee→ankle, shoulder→elbow→wrist). The tube follows a
   * quadratic Bézier through the middle joint, so knees and elbows bend as a curve, like fabric over
   * a joint, not two sticks with a ball between them. Topology is fixed; only positions are rewritten.
   */
  const limb = (r0: number, r1: number, color: number) => {
    const SEG = 18, RAD = 14;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array((SEG + 1) * RAD * 3);
    const idx: number[] = [];
    for (let i = 0; i < SEG; i++)
      for (let j = 0; j < RAD; j++) {
        const a0 = i * RAD + j, a1 = i * RAD + ((j + 1) % RAD), b0 = a0 + RAD, b1 = a1 + RAD;
        idx.push(a0, a1, b0, a1, b1, b0);
      }
    geo.setIndex(idx);
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const g = part(geo, color);
    const P = v3(), T = v3(), N = v3(), B = v3(), tmp = v3();
    return (a: V3, m: V3, c: V3) => {
      // control point that makes the curve pass through m at t = 0.5
      const ctrl = m.clone().multiplyScalar(2).sub(a.clone().add(c).multiplyScalar(0.5));
      let k = 0;
      for (let i = 0; i <= SEG; i++) {
        const t = i / SEG, u = 1 - t;
        P.set(0, 0, 0).addScaledVector(a, u * u).addScaledVector(ctrl, 2 * u * t).addScaledVector(c, t * t);
        T.copy(ctrl).sub(a).multiplyScalar(2 * u).addScaledVector(tmp.copy(c).sub(ctrl), 2 * t).normalize();
        N.set(0, 0, 1).cross(T);
        if (N.lengthSq() < 1e-4) N.set(1, 0, 0).cross(T);
        N.normalize();
        B.copy(T).cross(N);
        // taper, with rounded ends over the first and last rings
        const end = Math.min(1, Math.min(t, 1 - t) * SEG / 2.2);
        const r = (r0 + (r1 - r0) * t) * Math.sqrt(Math.max(0, 1 - (1 - end) * (1 - end)));
        for (let j = 0; j < RAD; j++) {
          const th = (j / RAD) * Math.PI * 2;
          tmp.copy(N).multiplyScalar(Math.cos(th) * r).addScaledVector(B, Math.sin(th) * r).add(P);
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
  const legF = limb(8, 6.2, C.pants), legB = limb(8, 6.2, C.pants);
  const armF = limb(5.4, 4.4, C.hoodie), armB = limb(5.4, 4.4, C.hood);
  const torso = part(new RoundedBoxGeometry(30, 48, 21, 4, 9), C.hoodie);
  torso.traverse((o) => (o.userData.g = "torso"));
  const hood = part(new THREE.TorusGeometry(9, 3.6, 10, 20, Math.PI * 1.2), C.hood);
  hood.traverse((o) => (o.userData.g = "torso"));
  const pelvis = part(new RoundedBoxGeometry(27, 14, 19, 3, 6), C.pants);
  const neck = part(new THREE.CylinderGeometry(4, 4.4, 7, 12), C.skin);
  const head = part(new THREE.SphereGeometry(13, 28, 20).scale(1, 1.1, 1), C.skin, root, 1.15);
  head.traverse((o) => (o.userData.g = "head"));
  const face = new THREE.Group();
  head.add(face);
  const eye = (x: number) => {
    const e = new THREE.Mesh(new THREE.SphereGeometry(1.3, 10, 8), new THREE.MeshBasicMaterial({ color: INK }));
    e.userData.solid = true;
    e.position.set(x, 0.5, 12.2);
    face.add(e);
  };
  eye(-4.2);
  eye(4.2);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(2.1, 12, 10), toon(C.skin));
  nose.position.set(0, -2.6, 13);
  nose.userData.g = "head";
  face.add(nose);
  const smile = new THREE.Mesh(new THREE.TorusGeometry(3, 0.55, 6, 14, Math.PI * 0.8), new THREE.MeshBasicMaterial({ color: INK }));
  smile.userData.solid = true;
  smile.rotation.z = Math.PI * 1.1;
  smile.position.set(0, -6.2, 12);
  face.add(smile);
  // hair: a swept, tousled crop built from overlapping clumps (one outline group, so only its outer shape is drawn)
  const hair = new THREE.Group();
  head.add(hair);
  const clump = (x: number, y: number, z: number, sx: number, sy: number, sz: number, rx: number, rz: number) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), toon(C.hair));
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.rotation.set(rx, 0, rz);
    m.userData.g = "hair";
    hair.add(m);
  };
  clump(0, 6, -2, 13.6, 9.5, 13.6, 0, 0); // the cap of hair over the crown and back
  clump(-3, 10.5, 6, 6, 4.2, 7, -0.5, 0.4); // fringe sweeping up and back
  clump(4, 11, 5, 6.5, 4, 6.5, -0.6, -0.5);
  clump(8.5, 9, 1, 5, 6.5, 5, -0.2, -0.9);
  clump(-9, 8.5, 0, 5, 6.5, 5, -0.2, 0.9);
  clump(1, 13.5, -3, 6, 5, 7, 0.4, 0.2);
  clump(-4, 12, -8, 6, 4.5, 6, 0.9, 0.3);
  clump(6, 8, -9, 5.5, 5.5, 5.5, 0.6, -0.6);
  clump(-11, 3.5, -4, 3.6, 6.5, 5, 0, 0.3); // over the ears
  clump(11, 3.5, -4, 3.6, 6.5, 5, 0, -0.3);
  // headphones resting round the neck: a skater's detail, and a nod to working by voice
  const phones = part(new THREE.TorusGeometry(9, 1.6, 8, 24, Math.PI * 1.25).rotateX(Math.PI / 2).rotateY(Math.PI * 0.62), C.phones, root, 0.8);
  const cupL = part(new THREE.CylinderGeometry(3.6, 3.6, 2.6, 16).rotateX(Math.PI / 2), C.phones, phones, 0.8);
  cupL.position.set(-8, 0, 4);
  const cupR = part(new THREE.CylinderGeometry(3.6, 3.6, 2.6, 16).rotateX(Math.PI / 2), C.phones, phones, 0.8);
  cupR.position.set(8, 0, 4);
  // tailoring that the outline picks up: sleeve cuffs, flared pant hems, hoodie drawstrings, brows and an ear
  const cuffF = part(new THREE.CylinderGeometry(5.6, 5.2, 4, 16), C.hood);
  const cuffB = part(new THREE.CylinderGeometry(5.6, 5.2, 4, 16), C.hood);
  const hemF = part(new THREE.CylinderGeometry(7.4, 8.8, 7, 18), C.pants);
  const hemB = part(new THREE.CylinderGeometry(7.4, 8.8, 7, 18), C.pants);
  const strings = [-3.5, 3.5].map((x) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 11, 6), new THREE.MeshBasicMaterial({ color: INK }));
    m.userData.solid = true;
    m.userData.dx = x;
    root.add(m);
    return m;
  });
  for (const x of [-4.4, 4.4]) {
    const brow = new THREE.Mesh(new THREE.BoxGeometry(4, 0.8, 0.8), new THREE.MeshBasicMaterial({ color: INK }));
    brow.userData.solid = true;
    brow.position.set(x, 4.6, 12.4);
    brow.rotation.z = x < 0 ? 0.12 : -0.12;
    face.add(brow);
  }
  const ear = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.5, 6, 12, Math.PI * 1.2), new THREE.MeshBasicMaterial({ color: INK }));
  ear.userData.solid = true;
  ear.position.set(-12.4, -1, 1);
  ear.rotation.set(0, Math.PI / 2, Math.PI * 0.6);
  head.add(ear);
  const handF = part(new THREE.SphereGeometry(4, 14, 10), C.skin);
  const handB = part(new THREE.SphereGeometry(4, 14, 10), C.skin);
  const shoe = () => {
    const s = part(new RoundedBoxGeometry(27, 10, 12, 3, 4), C.shoe);
    const sole = new THREE.Mesh(new RoundedBoxGeometry(27.4, 2.6, 12.4, 2, 1), toon(C.sole));
    sole.position.y = -4.2;
    s.add(sole);
    return s;
  };
  const shoeF = shoe(), shoeB = shoe();

  const pose = (q: Pose) => {
    // board
    board.position.set(0, q.air, 0);
    board.rotation.set(0, 0, -q.pitch);
    boardFlip.rotation.set(q.flip, 0, 0);
    for (const w of wheels) w.rotation.z = -q.wheel;
    board.updateMatrixWorld(true);
    const deckPoint = (x: number, z: number) => v3(x, 10, z).applyMatrix4(board.matrixWorld);

    // feet: regular stance, front foot near the front bolts, back foot on the tail
    const lift = v3(0, q.feetUp, 0);
    const front = deckPoint(15, 0.5).add(lift);
    let back = deckPoint(-24, -0.5).add(lift);
    let backFlat = q.pitch;
    if (q.push >= 0) {
      // the push: back foot steps down beside the board, sweeps back, and returns
      const p = q.push;
      const ground = (x: number) => v3(x, 0, 16);
      if (p < 0.2) back = back.clone().lerp(ground(2), p / 0.2);
      else if (p < 0.62) (back = ground(2 - ((p - 0.2) / 0.42) * 34)), (backFlat = 0);
      else {
        const t = (p - 0.62) / 0.38;
        back = ground(-32).lerp(deckPoint(-24, -0.5), t);
        back.y += Math.sin(Math.PI * t) * 10;
      }
    }

    // hips and spine
    const reach = q.push >= 0 ? Math.sin(Math.PI * Math.min(1, q.push / 0.75)) : 0;
    const hipY = q.air + 10 + 80 - q.crouch * 22 - reach * 12;
    const hips = v3(-3 + q.lean * 6, hipY, 0);
    const lean = q.lean;
    const chest = hips.clone().add(v3(Math.sin(lean) * 40, Math.cos(lean) * 40, 2));
    const hipF = hips.clone().add(v3(6, -4, 0));
    const hipB = hips.clone().add(v3(-6, -4, 0));
    const ankleF = front.clone().add(v3(0, 6.5, 0));
    const ankleB = back.clone().add(v3(0, 6.5, 0));
    const kneeF = ik3(hipF, ankleF, 41, 40, hipF.clone().add(v3(20, 0, 60)));
    const kneeB = ik3(hipB, ankleB, 41, 40, hipB.clone().add(v3(-10, 0, 60)));
    legF(hipF, kneeF, ankleF);
    legB(hipB, kneeB, ankleB);
    const hem = (m: THREE.Object3D, knee: V3, ankle: V3) => {
      m.position.copy(ankle).lerp(knee, 0.06).add(v3(0, 2, 0));
      m.quaternion.setFromUnitVectors(UP, knee.clone().sub(ankle).normalize());
    };
    hem(hemF, kneeF, ankleF);
    hem(hemB, kneeB, ankleB);
    shoeF.position.copy(front).add(v3(2, 4.5, 0));
    shoeF.rotation.set(0, 0, -q.pitch);
    shoeB.position.copy(back).add(v3(2, 4.5, 0));
    shoeB.rotation.set(0, q.push >= 0 && q.push > 0.2 && q.push < 0.62 ? 0.25 : 0, -backFlat);

    pelvis.position.copy(hips);
    pelvis.rotation.set(0, 0, -lean * 0.6);
    torso.position.copy(hips.clone().lerp(chest, 0.52));
    torso.rotation.set(0.06, 0, -lean);
    const neckBase = chest.clone().add(v3(Math.sin(lean) * 4, 3, 0));
    neck.position.copy(neckBase);
    neck.rotation.set(0, 0, -lean);
    phones.position.copy(neckBase).add(v3(0, -2, 1));
    phones.rotation.set(0.25, 0.2, -lean);
    hood.position.copy(neckBase.clone().add(v3(-4, -2, -8)));
    hood.rotation.set(-0.5, 0.2, -lean);
    const hc = neckBase.clone().add(v3(Math.sin(lean) * 12, 14, 2));
    head.position.copy(hc);
    // the head turns toward where it is going, a little toward the camera
    head.rotation.set(0.05, 0.55, -lean * 0.4);

    // arms: out for balance; swing trades them
    const sh = chest.clone().add(v3(0, -2, 0));
    const shF = sh.clone().add(v3(4, 0, 11));
    const shB = sh.clone().add(v3(-4, 0, -11));
    const s = q.swing;
    const hF = shF.clone().add(v3(32 + s * 8, -24 + s * 10 - q.crouch * 4, 20));
    const hB = shB.clone().add(v3(-32 - s * 8, -20 - s * 8 + q.air * 0.1, -16));
    const eF = ik3(shF, hF, 25, 24, shF.clone().add(v3(0, -30, -10)));
    const eB = ik3(shB, hB, 25, 24, shB.clone().add(v3(0, -30, 10)));
    armF(shF, eF, hF);
    armB(shB, eB, hB);
    handF.position.copy(hF);
    handB.position.copy(hB);
    const cuff = (m: THREE.Object3D, elbow: V3, hand: V3) => {
      m.position.copy(hand).lerp(elbow, 0.2);
      m.quaternion.setFromUnitVectors(UP, hand.clone().sub(elbow).normalize());
    };
    cuff(cuffF, eF, hF);
    cuff(cuffB, eB, hB);
    for (const st of strings) {
      st.position.copy(neckBase).add(v3(Math.sin(lean) * -2 + (st.userData.dx as number) * 0.4, -9, 11 + (st.userData.dx as number)));
      st.rotation.set(0, 0, -lean * 0.5);
    }
  };

  // ---------- line mode: render an ID mask, then draw edges between IDs as the only visible pixels
  const rt = new THREE.WebGLRenderTarget(4, 4, { samples: 0, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const groups = new Map<string, number>();
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    if (o.material instanceof THREE.ShaderMaterial) {
      o.userData.hull = true;
      return;
    }
    const key = (o.userData.g as string | undefined) ?? o.uuid;
    if (!groups.has(key)) groups.set(key, groups.size + 1);
    const id = groups.get(key)!;
    // spread ids over the colour cube so neighbours differ clearly; white is reserved for solid details
    const c = o.userData.solid ? new THREE.Color(1, 1, 1) : new THREE.Color(((id * 47) % 251) / 255, ((id * 113) % 241) / 255, ((id * 199) % 239) / 255 * 0.9);
    o.userData.toonMat = o.material;
    o.userData.idMat = new THREE.MeshBasicMaterial({ color: c });
  });
  const quadScene = new THREE.Scene();
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const edge = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: { tId: { value: rt.texture }, texel: { value: new THREE.Vector2(1, 1) }, w: { value: 1.6 }, color: { value: new THREE.Color(opts.line ?? 0xfff6ea) } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `
      uniform sampler2D tId; uniform vec2 texel; uniform float w; uniform vec3 color; varying vec2 vUv;
      vec4 at(vec2 o){ return texture2D(tId, vUv + o * texel); }
      void main(){
        vec4 c = at(vec2(0.0));
        if (c.a > 0.5 && c.r > 0.99 && c.g > 0.99 && c.b > 0.99) { gl_FragColor = vec4(color, 1.0); return; }
        float e = 0.0;
        // 16 taps on two rings: an edge is any change of part (or of inside/outside) within the line radius
        for (int i = 0; i < 16; i++) {
          float a = float(i) * 0.3927;
          float r = i < 8 ? w : w * 0.5;
          vec4 n = at(vec2(cos(a), sin(a)) * r);
          float d = distance(n.rgb * n.a, c.rgb * c.a) + abs(n.a - c.a);
          e += step(0.02, d);
        }
        gl_FragColor = vec4(color, clamp(e / 5.0, 0.0, 1.0));
      }`,
  });
  quadScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), edge));

  const draw = () => {
    if (style === "toon") return void renderer.render(scene, cam);
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      if (o.userData.hull) o.visible = false;
      else if (o.userData.idMat) o.material = o.userData.idMat;
    });
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(quadScene, quadCam);
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      if (o.userData.hull) o.visible = true;
      else if (o.userData.toonMat) o.material = o.userData.toonMat;
    });
  };

  let size = 0;
  const resize = (cssPx: number, dpr: number) => {
    const px = Math.round(cssPx * dpr);
    if (px === size) return;
    size = px;
    renderer.setPixelRatio(1);
    renderer.setSize(px, px, false);
    rt.setSize(px, px);
    edge.uniforms.texel!.value.set(1 / px, 1 / px);
    edge.uniforms.w!.value = Math.max(2, px / 170) * 1.3;
    // keep the ink line about 1.6 device pixels wide whatever the canvas size
    const cmPerPx = (half * 2) / px;
    for (const o of outlines) o.uniforms.w!.value = Math.max(0.9, cmPerPx * 3.4);
  };

  return {
    pose,
    render: draw,
    resize,
    dispose: () => {
      renderer.dispose();
      rt.dispose();
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
    },
  };
}
