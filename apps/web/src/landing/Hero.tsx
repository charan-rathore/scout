import { useEffect, useRef } from "react";
import { Damped, clamp } from "../lib/motion";
import { useReducedMotion } from "../lib/hooks";
import { AskBox } from "./AskBox";
import { BriefIcon, PriceIcon, ReelIcon, RewindIcon, VoiceIcon, VoicesIcon } from "./Icons";

const TILES = [
  { el: <ReelIcon />, label: "A moment in an ad", x: -300, y: 52, r: -12, s: 0.86 },
  { el: <VoiceIcon />, label: "Your voice", x: -180, y: 14, r: -6, s: 0.96 },
  { el: <VoicesIcon />, label: "What customers said", x: -58, y: -6, r: -1, s: 1.08 },
  { el: <PriceIcon />, label: "A verified price", x: 62, y: -6, r: 3, s: 1.08 },
  { el: <RewindIcon />, label: "Every revision kept", x: 182, y: 14, r: 7, s: 0.96 },
  { el: <BriefIcon />, label: "A sourced brief", x: 300, y: 52, r: 12, s: 0.86 },
];

/**
 * Jelly tiles: each is an underdamped spring (stiffness k, damping c) integrated with
 * semi-implicit Euler at a fixed 240 Hz substep, so it behaves the same at any frame rate.
 * The pointer acts as a magnet within a radius; a click is an impulse into the scale
 * spring, giving squash and stretch (volume-preserving: sx = 1/sy).
 */
function useJellyTiles(root: React.RefObject<HTMLDivElement | null>, reduced: boolean) {
  useEffect(() => {
    const el = root.current;
    if (!el || reduced) return;
    const nodes = [...el.querySelectorAll<HTMLElement>(".tile")];
    const st = nodes.map(() => ({ x: 0, y: 0, vx: 0, vy: 0, s: 0, vs: 0 }));
    let ptr: { x: number; y: number } | null = null;
    const onMove = (e: PointerEvent) => (ptr = { x: e.clientX, y: e.clientY });
    const onLeave = () => (ptr = null);
    const onDown = (i: number) => () => (st[i]!.vs -= 9);
    addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    const downs = nodes.map((n, i) => {
      const h = onDown(i);
      n.addEventListener("pointerdown", h);
      return h;
    });
    let raf = 0, last = performance.now(), acc = 0, t = 0;
    const K = 170, C = 11, H = 1 / 240;
    const loop = (now: number) => {
      acc += Math.min(0.05, (now - last) / 1000);
      last = now;
      const rects = nodes.map((n) => n.getBoundingClientRect());
      while (acc >= H) {
        t += H;
        st.forEach((s, i) => {
          const r = rects[i]!;
          let tx = 0, ty = Math.sin(t * 1.3 + i * 1.7) * 5; // idle float
          if (ptr) {
            const cx = r.left + r.width / 2 - s.x, cy = r.top + r.height / 2 - s.y;
            const dx = ptr.x - cx, dy = ptr.y - cy, d = Math.hypot(dx, dy);
            const pull = clamp(1 - d / 220); // magnet strength falls off with distance
            tx += dx * 0.28 * pull;
            ty += dy * 0.28 * pull;
          }
          s.vx += (K * (tx - s.x) - C * s.vx) * H;
          s.vy += (K * (ty - s.y) - C * s.vy) * H;
          s.vs += (K * 1.6 * -s.s - C * 0.7 * s.vs) * H;
          s.x += s.vx * H;
          s.y += s.vy * H;
          s.s += s.vs * H;
        });
        acc -= H;
      }
      st.forEach((s, i) => {
        const base = TILES[i]!;
        const sy = 1 + s.s * 0.6, sx = 1 / sy;
        nodes[i]!.style.transform = `translate(${base.x + s.x}px, ${base.y + s.y}px) rotate(${base.r + s.vx * 0.04}deg) scale(${base.s * sx}, ${base.s * sy})`;
      });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      nodes.forEach((n, i) => n.removeEventListener("pointerdown", downs[i]!));
    };
  }, [root, reduced]);
}

/** The product window rises and lays flat as you scroll toward it (damped, so it glides). */
function useTilt(ref: React.RefObject<HTMLDivElement | null>, reduced: boolean) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduced) return void (el.style.transform = "none");
    const d = new Damped([0]);
    let raf = 0, last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const r = el.getBoundingClientRect();
      const p = clamp(1 - (r.top - innerHeight * 0.18) / (innerHeight * 0.75));
      const [v] = d.step([p], 0.18, dt);
      el.style.transform = `perspective(1600px) rotateX(${(1 - v!) * 26}deg) scale(${0.88 + 0.12 * v!}) translateY(${(1 - v!) * 40}px)`;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [ref, reduced]);
}

