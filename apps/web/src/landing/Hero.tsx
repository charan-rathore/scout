import { useEffect, useRef } from "react";
import { Damped } from "../lib/motion";
import { useReducedMotion } from "../lib/hooks";
import { AskBox } from "./AskBox";
import { createCreature, type Creature } from "./creature";

/**
 * Hero: one field, the product's real action. Behind it, the scout swims; around it,
 * three things you might have noticed float in shallow 3D and lean toward the pointer.
 */
export function Hero() {
  const reduced = useReducedMotion();
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const creature = useRef<Creature | null>(null);

  useEffect(() => {
    if (!canvas.current) return;
    creature.current = createCreature(canvas.current, { reduced });
    return () => creature.current?.destroy();
  }, [reduced]);

  // props: pointer parallax through a damped follow + an idle "breathe", one rAF loop
  useEffect(() => {
    const el = stage.current;
    if (!el || reduced) return;
    const props = [...el.querySelectorAll<HTMLElement>(".prop")];
    const ptr = new Damped([0, 0]);
    let target = [0, 0];
    let raf = 0, last = performance.now(), t = 0;
    const move = (e: PointerEvent) => (target = [e.clientX / innerWidth - 0.5, e.clientY / innerHeight - 0.5]);
    addEventListener("pointermove", move, { passive: true });
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      t += dt;
      const [px, py] = ptr.step(target, 0.6, dt);
      props.forEach((p, i) => {
        const depth = Number(p.dataset.depth ?? 1);
        const bob = Math.sin(t * 0.9 + i * 2.1) * 6;
        const rz = Number(p.dataset.rz ?? 0);
        p.style.transform = `translate3d(${px! * -26 * depth}px, ${py! * -18 * depth + bob}px, 0) rotateX(${py! * 14}deg) rotateY(${px! * -18}deg) rotateZ(${rz + Math.sin(t * 0.6 + i) * 1.2}deg)`;
      });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("pointermove", move);
    };
  }, [reduced]);

  const focus = (el: HTMLElement | null) => {
    if (!el || !canvas.current) return creature.current?.setFocus(null);
    const c = canvas.current.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    creature.current?.setFocus({ x: r.right - c.left - 40, y: r.top - c.top - 36 });
  };

  return (
    <section className="hero2" ref={stage}>
      <canvas className="hero2-canvas" ref={canvas} aria-hidden />
      <div className="props" aria-hidden>
        <figure className="prop prop-reel" data-depth="1.4" data-rz="-7">
          <div className="mini-reel">
            <b>Kesari Skin</b>
            <span>Tired of the white cast?</span>
            <i className="mini-bar">
              <i />
            </i>
          </div>
          <figcaption>0:03, the moment you noticed</figcaption>
        </figure>
        <figure className="prop prop-post" data-depth="0.8" data-rz="5">
          <small>r/IndianSkincareAddicts</small>
          <p>“Every sunscreen under 500 leaves a white cast on me.”</p>
        </figure>
        <figure className="prop prop-price" data-depth="1.1" data-rz="-4">
          <b className="num">₹349</b>
          <small>verified listing</small>
        </figure>
      </div>
      <div className="hero2-copy">
        <p className="hero2-kicker">For founders, creators and marketers who research while they scroll</p>
        <h1>Say what you saw.</h1>
        <p className="hero2-lede">
          Spot an ad that works, say why it caught your eye, in English, Hindi or Hinglish. Scout finds comparable ads and what customers really say,
          with a receipt for every finding. Change your mind and nothing starts over.
        </p>
        <AskBox onFocusChange={focus} />
        <ul className="trust">
          <li>Dictate with Wispr Flow</li>
          <li>Every finding links to its source</li>
          <li>You set the search budget</li>
        </ul>
      </div>
    </section>
  );
}
