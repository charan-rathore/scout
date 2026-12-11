import { useEffect, useRef } from "react";

/**
 * The footer's sky: a slow galaxy of rani and haldi dots in two spiral arms. Nearer dots are bigger and drift faster,
 * every dot twinkles on its own beat, and the whole sky leans a little toward the pointer. Drawn on one canvas, only
 * while it is on screen; with reduced motion it is drawn once and holds still.
 */
interface Dot { r: number; a: number; arm: number; size: number; depth: number; tw: number; hue: 0 | 1 }

export function FooterGalaxy() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const css = getComputedStyle(cv);
    const colours = [css.getPropertyValue("--rani").trim() || "crimson", css.getPropertyValue("--haldi").trim() || "gold"];
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, dpr = 1;
    let dots: Dot[] = [];
    const seed = (n: number) => { const x = Math.sin(n * 9301 + 49297) * 233280; return x - Math.floor(x); };
    const build = () => {
      dpr = Math.min(2, devicePixelRatio || 1);
      w = cv.clientWidth; h = cv.clientHeight;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      const n = Math.round(Math.min(900, (w * h) / 380));
      dots = Array.from({ length: n }, (_, i) => {
        const depth = 0.3 + seed(i + 3) * 0.7;
        return {
          r: Math.pow(seed(i + 1), 1.5), // most dots near the core, fewer out in the arms
          a: seed(i + 2) * Math.PI * 2,
          arm: seed(i + 4) < 0.5 ? 0 : Math.PI,
          size: 0.6 + depth * 2.4,
          depth,
          tw: seed(i + 5) * Math.PI * 2,
          hue: seed(i + 6) < 0.62 ? 0 : 1,
        };
      });
    };
    let mx = 0, my = 0, tx = 0, ty = 0;
    const onMove = (e: PointerEvent) => {
      const b = cv.getBoundingClientRect();
      tx = ((e.clientX - b.left) / b.width - 0.5) * 2;
      ty = ((e.clientY - b.top) / b.height - 0.5) * 2;
    };
    const draw = (t: number) => {
      mx += (tx - mx) * 0.04; my += (ty - my) * 0.04;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const cx = w / 2, cy = h / 2, R = w * 0.46, squash = (h * 0.46) / R;
      // the core: a warm glow the arms wind out of
      ctx.save();
      ctx.translate(cx + mx * 6, cy + my * 4);
      ctx.scale(2.2, 1);
      const core = ctx.createRadialGradient(0, 0, 0, 0, 0, h * 0.5);
      core.addColorStop(0, colours[1]!);
      core.addColorStop(1, "transparent");
      ctx.globalAlpha = 0.2;
      ctx.fillStyle = core;
      ctx.fillRect(-h, -h, h * 2, h * 2);
      ctx.restore();
      for (const d of dots) {
        // a spiral arm: the further out, the more the arm has wound; the whole disc turns slowly, nearer dots faster
        const turn = t * 0.00004 * (0.6 + d.depth);
        const ang = d.arm + d.r * 4.2 + turn + (d.a - Math.PI) * 0.18;
        const spread = (d.a / (Math.PI * 2) - 0.5) * 0.5 * (0.3 + d.r);
        const x = cx + Math.cos(ang + spread) * d.r * R + mx * 14 * d.depth;
        const y = cy + Math.sin(ang + spread) * d.r * R * squash + my * 8 * d.depth;
        if (x < -4 || x > w + 4 || y < -4 || y > h + 4) continue;
        const twinkle = reduced ? 0.8 : 0.55 + 0.45 * Math.sin(t * 0.0018 * (0.5 + d.depth) + d.tw);
        ctx.globalAlpha = Math.max(0.12, twinkle * (0.35 + d.depth * 0.65) * (1 - d.r * 0.35));
        ctx.fillStyle = colours[d.hue]!;
        ctx.beginPath();
        ctx.arc(x, y, d.size * (0.85 + 0.15 * twinkle), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };
    let raf = 0, on = false;
    const loop = (t: number) => { draw(t); raf = on ? requestAnimationFrame(loop) : 0; };
    build();
    draw(0);
    const ro = new ResizeObserver(() => { build(); draw(performance.now()); });
    ro.observe(cv);
    const io = new IntersectionObserver(([e]) => {
      on = !!e?.isIntersecting && !reduced;
      if (on && !raf) raf = requestAnimationFrame(loop);
    });
    io.observe(cv);
    addEventListener("pointermove", onMove, { passive: true });
    return () => { on = false; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); removeEventListener("pointermove", onMove); };
  }, []);
  return <canvas ref={ref} className="foot-galaxy" aria-hidden="true" />;
}
