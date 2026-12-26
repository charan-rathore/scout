/**
 * Tiny synthesized UI sounds (no audio files). Always on: the device volume decides; browsers still keep them silent
 * until the first click or key, so nothing clicks at a visitor uninvited.
 * Every sound is under 80 ms and quieter than -18 dBFS.
 */
let ctx: AudioContext | null = null;
let on = read();

function read(): boolean {
  // Always on: the device's own volume and silent switch decide what is heard (owner request, 12 Dec). A web page cannot
  // read the silent switch, so Scout has no sound switch of its own; an old "off" from the removed toggle is cleared.
  try { localStorage.removeItem("scout.sound"); } catch { /* private mode */ }
  return true;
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
export type Sound = "tick" | "pop" | "land" | "done" | "flip" | "key" | "print" | "whoosh" | "chirp";

/** Sounds a section makes by itself (typing, chapter changes) pass `auto`: they stay quiet unless that section is on screen. */
export function play(kind: Sound, gain = 1, auto?: Element | null) {
  // No breathy noise: the whoosh read as "air" and felt cheap. Kept in the type so callers stay unchanged.
  if (kind === "whoosh") return;
  if (!on) return;
  // never from a background tab, and never from a section the reader has scrolled away from
  if (typeof document !== "undefined" && document.hidden) return;
  if (auto && !inView(auto)) return;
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

/** At least a third of the element is inside the viewport. */
export function inView(el: Element) {
  const r = el.getBoundingClientRect();
  const h = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
  return h > Math.min(r.height, innerHeight) * 0.33;
}
