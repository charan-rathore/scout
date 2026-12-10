import { useEffect, type RefObject } from "react";

/**
 * While `active`, listen to the microphone and paint how the voice flows onto `ref`: `--level` (0..1, loudness) and
 * `--b0`..`--b{bars-1}` (0..1, energy in speech bands from low to high, mirrored so the middle bars move most). It writes
 * CSS variables every frame and never re-renders React. It opens its own stream, so it works with either recogniser.
 */
export function useMicLevel(active: boolean, ref: RefObject<HTMLElement | null>, bars = 9) {
  useEffect(() => {
    const el = ref.current;
    if (!active || !el || !navigator.mediaDevices?.getUserMedia) return;
    let stopped = false;
    let raf = 0;
    let stream: MediaStream | undefined;
    let ctx: AudioContext | undefined;
    const smooth = new Array<number>(bars).fill(0);
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        if (stopped) return stream.getTracks().forEach((t) => t.stop());
        ctx = new AudioContext();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        analyser.smoothingTimeConstant = 0.6;
        ctx.createMediaStreamSource(stream).connect(analyser);
        const freq = new Uint8Array(analyser.frequencyBinCount);
        const wave = new Uint8Array(analyser.fftSize);
        const hzPerBin = ctx.sampleRate / analyser.fftSize;
        // Speech lives between about 120 Hz and 4 kHz: split it into half as many log-spaced bands, then mirror.
        const half = Math.ceil(bars / 2);
        const edges = Array.from({ length: half + 1 }, (_, i) => Math.round((120 * (4000 / 120) ** (i / half)) / hzPerBin));
        const tick = () => {
          analyser.getByteFrequencyData(freq);
          analyser.getByteTimeDomainData(wave);
          let sum = 0;
          for (const v of wave) sum += ((v - 128) / 128) ** 2;
          const level = Math.min(1, Math.sqrt(sum / wave.length) * 7);
          const band = edges.slice(0, half).map((from, i) => {
            const to = Math.max(from + 1, edges[i + 1]!);
            let peak = 0;
            for (let k = from; k < to; k++) peak = Math.max(peak, freq[k]!);
            return Math.max(0, (peak - 90) / 140);
          });
          for (let i = 0; i < bars; i++) {
            const fromMiddle = Math.abs(i - (bars - 1) / 2);
            const v = Math.min(1, band[Math.min(half - 1, Math.round(fromMiddle))]! * (1 - fromMiddle / bars) + level * 0.35);
            smooth[i] = smooth[i]! + (v - smooth[i]!) * (v > smooth[i]! ? 0.55 : 0.18); // fast attack, slow fall
            el.style.setProperty(`--b${i}`, smooth[i]!.toFixed(3));
          }
          el.style.setProperty("--level", level.toFixed(3));
          raf = requestAnimationFrame(tick);
        };
        tick();
      } catch {
        /* no mic permission yet: the recogniser shows its own error */
      }
    })();
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      void ctx?.close();
      for (let i = 0; i < bars; i++) el.style.removeProperty(`--b${i}`);
      el.style.setProperty("--level", "0");
    };
  }, [active, ref, bars]);
}
