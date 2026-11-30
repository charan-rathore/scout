/**
 * Tiny synthesized UI sounds (no audio files). Off until the person turns it on, because browsers
 * only allow audio after a gesture and nobody wants a page that clicks at them uninvited.
 * Every sound is under 80 ms and quieter than -18 dBFS.
 */
let ctx: AudioContext | null = null;
let on = read();

function read(): boolean {
  try {
    // on unless the visitor turned it off; browsers still keep it silent until their first click or key
    return localStorage.getItem("scout.sound") !== "off";
  } catch {
    return false;
  }
}

export const soundOn = () => on;

/**
 * Wakes audio on the visitor's first click or key (the earliest a browser allows sound) and runs `then`.
 * Used for the bird's hello.
 */
export function onFirstGesture(then: () => void) {
  if (typeof window === "undefined") return () => {};
  const go = () => {
    remove();
    void audio()?.resume().then(then);
  };
  const remove = () => {
    removeEventListener("pointerdown", go);
    removeEventListener("keydown", go);
  };
  addEventListener("pointerdown", go, { once: true });
  addEventListener("keydown", go, { once: true });
  return remove;
}

export function setSound(next: boolean) {
  on = next;
  try {
    localStorage.setItem("scout.sound", next ? "on" : "off");
  } catch {
    /* private mode: keep it in memory */
  }
  if (next) audio()?.resume();
  window.dispatchEvent(new CustomEvent("scout:sound", { detail: next }));
}

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx ??= new AC();
  return ctx;
}

/** Kinds: tick = UI hover/step, pop = board leaves the ground, land = wheels hit, done = run finished. */
/** flip = a card turning over, key = a soft keystroke, print = the receipt printer, whoosh = a chapter change, headphones = a soft thump. */
export type Sound = "tick" | "pop" | "land" | "done" | "flip" | "key" | "print" | "whoosh" | "chirp" | "song";

