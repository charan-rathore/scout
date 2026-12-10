import { useEffect, useRef, type MutableRefObject } from "react";

/** Mix the analyser's speech bands into one 0..1 "how much voice right now" value. */
export function voiceEnergy(freq: Uint8Array, from: number, to: number): number {
  let peak = 0;
  let sum = 0;
  for (let k = from; k < to; k++) {
    peak = Math.max(peak, freq[k]!);
    sum += freq[k]!;
  }
  const mean = sum / Math.max(1, to - from);
  return Math.min(1, Math.max(0, (0.6 * peak + 0.4 * mean - 70) / 150));
}

/**
 * Radius of the listening ring at angle `a` (radians) and time `t` (ms), for a smoothed voice level 0..1.
 * Three slow harmonics, each turning at its own speed, give a calm, even wobble that grows with the voice and
 * settles to a near-circle in silence. Pure, so the shape is testable.
 */
export function ringRadius(a: number, t: number, base: number, level: number, strand = 0): number {
  const s = strand * 1.7;
  const swell = level * 7;
  return base + 0.9 * Math.sin(t / 900 + s) // breathing, even in silence
    + swell * (0.55 * Math.sin(3 * a + t / 520 + s) + 0.3 * Math.sin(5 * a - t / 380 + s) + 0.15 * Math.sin(7 * a + t / 260));
}

interface Ripple { born: number; strength: number }

/** "#12a37c" plus an alpha, as a canvas colour; the token stays the one source of the green. */
const withAlpha = (hex: string, alpha: number) => {
  const n = Number.parseInt(hex.replace("#", "").slice(0, 6), 16);
  return Number.isNaN(n) ? `rgba(18,163,124,${alpha})` : `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha.toFixed(3)})`;
};

/**
 * Scout listening, drawn around the bird. Two soft rings ("strands") weave round it, swelling evenly with the
 * owner's voice and settling to a calm circle in pauses; every new syllable sends a ripple outward that fades as it
 * goes, so the voice visibly flows away from Scout. Own microphone stream, canvas only, no React re-renders.
 * With reduced motion: one still ring whose width follows the loudness.
 */
export function VoiceHalo({ active, size, innerRadius, levelRef }: { active: boolean; size: number; innerRadius: number; levelRef?: MutableRefObject<number> }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const g = canvas?.getContext("2d");
    if (!active || !canvas || !g || !navigator.mediaDevices?.getUserMedia) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const css = getComputedStyle(canvas);
    const deep = css.getPropertyValue("--forest").trim() || "#0a7357";
    const bright = css.getPropertyValue("--forest-2").trim() || "#12a37c";
    const c = size / 2;
    const edge = c - 3;
    const ripples: Ripple[] = [];
    let level = 0;
    let lastOnset = 0;
    let stopped = false;
    let raf = 0;
    let stream: MediaStream | undefined;
    let ctx: AudioContext | undefined;

    const ring = (t: number, strand: number, width: number, alpha: number, color: string) => {
      g.beginPath();
      for (let i = 0; i <= 120; i++) {
        const a = (i / 120) * Math.PI * 2;
        const r = ringRadius(a, t, innerRadius, level, strand);
        const x = c + Math.cos(a) * r;
        const y = c + Math.sin(a) * r;
        if (i) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
      g.closePath();
      g.globalAlpha = alpha;
      g.lineWidth = width;
      g.strokeStyle = color;
      g.stroke();
    };

    const draw = (t: number) => {
      g.clearRect(0, 0, size, size);
      if (still) {
        g.beginPath();
        g.arc(c, c, innerRadius, 0, Math.PI * 2);
        g.globalAlpha = 0.8;
        g.lineWidth = 2 + level * 5;
        g.strokeStyle = bright;
        g.stroke();
        return;
      }
      // Ripples: each syllable's onset leaves the ring and travels to the edge in about a second, thinning as it goes.
      for (let i = ripples.length - 1; i >= 0; i--) {
        const p = (t - ripples[i]!.born) / 1100;
        if (p >= 1) { ripples.splice(i, 1); continue; }
        const eased = 1 - (1 - p) ** 3;
        g.beginPath();
        g.arc(c, c, innerRadius + 4 + eased * (edge - innerRadius - 4), 0, Math.PI * 2);
        g.globalAlpha = (1 - p) * 0.5 * ripples[i]!.strength;
        g.lineWidth = 2.2 * (1 - p) + 0.4;
        g.strokeStyle = bright;
        g.stroke();
      }
      // A soft fill that brightens with the voice, then the two woven strands.
      const glow = g.createRadialGradient(c, c, innerRadius * 0.6, c, c, innerRadius + 10);
      glow.addColorStop(0, withAlpha(bright, 0));
      glow.addColorStop(1, withAlpha(bright, 0.06 + level * 0.16));
      g.globalAlpha = 1;
      g.fillStyle = glow;
      g.beginPath();
      g.arc(c, c, innerRadius + 10, 0, Math.PI * 2);
      g.fill();
      ring(t, 1, 1.4, 0.45, bright);
      ring(t, 0, 2.4, 0.95, deep);
      g.globalAlpha = 1;
    };

    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        if (stopped) return stream.getTracks().forEach((tr) => tr.stop());
        ctx = new AudioContext();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        analyser.smoothingTimeConstant = 0.5;
        ctx.createMediaStreamSource(stream).connect(analyser);
        const freq = new Uint8Array(analyser.frequencyBinCount);
        const bin = (hz: number) => Math.round(hz / (ctx!.sampleRate / analyser.fftSize));
        const [from, to] = [bin(120), bin(4000)];
        const tick = (t: number) => {
          analyser.getByteFrequencyData(freq);
          const e = voiceEnergy(freq, from, to);
          // A syllable starts when the voice jumps up past the running level: send a ripple (at most ~6 a second).
          if (e > 0.25 && e - level > 0.12 && t - lastOnset > 160) {
            ripples.push({ born: t, strength: Math.min(1, 0.4 + e) });
            lastOnset = t;
          }
          level += (e - level) * (e > level ? 0.35 : 0.08);
          if (levelRef) levelRef.current = level; // the bird reads this; no React render per frame
          draw(t);
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      } catch {
        draw(performance.now()); // no mic permission: keep the calm ring; the recogniser explains
      }
    })();
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((tr) => tr.stop());
      void ctx?.close();
      g.clearRect(0, 0, size, size);
      if (levelRef) levelRef.current = 0;
    };
  }, [active, size, innerRadius, levelRef]);
  return <canvas ref={canvasRef} className="voice-halo" width={size} height={size} style={{ width: size, height: size }} aria-hidden />;
}