export function Hero() {
  const reduced = useReducedMotion();
  const tiles = useRef<HTMLDivElement>(null);
  const peek = useRef<HTMLDivElement>(null);
  useJellyTiles(tiles, reduced);
  useTilt(peek, reduced);

  return (
    <section className="hero3">
      <div className="tiles" ref={tiles} aria-hidden>
        {TILES.map((t) => (
          <div key={t.label} className="tile" title={t.label} style={{ transform: `translate(${t.x}px, ${t.y}px) rotate(${t.r}deg) scale(${t.s})` }}>
            {t.el}
          </div>
        ))}
      </div>
      <p className="pill">
        <span className="pill-dot" /> For Indian founders, creators and marketers who research while they scroll
      </p>
      <h1>
        Say what you saw.
        <em>Know what works.</em>
      </h1>
      <p className="hero3-sub">
        Spot an ad that stops your thumb. Say why, in English, Hindi or Hinglish. Scout brings back comparable ads and what real customers say,
        each with a receipt.
      </p>
      <AskBox />

      <div className="peek" ref={peek} aria-label="The Scout workspace">
        {/* the Mac's menu bar: hold the dictation key and Scout lights up beside Wispr Flow */}
        <div className="peek-menubar" aria-hidden>
          <span className="mb-left">
            <b>Scout</b>
            <span>File</span>
            <span>Edit</span>
            <span>View</span>
          </span>
          <span className="mb-right">
            <span className="mb-mic">
              <svg viewBox="0 0 16 16">
                <rect x="5.5" y="1.5" width="5" height="8.5" rx="2.5" />
                <path d="M3 7.5a5 5 0 0 0 10 0M8 12.5V15" fill="none" />
              </svg>
            </span>
            <span className="mb-scout">
              <svg viewBox="0 0 32 32">
                <path d="M9 21c4-1 6-5 9-8s5-3 6-2" fill="none" />
                <circle cx="9" cy="21" r="3.6" />
              </svg>
            </span>
            <svg className="mb-ic" viewBox="0 0 16 12">
              <path d="M8 11.5 5.6 9a3.4 3.4 0 0 1 4.8 0L8 11.5zM3.2 6.6a6.8 6.8 0 0 1 9.6 0L11.6 7.8a5.1 5.1 0 0 0-7.2 0L3.2 6.6zM.8 4.2a10.2 10.2 0 0 1 14.4 0L14 5.4a8.5 8.5 0 0 0-12 0L.8 4.2z" />
            </svg>
            <span className="mb-time">Mon 30 Nov 10:56</span>
          </span>
          <span className="mb-drop">
            <i /> Scout is listening
            <em>“Yeh opening interesting hai…”</em>
          </span>
        </div>
        <div className="peek-bar">
          <i />
          <i />
          <i />
          <span>scout.app / sunscreen ads and white cast</span>
        </div>
        <div className="peek-body">
          <aside>
            <b>History</b>
            <span className="is-on">Revision 2 · under ₹500</span>
            <span>Revision 1 · started</span>
            <p className="peek-said">
              <small>Said, 0:42</small>“Actually, only under ₹500. Keep the customer research.”
            </p>
          </aside>
          <div className="peek-main">
            <div className="peek-diff">
              <span className="k">Customer research retained</span>
              <span className="r">Ads refreshed for price</span>
              <span>Price checks added</span>
            </div>
            <div className="peek-receipt">
              <b>Receipt</b> 2 of 4 searches · 1 reused · $0.0036 · 3.1 s · live
            </div>
            <div className="peek-cols">
              {[
                ["Comparable ads", [["Kesari Skin", "Invisible in 10 seconds", "₹349"], ["Monsoon Botanica", "Built for humidity", "₹299"]]],
                ["Customer research", [["r/IndianSkincareAddicts", "“Every sunscreen under 500 leaves a white cast”", "Retained"], ["r/IndianSkincareAddicts", "“White cast vs sticky feel?”", "Retained"]]],
                ["Price checks", [["Listing", "Kesari Skin Gel SPF 50, 50 g", "₹349"], ["Listing", "Tvacha Lab No-Cast, 50 g", "₹399"]]],
              ].map(([h, rows]) => (
                <div key={h as string}>
                  <h5>{h as string}</h5>
                  {(rows as string[][]).map(([a, b, c]) => (
                    <div className="peek-card" key={b}>
                      <small>
                        {a}
                        <em>{c}</em>
                      </small>
                      <p>{b}</p>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
