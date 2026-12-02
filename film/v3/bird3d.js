// Scout's mark in 3D, built from the logo the user supplied: a round grey bird with a big orange face, two black eyes with
// a white catch-light, a tiny dark beak, a little tuft on top and thin legs. Rendered live with three.js (no fur shells).
import * as THREE from './three.module.js';

export function makeBird(px = 512) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(px, px, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(24, 1, 0.1, 50);
  cam.position.set(0, 0.15, 7.2);
  cam.lookAt(0, -0.05, 0);

  scene.add(new THREE.HemisphereLight(0xdff3fa, 0xc9b08a, 1.25));
  const key = new THREE.DirectionalLight(0xffffff, 2.3); key.position.set(-3, 4, 5); scene.add(key);
  const rim = new THREE.DirectionalLight(0xcfeeff, 1.6); rim.position.set(3, 2, -4); scene.add(rim);
  const fill = new THREE.DirectionalLight(0xffe2c4, 0.5); fill.position.set(3, -1, 4); scene.add(fill);

  const rig = new THREE.Group(); scene.add(rig);      // squash/stretch + hop tilt
  const body = new THREE.Group(); rig.add(body);

  // body: soft grey, a little darker on top, sheen for a velvety edge
  const bodyGeo = new THREE.SphereGeometry(1, 96, 64);
  const col = [];
  const p = bodyGeo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const c = new THREE.Color().lerpColors(new THREE.Color(0x76777e), new THREE.Color(0x5e5f66), THREE.MathUtils.smoothstep(y, -0.6, 1));
    col.push(c.r, c.g, c.b);
  }
  bodyGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const greyMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 1, sheen: 1, sheenRoughness: 0.8, sheenColor: new THREE.Color(0xb9c4cc) });
  const bodyMesh = new THREE.Mesh(bodyGeo, greyMat); bodyMesh.scale.set(1, 1.0, 0.94); body.add(bodyMesh);

  // the orange face: a sphere set forward so it reads as a big round patch, lighter in the middle
  const faceGeo = new THREE.SphereGeometry(0.86, 96, 64);
  const fc = []; const fp = faceGeo.attributes.position;
  for (let i = 0; i < fp.count; i++) {
    const d = Math.hypot(fp.getX(i), fp.getY(i) + 0.1) / 0.86;
    const c = new THREE.Color().lerpColors(new THREE.Color(0xff8b3d), new THREE.Color(0xdf5521), THREE.MathUtils.smoothstep(d, 0.2, 1));
    fc.push(c.r, c.g, c.b);
  }
  faceGeo.setAttribute('color', new THREE.Float32BufferAttribute(fc, 3));
  const faceMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.85, sheen: 0.8, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xffc49a) });
  const face = new THREE.Mesh(faceGeo, faceMat); face.position.set(0, -0.02, 0.24); face.scale.set(1, 1, 0.86); body.add(face);

  // eyes with a catch-light; the lids are grey-orange discs that close for a blink
  const eyeMat = new THREE.MeshPhysicalMaterial({ color: 0x141215, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.08 });
  const hiMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const lidMat = new THREE.MeshPhysicalMaterial({ color: 0xe8692a, roughness: 0.85 });
  const eyes = [], lids = [];
  for (const s of [-1, 1]) {
    const g = new THREE.Group(); g.position.set(s * 0.3, 0.16, 0.99); body.add(g);
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.085, 32, 24), eyeMat); g.add(e);
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.026, 16, 12), hiMat); h.position.set(-0.03, 0.035, 0.07); g.add(h);
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.095, 32, 24, 0, Math.PI * 2, 0, Math.PI / 2), lidMat);
    lid.rotation.x = -Math.PI * 0.05; lid.scale.y = 0.001; g.add(lid);
    eyes.push(g); lids.push(lid);
  }
  // beak: a tiny dark cone pointing down-forward
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.14, 24), new THREE.MeshPhysicalMaterial({ color: 0x2b2326, roughness: 0.4 }));
  beak.position.set(0, -0.02, 1.07); beak.rotation.x = Math.PI * 0.62; body.add(beak);
  // tuft
  const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.12, 32, 24), new THREE.MeshPhysicalMaterial({ color: 0x5f6067, roughness: 1, sheen: 1, sheenColor: new THREE.Color(0xb9c4cc) }));
  tuft.scale.set(0.7, 1.1, 0.7); tuft.position.set(0.02, 0.97, 0.05); tuft.rotation.z = -0.3; body.add(tuft);
  // legs and feet
  const legMat = new THREE.MeshPhysicalMaterial({ color: 0x2a282c, roughness: 0.5 });
  const legs = new THREE.Group(); rig.add(legs);
  for (const s of [-1, 1]) {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.26, 12), legMat); l.position.set(s * 0.2, -0.98, 0.1); legs.add(l);
    const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.14, 4, 12), legMat); f.rotation.z = Math.PI / 2; f.position.set(s * 0.2 + s * 0.03, -1.11, 0.16); legs.add(f);
  }
  rig.position.y = 0.12;

  /** sq: squash (+) / stretch (-), dir: -1..1 hop lean, blink: 0..1, look: -1..1 eyes and head turn, tilt: head tilt */
  function render({ sq = 0, dir = 0, blink = 0, look = 0, tilt = 0 } = {}) {
    rig.scale.set(1 + sq * 0.55, 1 - sq, 1 + sq * 0.55);
    rig.position.y = 0.12 - sq * 0.55;
    rig.rotation.z = -dir * 0.14 + tilt;
    body.rotation.y = look * 0.32;
    for (const l of lids) l.scale.y = Math.max(0.001, blink);
    legs.visible = sq > -0.5;
    renderer.render(scene, cam);
    return renderer.domElement;
  }
  return { canvas: renderer.domElement, render };
}
