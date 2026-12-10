import { useEffect, type RefObject } from "react";

export interface Gaze { x: number; y: number }

const clamp = (v: number) => Math.max(-1, Math.min(1, v));

/**
 * Where an element should look to face a point on screen, as x and y in -1..1. Within `reach` pixels of the
 * element's centre the gaze scales with distance, so the bird tracks the pointer smoothly instead of snapping.
 */
export function gazeToward(px: number, py: number, rect: { left: number; top: number; width: number; height: number }, reach = 320): Gaze {
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  // Looking up or down moves the face less than looking sideways, so y uses a longer reach.
  return { x: clamp((px - cx) / reach), y: clamp((py - cy) / (reach * 1.6)) };
}

/** One smoothing step towards the target: frame-rate independent, settles in about 250 ms. */
export function stepGaze(current: Gaze, target: Gaze, dtMs: number, tauMs = 70): Gaze {
  const k = 1 - Math.exp(-Math.max(0, dtMs) / tauMs);
  return { x: current.x + (target.x - current.x) * k, y: current.y + (target.y - current.y) * k };
}

/**
 * Keeps `--gx` and `--gy` on the element pointed at the pointer, in real time. The bird's CSS turns those into small
 * moves of its face, eyes and beak (never a squash or stretch). With no pointer for 4 s it looks around on its own (left,
 * a pause, right, a pause, ahead), like a bird keeping watch. With reduced motion it stays still and looks ahead.
 */
export function useGaze(ref: RefObject<Element | null>, enabled = true) {
  useEffect(() => {
    const el = ref.current as (Element & { style: CSSStyleDeclaration }) | null;
    if (!el || !enabled) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let current: Gaze = { x: 0, y: 0 };
    let target: Gaze = { x: 0, y: 0 };
    let frame = 0;
    let last = 0;
    let idle: ReturnType<typeof setTimeout> | undefined;
    let glance: ReturnType<typeof setTimeout> | undefined;
    // Keeping watch: a slow, uneven glance pattern so it never looks mechanical.
    const watch = [{ x: -0.85, y: -0.1 }, { x: -0.85, y: 0.05 }, { x: 0, y: 0 }, { x: 0.9, y: -0.15 }, { x: 0.6, y: 0.1 }, { x: 0, y: 0 }];
    const holdFor = [900, 500, 1600, 1000, 600, 2600];
    const lookAround = (step = 0) => {
      aim(watch[step % watch.length]!, 180); // glances are slower than following the pointer
      glance = setTimeout(() => lookAround(step + 1), holdFor[step % holdFor.length]);
    };
    el.classList.add("is-following");
    const write = () => {
      el.style.setProperty("--gx", current.x.toFixed(3));
      el.style.setProperty("--gy", current.y.toFixed(3));
    };
    const tick = (now: number) => {
      current = stepGaze(current, target, last ? now - last : 16, tau);
      last = now;
      write();
      if (Math.abs(current.x - target.x) + Math.abs(current.y - target.y) > 0.002) frame = requestAnimationFrame(tick);
      else { frame = 0; last = 0; }
    };
    let tau = 70;
    const aim = (next: Gaze, ease = 70) => {
      tau = ease;
      target = next;
      if (!frame) frame = requestAnimationFrame(tick);
    };
    const onMove = (event: PointerEvent) => {
      clearTimeout(glance);
      aim(gazeToward(event.clientX, event.clientY, el.getBoundingClientRect()));
      clearTimeout(idle);
      idle = setTimeout(lookAround, 4000);
    };
    const onLeave = () => { clearTimeout(idle); clearTimeout(glance); lookAround(); };
    idle = setTimeout(lookAround, 1500); // alive before the first touch
    addEventListener("pointermove", onMove, { passive: true });
    addEventListener("pointerdown", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(idle);
      clearTimeout(glance);
      removeEventListener("pointermove", onMove);
      removeEventListener("pointerdown", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      el.classList.remove("is-following");
      el.style.removeProperty("--gx");
      el.style.removeProperty("--gy");
    };
  }, [ref, enabled]);
}