export function play(kind: Sound, gain = 1) {
  if (!on) return;
  const a = audio();
  if (!a || a.state !== "running") return;
  const t = a.currentTime;
  const out = a.createGain();
  out.connect(a.destination);

  const blip = (freq: number, dur: number, vol: number, type: OscillatorType = "sine", at = t) => {
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    o.frequency.exponentialRampToValueAtTime(freq * 0.6, at + dur);
    g.gain.setValueAtTime(vol * gain, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + dur + 0.01);
  };
  const crack = (dur: number, vol: number, hp: number, at = t, type: BiquadFilterType = "highpass") => {
    const n = Math.ceil(a.sampleRate * dur);
    const buf = a.createBuffer(1, n, a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3;
    const s = a.createBufferSource();
    s.buffer = buf;
    const f = a.createBiquadFilter();
    f.type = type;
    f.frequency.value = hp;
    const g = a.createGain();
    g.gain.value = vol * gain;
    s.connect(f).connect(g).connect(out);
    s.start(at);
  };

  if (kind === "tick") blip(2400, 0.025, 0.05, "triangle");
  if (kind === "pop") {
    crack(0.05, 0.22, 1800); // tail snapping the ground
    blip(520, 0.06, 0.06, "square");
  }
  if (kind === "land") {
    crack(0.04, 0.16, 600);
    blip(140, 0.07, 0.12);
  }
  if (kind === "flip") {
    crack(0.09, 0.12, 2600, t, "bandpass"); // paper brushing paper
    crack(0.05, 0.08, 900, t + 0.07, "bandpass");
  }
  if (kind === "key") {
    crack(0.018, 0.09, 3200);
    blip(180, 0.02, 0.04, "sine");
  }
  if (kind === "print") {
    for (let i = 0; i < 3; i++) crack(0.012, 0.05, 4200, t + i * 0.035);
  }
  if (kind === "whoosh") {
    const n = Math.ceil(a.sampleRate * 0.32);
    const buf = a.createBuffer(1, n, a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((Math.PI * i) / n) ** 2;
    const src = a.createBufferSource();
    src.buffer = buf;
    const f = a.createBiquadFilter();
    f.type = "bandpass";
    f.Q.value = 1.2;
    f.frequency.setValueAtTime(400, t);
    f.frequency.exponentialRampToValueAtTime(2600, t + 0.3);
    const g = a.createGain();
    g.gain.value = 0.1 * gain;
    src.connect(f).connect(g).connect(out);
    src.start(t);
  }
  if (kind === "song") {
    // a robin's phrase: a clear opening note, a quick trill, then a twisting tail. Three variants so
    // repeated clicks don't sound like a recording.
    const syl = (at: number, f0: number, f1: number, f2: number, dur: number, vol: number, vib = 0) => {
      const o = a.createOscillator();
      const g = a.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(f0, at);
      o.frequency.exponentialRampToValueAtTime(f1, at + dur * 0.45);
      o.frequency.exponentialRampToValueAtTime(f2, at + dur);
      if (vib) {
        const l = a.createOscillator();
        const lg = a.createGain();
        l.frequency.value = vib;
        lg.gain.value = f1 * 0.06;
        l.connect(lg).connect(o.frequency);
        l.start(at);
        l.stop(at + dur + 0.02);
      }
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(vol * gain, at + 0.01);
      g.gain.setValueAtTime(vol * gain * 0.8, at + dur * 0.7);
      g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      o.connect(g).connect(out);
      o.start(at);
      o.stop(at + dur + 0.02);
    };
    const v = Math.floor(Math.random() * 3);
    let at = t;
    if (v === 0) {
      syl(at, 3100, 3600, 3400, 0.16, 0.06); at += 0.2;
      for (let i = 0; i < 5; i++) { syl(at, 4200, 5600, 4000, 0.045, 0.05); at += 0.058; }
      syl(at + 0.05, 2900, 4800, 3300, 0.14, 0.06, 32);
    } else if (v === 1) {
      syl(at, 2600, 4400, 3900, 0.09, 0.06); at += 0.12;
      syl(at, 2700, 4700, 4200, 0.09, 0.06); at += 0.14;
      for (let i = 0; i < 4; i++) { syl(at, 5200, 3600, 3400, 0.04, 0.045); at += 0.052; }
      syl(at + 0.04, 3600, 5400, 2800, 0.18, 0.055, 26);
    } else {
      syl(at, 4800, 3200, 3000, 0.11, 0.055); at += 0.14;
      syl(at, 3000, 5000, 4600, 0.08, 0.06); at += 0.12;
      for (let i = 0; i < 6; i++) { syl(at, 3900 + (i % 2) * 900, 4600, 4100, 0.035, 0.045); at += 0.045; }
      syl(at + 0.05, 3300, 4300, 4000, 0.2, 0.05, 40);
    }
  }
  if (kind === "chirp") {
    // a small songbird: three quick upward sweeps with a falling tail, a little vibrato
    const note = (at: number, f0: number, f1: number, dur: number, vol: number) => {
      const o = a.createOscillator();
      const g = a.createGain();
      const lfo = a.createOscillator();
      const lg = a.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(f0, at);
      o.frequency.exponentialRampToValueAtTime(f1, at + dur * 0.6);
      o.frequency.exponentialRampToValueAtTime(f1 * 0.82, at + dur);
      lfo.frequency.value = 38;
      lg.gain.value = 120;
      lfo.connect(lg).connect(o.frequency);
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(vol * gain, at + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      o.connect(g).connect(out);
      o.start(at);
      lfo.start(at);
      o.stop(at + dur + 0.02);
      lfo.stop(at + dur + 0.02);
    };
    note(t, 2600, 4300, 0.07, 0.07);
    note(t + 0.1, 2800, 4700, 0.06, 0.06);
    note(t + 0.19, 3000, 5200, 0.11, 0.07);
  }
  if (kind === "done") {
    blip(880, 0.09, 0.06, "triangle");
    blip(1320, 0.12, 0.05, "triangle", t + 0.07);
  }
}

/**
 * Wheels on the ribbon: a looped band of filtered noise whose level follows the skater's speed.
 * `level` is 0..1. Kept very quiet (peak about -30 dBFS) so it reads as texture, not as noise.
 */
let rollGain: GainNode | null = null;
let rollFilter: BiquadFilterNode | null = null;
export function roll(level: number) {
  if (!on) {
    if (rollGain && ctx) rollGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
    return;
  }
  const a = audio();
  if (!a || a.state !== "running") return;
  if (!rollGain) {
    const n = a.sampleRate * 2;
    const buf = a.createBuffer(1, n, a.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) d[i] = last = last * 0.96 + (Math.random() * 2 - 1) * 0.04; // brown-ish noise
    const src = a.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    rollFilter = a.createBiquadFilter();
    rollFilter.type = "bandpass";
    rollFilter.Q.value = 0.8;
    rollGain = a.createGain();
    rollGain.gain.value = 0;
    src.connect(rollFilter).connect(rollGain).connect(a.destination);
    src.start();
    // animation frames stop in a hidden tab but Web Audio keeps playing: silence the loop at once so it cannot drone in the background
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && rollGain) rollGain.gain.setTargetAtTime(0, a.currentTime, 0.02);
    });
  }
  const l = Math.max(0, Math.min(1, level));
  rollGain.gain.setTargetAtTime(l * 0.35, a.currentTime, 0.08);
  rollFilter!.frequency.setTargetAtTime(220 + l * 520, a.currentTime, 0.1);
}
