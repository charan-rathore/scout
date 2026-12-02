// Scout, modelled on the owner's logo: a round slate-grey bird, a big smooth orange face, two large black eyes with one
// white catch-light each, a dark diamond beak, soft pink cheeks, a single pointed tuft, short legs with flat feet, and
// fur only where the logo has it: a fuzzy, slightly ragged outline. Live three.js so it can blink, look, squash and hop.
import * as THREE from './three.module.js';
const SHELLS = 36, FUR = 0.11;
const furVert = `
uniform float uShell; uniform float uLen;
varying vec3 vN; varying vec3 vP; varying vec3 vLocal;
void main(){
  vec3 p = position + normal * uLen * uShell;
  vLocal = position;
  vec4 w = modelMatrix * vec4(p, 1.0);
  vP = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const furFrag = `
uniform float uShell;
varying vec3 vN; varying vec3 vP; varying vec3 vLocal;
float hash(vec3 p){ p = fract(p*0.3183099+.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vnoise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }
void main(){
  vec3 n = normalize(vN), v = normalize(cameraPosition - vP);
  float graze = 1.0 - abs(dot(n, v));
  vec3 dir = normalize(vLocal);
  float onFace = (1.0 - smoothstep(0.64, 0.70, length(vec2(dir.x, dir.y + 0.1)))) * step(0.0, dir.z);
  float s = hash(floor(vLocal*210.0));
  float clump = vnoise(vLocal*9.0)*0.6 + vnoise(vLocal*23.0)*0.4;
  // long wispy fur on the silhouette, a short fine coat everywhere grey, none on the orange face
  float reach = max(smoothstep(0.5, 0.97, graze) * (0.45 + 0.55*clump), 0.22 * (1.0 - onFace));
  if (s < uShell*1.05 || uShell > reach) discard;
  vec3 grey = mix(vec3(0.47,0.485,0.53), vec3(0.30,0.315,0.365), smoothstep(-0.7, 0.9, -dir.y + dir.x*0.25));
  grey = mix(grey, vec3(0.62,0.635,0.68), exp(-(pow(dir.x+0.3,2.0)+pow(dir.y-0.66,2.0))/0.05) * step(0.0, dir.z) * 0.8);
  float tip = uShell / max(reach, 0.001);
  gl_FragColor = vec4(grey * mix(0.78, 1.04, tip) * (0.94 + 0.1*clump), 1.0);
}`;
function colored(geo, fn) {
  const p = geo.attributes.position, c = [];
  for (let i = 0; i < p.count; i++) { const k = fn(p.getX(i), p.getY(i), p.getZ(i)); c.push(k.r, k.g, k.b); }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return geo;
}
export function makeBird(px = 512) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(px, px, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(22, 1, 0.1, 50); cam.position.set(0, 0.0, 8.0); cam.lookAt(0, -0.2, 0);
  scene.add(new THREE.HemisphereLight(0xf2f7fa, 0xd8ccc4, 2.6));
  const key = new THREE.DirectionalLight(0xffffff, 0.9); key.position.set(-3, 4, 6); scene.add(key);
  const rig = new THREE.Group(); scene.add(rig);
  const body = new THREE.Group(); rig.add(body);
  // body: smooth slate grey with a lighter sheen top-left, and the logo's big orange disc painted on the front
  const ORA=[new THREE.Color(0xf7aa6a),new THREE.Color(0xf08042),new THREE.Color(0xdc6532)];
  const bgeo = colored(new THREE.SphereGeometry(1, 256, 192), (x, y, z) => {
    const c = new THREE.Color().lerpColors(new THREE.Color(0x868a95), new THREE.Color(0x5b5f6c), THREE.MathUtils.smoothstep(-y + x * 0.25, -0.7, 0.9));
    const sheen = Math.exp(-((x + 0.3) ** 2 + (y - 0.66) ** 2) / 0.05) * (z > 0 ? 1 : 0);
    c.lerp(new THREE.Color(0xa7aab3), sheen * 0.75);
    if (z > 0) {
      const d = Math.hypot(x, y + 0.1);
      const m = 1 - THREE.MathUtils.smoothstep(d, 0.68, 0.70);
      if (m > 0) {
        const hi = Math.exp(-(x * x + (y - 0.28) ** 2) / 0.16);
        const o = new THREE.Color().lerpColors(ORA[1], ORA[2], THREE.MathUtils.smoothstep(-y, -0.1, 0.75)).lerp(ORA[0], hi * 0.7);
        for (const sx of [-1, 1]) { const ck = Math.exp(-(((x - sx * 0.52) / 0.12) ** 2 + ((y - 0.1) / 0.065) ** 2)); o.lerp(new THREE.Color(0xf2a39a), ck * 0.45); }
        c.lerp(o, m);
      }
    }
    return c;
  });
  const greyMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  body.add(new THREE.Mesh(bgeo, greyMat));
  for (let i = 1; i <= SHELLS; i++) {
    const m = new THREE.ShaderMaterial({ vertexShader: furVert, fragmentShader: furFrag, uniforms: { uShell: { value: i / SHELLS }, uLen: { value: FUR } } });
    const mesh = new THREE.Mesh(bgeo, m); mesh.renderOrder = i; body.add(mesh);
  }
  body.scale.set(1.04, 1.0, 0.95);
  const fz = (x, y) => Math.sqrt(Math.max(0, 1 - x * x - y * y));
  // big eyes on the top edge of the orange, one catch-light each
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0b0a0d, roughness: 0.35 });
  const hiMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const lidMat = new THREE.MeshStandardMaterial({ color: 0xee7a3e, roughness: 0.9 });
  const lids = [];
  for (const sx of [-1, 1]) {
    const x = sx * 0.37, y = 0.37;
    const g = new THREE.Group(); g.position.set(x, y, fz(x, y) + 0.012); body.add(g); g.lookAt(x * 3, y * 3, fz(x, y) * 3);
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.13, 40, 30), eyeMat); e.scale.z = 0.35; g.add(e);
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 12), hiMat); h.position.set(0.045, 0.045, 0.05); g.add(h);
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.14, 40, 30, 0, Math.PI * 2, 0, Math.PI / 2), lidMat);
    lid.scale.set(1, 0.001, 0.4); g.add(lid); lids.push(lid);
  }
  // diamond beak between the eyes, lighter upper facets
  const beak = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), new THREE.MeshStandardMaterial({ color: 0x3a2e2c, roughness: 0.5, flatShading: true }));
  beak.scale.set(0.8, 1.0, 0.45); beak.position.set(0, 0.27, fz(0, 0.27) + 0.005); body.add(beak); beak.lookAt(0, 0.27 * 3, fz(0, 0.27) * 3); beak.rotateZ(Math.PI / 4 * 0);
  // single pointed tuft, curling right
  const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.26, 24), new THREE.MeshStandardMaterial({ color: 0x5a5d68, roughness: 1 }));
  tuft.position.set(0.04, 1.06, 0.0); tuft.rotation.z = -0.45; body.add(tuft);
  // short legs with flat feet (T shape)
  const legMat = new THREE.MeshStandardMaterial({ color: 0x1f1f25, roughness: 0.55 });
  const legs = new THREE.Group(); rig.add(legs);
  for (const sx of [-1, 1]) {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.036, 0.36, 20), legMat); l.position.set(sx * 0.22, -1.1, 0.08); legs.add(l);
    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.038, 16, 12), legMat); knee.position.set(sx * 0.22, -1.28, 0.08); legs.add(knee);
    for (const a of [-0.5, 0, 0.5]) {
      const toe = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.11, 6, 12), legMat);
      toe.rotation.set(Math.PI / 2, 0, 0); toe.rotateX(0); 
      const g = new THREE.Group(); g.position.set(sx * 0.22, -1.285, 0.08); g.rotation.y = a; toe.position.set(0, 0, 0.08); g.add(toe); legs.add(g);
    }
    const back = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.05, 6, 12), legMat); back.rotation.x = Math.PI / 2; back.position.set(sx * 0.22, -1.285, 0.02); legs.add(back);
  }
  rig.position.y = 0.16;
  function render({ sq = 0, dir = 0, blink = 0, look = 0, tilt = 0 } = {}) {
    rig.scale.set(1 + sq * 0.5, 1 - sq, 1 + sq * 0.5);
    rig.position.y = 0.16 - sq * 0.5;
    rig.rotation.z = -dir * 0.14 + tilt;
    body.rotation.y = look * 0.28;
    for (const l of lids) l.scale.y = Math.max(0.001, blink);
    renderer.render(scene, cam);
    return renderer.domElement;
  }
  return { canvas: renderer.domElement, render };
}
