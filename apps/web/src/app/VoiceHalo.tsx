import { useEffect, useRef } from "react";

const BARS = 72;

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
 * The owner's voice, flowing around Scout. Every frame the newest loudness enters the ring at the top and travels
 * clockwise, so a sentence circles the bird like a ribbon and fades as it goes: loud syllables are tall, bright
 * strokes; pauses leave a thin, quiet trace. It has its own microphone stream (works with either recogniser), draws on a
 * canvas and never re-renders React. With reduced motion the ring stays put and only breathes with the loudness.
 */
export function VoiceHalo({ active, size, innerRadius }: { active: boolean; size: number; innerRadius: number }) {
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
    const green = css.getPropertyValue("--forest-2").trim() || "#12a37c";
    const deep = css.getPropertyValue("--forest").trim() || "#0a7357";
    const history = new Float32Array(BARS);
    let head = 0;
    let level = 0;
    let stopped = false;
    let raf = 0;
    let stream: MediaStream | undefined;
    let ctx: AudioContext | undefined;

    const draw = (t: number) => {
      const c = size / 2;
      g.clearRect(0, 0, size, size);
      // The quiet base ring, so the halo reads as "listening" even before the first word.
      g.beginPath();
      g.arc(c, c, innerRadius, 0, Math.PI * 2);
      g.strokeStyle = deep;
      g.globalAlpha = 0.18 + level * 0.3;
      g.lineWidth = 1.5;
      g.stroke();
      const spin = still ? 0 : t / 9000; // the ring itself turns slowly, so even silence feels alive
      g.lineCap = "round";
      for (let i = 0; i < BARS; i++) {
        const age = i / BARS; // 0 = just said, 1 = about to fade out
        const v = still ? level : history[(head - i + BARS) % BARS]!;
        const length = 2 + v * (size / 2 - innerRadius - 6);
        const a = -Math.PI / 2 + (i / BARS) * Math.PI * 2 + spin;
        const cos = Math.cos(a);
        const sin = Math.sin(a);
        const r0 = innerRadius + 4;
        g.beginPath();
        g.moveTo(c + cos * r0, c + sin * r0);
        g.lineTo(c + cos * (r0 + length), c + sin * (r0 + length));
        g.strokeStyle = v > 0.55 ? deep : green;
        g.globalAlpha = still ? 0.85 : 0.95 - age * 0.8;
        g.lineWidth = 2.4 - age * 1.2;
        g.stroke();
      }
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
        let last = 0;
        const tick = (t: number) => {
          analyser.getByteFrequencyData(freq);
          const e = voiceEnergy(freq, from, to);
          level += (e - level) * (e > level ? 0.5 : 0.12);
          // About 40 steps a second: one lap of the ring is just under two seconds of speech.
          if (t - last > 25) {
            history[head] = level;
            head = (head + 1) % BARS;
            last = t;
          }
          draw(t);
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      } catch {
        draw(0); /* no mic permission: the recogniser shows its own message; keep the quiet ring */
      }
    })();
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((tr) => tr.stop());
      void ctx?.close();
      g.clearRect(0, 0, size, size);
    };
  }, [active, size, innerRadius]);
  return <canvas ref={canvasRef} className="voice-halo" width={size} height={size} style={{ width: size, height: size }} aria-hidden />;
}
