/**
 * A word globe: kinetic type wrapped around a sphere, Indian cities as points, and research
 * threads as great-circle arcs lifted off the surface. Plain 2-D canvas, orthographic projection.
 *  - Every glyph has a 3-D position on a tilted great circle; rotating the globe is a rotation
 *    about Y. Depth (z) sorts the draw order and fades the far side.
 *  - A glyph's horizontal scale is its normal's z: letters foreshorten as they wrap away from you,
 *    which is what makes flat text read as printed on a ball.
 *  - Arcs: spherical linear interpolation (slerp) between two cities, pushed outward by sin(πt)
 *    so they rise off the surface like flight paths, drawn progressively.
 */
type V3 = [number, number, number];

const CITIES: Array<[string, number, number]> = [
  ["Jaipur", 26.9, 75.8], ["Mumbai", 19.1, 72.9], ["Delhi", 28.6, 77.2], ["Bengaluru", 12.97, 77.6],
  ["Kolkata", 22.6, 88.4], ["Chennai", 13.1, 80.3], ["Indore", 22.7, 75.9], ["Surat", 21.2, 72.8],
  ["Kochi", 9.9, 76.3], ["Guwahati", 26.1, 91.7], ["Lucknow", 26.8, 80.9], ["Pune", 18.5, 73.9],
];
const ARCS: Array<[number, number]> = [[0, 1], [0, 3], [0, 4], [0, 9], [0, 8], [0, 5]];

const fromLatLon = (lat: number, lon: number): V3 => {
  const a = (lat * Math.PI) / 180, b = (lon * Math.PI) / 180;
  return [Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b)];
};
const rotY = ([x, y, z]: V3, t: number): V3 => [x * Math.cos(t) + z * Math.sin(t), y, -x * Math.sin(t) + z * Math.cos(t)];
const rotX = ([x, y, z]: V3, t: number): V3 => [x, y * Math.cos(t) - z * Math.sin(t), y * Math.sin(t) + z * Math.cos(t)];
const slerp = (a: V3, b: V3, t: number): V3 => {
  const d = Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  const s = Math.sin(d) || 1;
  const k1 = Math.sin((1 - t) * d) / s, k2 = Math.sin(t * d) / s;
  return [a[0] * k1 + b[0] * k2, a[1] * k1 + b[1] * k2, a[2] * k1 + b[2] * k2];
};

export function createGlobe(canvas: HTMLCanvasElement, opts: { reduced: boolean; rings: string[] }) {
  const ctx = canvas.getContext("2d")!;
  let w = 0, h = 0, dpr = 1, raf = 0, t = 0, last = performance.now(), visible = true;
  const resize = () => {
    dpr = Math.min(2, devicePixelRatio || 1);
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
  };
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  const io = new IntersectionObserver(([e]) => (visible = !!e?.isIntersecting));
  io.observe(canvas);

  // glyphs on tilted great circles; each ring has its own tilt, phase and direction
  const tilts = [0.42, -0.3, 1.2];
  const glyphs = opts.rings.flatMap((text, r) =>
    [...text].map((ch, i, arr) => ({ ch, r, a: (i / arr.length) * Math.PI * 2 })),
  );
  const cities = CITIES.map(([name, la, lo]) => ({ name, p: fromLatLon(la, lo) }));

  const draw = () => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const R = Math.min(w, h) * 0.36, cx = w / 2, cy = h / 2;
    // keep India in frame: a slow orbit sway around it, like a camera circling a subject
    const spin = -1.36 + Math.sin(t * 0.16) * 0.85;
    const view = (p: V3) => rotX(rotY(p, spin), 0.32);

    // sphere body
    const g = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R);
    g.addColorStop(0, "#5b6dff");
    g.addColorStop(0.55, "#3c47d6");
    g.addColorStop(1, "#1d1f7a");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fill();

    // dotted latitude/longitude lattice, front side only
    ctx.fillStyle = "rgba(255,246,234,0.28)";
    for (let la = -75; la <= 75; la += 15)
      for (let lo = 0; lo < 360; lo += 7.5) {
        const [x, y, z] = view(fromLatLon(la, lo));
        if (z > 0) ctx.fillRect(cx + x * R - 0.7, cy - y * R - 0.7, 1.4, 1.4);
      }

    // research arcs from Jaipur, drawn progressively on a loop
    ctx.lineCap = "round";
    ARCS.forEach(([a, b], k) => {
      const phase = ((t * 0.35 + k / ARCS.length) % 1) * 1.6;
      const head = Math.min(1, phase), tail = Math.max(0, phase - 0.6);
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= 40; i++) {
        const u = tail + ((head - tail) * i) / 40;
        const p = slerp(cities[a]!.p, cities[b]!.p, u);
        const lift = 1 + 0.32 * Math.sin(Math.PI * u);
        const [x, y, z] = view([p[0] * lift, p[1] * lift, p[2] * lift]);
        if (z < -0.05) continue;
        started ? ctx.lineTo(cx + x * R, cy - y * R) : ctx.moveTo(cx + x * R, cy - y * R);
        started = true;
      }
      ctx.strokeStyle = "#ffc233";
      ctx.lineWidth = 2;
      ctx.stroke();
    });

    // cities
    for (const c of cities) {
      const [x, y, z] = view(c.p);
      if (z <= 0) continue;
      const pulse = 3 + 2 * Math.sin(t * 3 + c.p[0] * 9);
      ctx.fillStyle = "rgba(255,194,51,0.25)";
      ctx.beginPath();
      ctx.arc(cx + x * R, cy - y * R, pulse + 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffc233";
      ctx.beginPath();
      ctx.arc(cx + x * R, cy - y * R, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // kinetic type: project, depth-sort, foreshorten
    const placed = glyphs.map((gl) => {
      const tilt = tilts[gl.r % tilts.length]!;
      const a = gl.a + t * (gl.r % 2 ? -0.18 : 0.12);
      const ring: V3 = rotX([Math.cos(a) * 1.07, 0, Math.sin(a) * 1.07], tilt);
      const tangent: V3 = rotX([-Math.sin(a), 0, Math.cos(a)], tilt);
      const p = view(ring), tg = view(tangent);
      return { ...gl, p, ang: Math.atan2(-tg[1], tg[0]) };
    });
    placed.sort((m, n) => m.p[2] - n.p[2]);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const gl of placed) {
      const [x, y, z] = gl.p;
      ctx.save();
      ctx.translate(cx + x * R, cy - y * R);
      ctx.rotate(gl.ang);
      ctx.scale(Math.max(0.15, Math.abs(z)) * (z < 0 ? -1 : 1), 1);
      ctx.globalAlpha = z > 0 ? 1 : 0.22;
      ctx.font = `800 ${R * 0.16}px "Bricolage Grotesque Variable", sans-serif`;
      ctx.fillStyle = gl.r === 0 ? "#141414" : "#d6195f";
      ctx.fillText(gl.ch, 0, 0);
      ctx.restore();
    }
  };

  const loop = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (visible && !document.hidden) {
      t += dt;
      draw();
    }
    raf = requestAnimationFrame(loop);
  };
  if (opts.reduced) {
    t = 2;
    requestAnimationFrame(draw);
  } else raf = requestAnimationFrame(loop);
  return () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
    io.disconnect();
  };
}
