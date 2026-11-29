import { useEffect, useLayoutEffect, useRef, useState } from "react";

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return reduced;
}

/**
 * A clock in seconds that runs while `playing`, pauses when the element is
 * off-screen or the tab is hidden, and can be restarted. One rAF loop per clock.
 */
export function useTimeline(duration: number, opts: { autoplay?: boolean; reduced?: boolean } = {}) {
  const [t, setT] = useState(opts.reduced ? duration : 0);
  const [playing, setPlaying] = useState(!opts.reduced && (opts.autoplay ?? true));
  const visible = useRef(true);
  const ref = useRef<HTMLDivElement | null>(null);
  const tRef = useRef(t);

  useEffect(() => {
    if (opts.reduced) {
      setPlaying(false);
      setT(duration);
    }
  }, [opts.reduced, duration]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => (visible.current = !!e?.isIntersecting), { threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); // clamp after tab switches
      last = now;
      if (visible.current && !document.hidden) {
        tRef.current = Math.min(duration, tRef.current + dt);
        setT(tRef.current);
        if (tRef.current >= duration) return setPlaying(false);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing, duration]);

  const restart = () => {
    tRef.current = 0;
    setT(0);
    setPlaying(true);
  };
  const seek = (v: number) => {
    tRef.current = v;
    setT(v);
  };
  return { t, playing, restart, seek, ref };
}

export function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [w, setW] = useState(1100);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(([e]) => e && setW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, w };
}
