import type { Storyboard, StoryShot } from "@scout/contracts";
import { CASTING_LINE } from "./craft.js";

/**
 * Reel planning: the part of a reel that decides whether anyone watches past the first second.
 *
 *  1. Hooks. A short catalogue of opening patterns that hold up in short-form research (see
 *     docs/architecture/reel-playbook.md), picked from what the storyboard can actually prove. A hook that
 *     needs a number is only used when a verified claim carries one.
 *  2. Beat-synced cuts. A music bed has a beat grid; cuts land on beats, the hook ends on the first
 *     bar line, and the proof shot opens on the drop. Voice-over still decides the minimum length
 *     of every shot, so nothing is cut mid-sentence.
 *  3. Prompts. One prompt for the music (tempo, structure, timestamps, instrumentation) and one per
 *     shot for a video model, in camera language, with the brand rules (no invented text or logos).
 *
 * Everything here is pure: no network, no clock. Providers live in media.ts; assembly in the API.
 */

/* ------------------------------------------------------------------ hooks */

export type HookKind = "doubt" | "price" | "proof_first" | "pov" | "before_after";

export interface HookSpec {
  kind: HookKind;
  name: string;
  /** What must be on screen in the very first frame. */
  firstFrame: string;
  /** The longest the hook may run before the first cut, in seconds. */
  maxSeconds: number;
  why: string;
}

export const HOOKS: Record<HookKind, HookSpec> = {
  doubt: {
    kind: "doubt",
    name: "Say the buyer's doubt out loud",
    firstFrame: "The objection itself as on-screen text, over the product mid-action. No logo, no intro.",
    maxSeconds: 2.5,
    why: "Opens on a question the viewer already has, in a real customer's words; the reel then answers it with proof.",
  },
  price: {
    kind: "price",
    name: "Lead with the verified price",
    firstFrame: "The price, large, next to the product in hand.",
    maxSeconds: 2,
    why: "A concrete number reads in under a second and filters for buyers in budget.",
  },
  proof_first: {
    kind: "proof_first",
    name: "Show the result first",
    firstFrame: "The finished result or the proof moment, before any context.",
    maxSeconds: 2.5,
    why: "Payoff-first openings remove the wait; context follows once the viewer has stopped.",
  },
  pov: {
    kind: "pov",
    name: "POV, mid-action",
    firstFrame: "A first-person view already in motion: hands working, the product being used.",
    maxSeconds: 3,
    why: "Movement in frame one and a human point of view beat a static title card.",
  },
  before_after: {
    kind: "before_after",
    name: "Before and after in one frame",
    firstFrame: "A split frame: the problem on one side, the result on the other.",
    maxSeconds: 2.5,
    why: "The contrast is the message; it reads with the sound off.",
  },
};

export interface HookChoice {
  spec: HookSpec;
  /** On-screen text for the first frame: at most 7 words, taken from a verified claim when there is one. */
  overlay: string;
  /** The claim the overlay rests on, when it states a fact. */
  basis?: { text: string; quote: string };
}

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean);
const clip = (s: string, n = 7) => {
  const w = words(s.replace(/[“”"]/g, ""));
  return w.length <= n ? w.join(" ") : `${w.slice(0, n).join(" ")}…`;
};
const DOUBT = /\?|\b(really|even|fake|real|actually|worth|why|kya|sach)\b|क्या|असली/i;
const RUPEE = /₹\s?\d[\d,]*/;

/** Picks the opening from what the storyboard can prove. Facts on screen only come from verified claims. */
export function pickHook(board: Pick<Storyboard, "shots" | "title">): HookChoice {
  const claims = board.shots.flatMap((s) => s.claims ?? []);
  const doubt = claims.find((c) => DOUBT.test(c.quote));
  if (doubt) return { spec: HOOKS.doubt, overlay: `“${clip(doubt.quote)}”`, basis: { text: doubt.text, quote: doubt.quote } };
  const priced = claims.find((c) => RUPEE.test(c.quote) || RUPEE.test(c.text));
  if (priced) {
    const price = (RUPEE.exec(priced.quote) ?? RUPEE.exec(priced.text))![0];
    return { spec: HOOKS.price, overlay: clip(`${price}. ${priced.text}`), basis: { text: priced.text, quote: priced.quote } };
  }
  const proof = board.shots.find((s) => s.beat === "proof" && s.claims?.length);
  if (proof) return { spec: HOOKS.proof_first, overlay: clip(proof.onScreenText || proof.claims[0]!.text), basis: { text: proof.claims[0]!.text, quote: proof.claims[0]!.quote } };
  const first = board.shots[0];
  return { spec: HOOKS.pov, overlay: clip(first?.onScreenText || board.title) };
}

/* ------------------------------------------------------------------ beats */

export interface BeatGrid {
  bpm: number;
  /** Time of the first beat, in seconds. */
  offset: number;
  beatsPerBar: number;
  /** Length of the track, in seconds. */
  duration: number;
  /** Where the energy lands (the drop), if known. */
  drop?: number;
}

export const beatTimes = (g: BeatGrid) => {
  const out: number[] = [];
  const step = 60 / g.bpm;
  for (let t = g.offset; t <= g.duration + 1e-6; t += step) out.push(Math.round(t * 1000) / 1000);
  return out;
};

/** A grid for a track generated at a requested tempo (the prompt sets the BPM and the drop). */
export function gridFromBpm(bpm: number, duration: number, o: { offset?: number; beatsPerBar?: number; dropBar?: number } = {}): BeatGrid {
  const beatsPerBar = o.beatsPerBar ?? 4;
  const offset = o.offset ?? 0;
  const drop = o.dropBar === undefined ? undefined : offset + (o.dropBar * beatsPerBar * 60) / bpm;
  return { bpm, offset, beatsPerBar, duration, drop };
}

export interface Cut {
  n: number;
  from: number;
  to: number;
}

/**
 * Lays shots on the grid. Each shot gets at least `need` seconds (its voice-over plus a breath).
 * The hook ends on the first bar line it can, but no later than its hook limit unless the voice-over
 * needs longer; every other cut snaps forward to the next beat (to a bar line when one is within half
 * a beat); the proof shot is pushed to start on the drop when the drop is ahead; the last shot runs to
 * a bar line and the whole reel stays within [min, max] seconds.
 */
export function planCuts(shots: Array<{ n: number; beat: StoryShot["beat"]; need: number }>, grid: BeatGrid, o: { hookMax?: number; min?: number; max?: number } = {}): Cut[] {
  const min = o.min ?? 30, max = o.max ?? 44, hookMax = o.hookMax ?? 3;
  const beat = 60 / grid.bpm, bar = beat * grid.beatsPerBar;
  const nextBeat = (t: number) => grid.offset + Math.ceil((t - grid.offset - 1e-6) / beat) * beat;
  const nextBar = (t: number) => grid.offset + Math.ceil((t - grid.offset - 1e-6) / bar) * bar;
  const snap = (t: number) => {
    const b = nextBeat(t), B = nextBar(t);
    return B - b <= beat / 2 + 1e-6 ? B : b;
  };
  const cuts: Cut[] = [];
  let t = 0;
  shots.forEach((s, i) => {
    let from = t;
    if (s.beat === "proof" && grid.drop !== undefined && grid.drop > from && grid.drop - from < bar * 2 + 1e-6 && cuts.length) {
      // stretch the previous shot so the proof lands on the drop
      cuts[cuts.length - 1]!.to = grid.drop;
      from = grid.drop;
    }
    let to: number;
    if (i === 0 && s.beat === "hook") {
      const bar1 = nextBar(Math.max(s.need, 1));
      to = bar1 <= Math.max(hookMax, s.need) + 1e-6 ? bar1 : snap(Math.max(s.need, 1));
    } else to = snap(from + s.need);
    cuts.push({ n: s.n, from: round(from), to: round(to) });
    t = to;
  });
  const last = cuts[cuts.length - 1];
  if (last) {
    let end = Math.max(last.to, min);
    end = nextBar(end);
    if (end > max) end = Math.max(last.to, Math.min(max, nextBeat(Math.max(last.to, min))));
    if (end > max + 1e-6) throw new Error(`The shots need ${round(last.to)} seconds on the beat; shorten the storyboard to fit ${max}.`);
    last.to = round(end);
  }
  return cuts.map((c) => ({ ...c, from: round(c.from), to: round(c.to) }));
}
const round = (x: number) => Math.round(x * 1000) / 1000;

/**
 * Finds the tempo and the beat phase of a mono signal: an onset-strength envelope (positive energy
 * flux per 512-sample hop), its autocorrelation over 70–180 BPM for the tempo, then the comb phase
 * with the most onset energy. Good enough for music beds with a clear pulse; not a DJ tool.
 */
export function detectBeats(samples: Float32Array, sampleRate: number, beatsPerBar = 4): BeatGrid {
  const hop = 512, frame = 1024;
  const n = Math.max(0, Math.floor((samples.length - frame) / hop));
  const env = new Float32Array(n);
  let prev = 0;
  for (let i = 0; i < n; i++) {
    let e = 0;
    for (let j = 0; j < frame; j++) {
      const v = samples[i * hop + j]!;
      e += v * v;
    }
    e = Math.log1p(e);
    env[i] = Math.max(0, e - prev);
    prev = e;
  }
  const fps = sampleRate / hop;
  const lagFor = (bpm: number) => (60 / bpm) * fps;
  const score = (bpm: number) => {
    const lag = lagFor(bpm);
    let s = 0;
    for (let i = 0; i + lag * 2 < n; i++) {
      const a = env[i]!;
      s += a * interp(env, i + lag) + 0.5 * a * interp(env, i + lag * 2);
    }
    return s * (1 + 0.15 * Math.exp(-((bpm - 110) ** 2) / (2 * 30 ** 2))); // a gentle prior toward common tempos
  };
  let best = 0, bestBpm = 120;
  for (let bpm = 70; bpm <= 180; bpm += 0.5) {
    const s = score(bpm);
    if (s > best) (best = s), (bestBpm = bpm);
  }
  // refine: a comb across the whole track is only as good as its period
  const comb = (lag: number) => {
    let top = 0;
    for (let ph = 0; ph < lag; ph += 0.25) {
      let s = 0;
      for (let t = ph; t < n; t += lag) s += interp(env, t);
      top = Math.max(top, s);
    }
    return top;
  };
  let bestComb = -1;
  for (let bpm = bestBpm - 1; bpm <= bestBpm + 1 + 1e-9; bpm += 0.05) {
    const c = comb(lagFor(bpm));
    if (c > bestComb) (bestComb = c), (bestBpm = bpm);
  }
  const bestLag = lagFor(bestBpm);
  let bestPhase = 0, bestScore = -1;
  for (let ph = 0; ph < bestLag; ph += 0.5) {
    let s = 0;
    for (let t = ph; t < n; t += bestLag) s += interp(env, t);
    if (s > bestScore) (bestScore = s), (bestPhase = ph);
  }
  const bpm = Math.round(bestBpm * 10) / 10;
  // an onset shows in the first analysis frame that reaches it, about one frame less half a hop early
  const latency = (frame - hop / 2) / sampleRate;
  const period = 60 / bpm;
  const offset = (((bestPhase / fps + latency) % period) + period) % period;
  return { bpm, offset: round(offset), beatsPerBar, duration: round(samples.length / sampleRate) };
}
function interp(a: Float32Array, x: number) {
  const i = Math.floor(x), f = x - i;
  return (a[i] ?? 0) * (1 - f) + (a[i + 1] ?? 0) * f;
}

/* ------------------------------------------------------------------ prompts */

export interface MusicBrief {
  prompt: string;
  bpm: number;
  /** Bar on which the drop is asked for. */
  dropBar: number;
  seconds: number;
}

/**
 * A prompt for an instrumental bed with the structure written as timestamps, so the cut plan and the
 * music agree before either exists. The voice-over carries the words; the music never sings.
 */
export function musicBrief(board: Pick<Storyboard, "language" | "shots" | "title">, o: { bpm?: number; seconds?: number; mood?: string } = {}): MusicBrief {
  const bpm = o.bpm ?? 104, seconds = o.seconds ?? 30;
  const bar = (4 * 60) / bpm;
  const proofAt = board.shots.findIndex((s) => s.beat === "proof");
  const dropBar = Math.max(2, Math.min(5, proofAt > 0 ? proofAt + 1 : 3));
  const ts = (x: number) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, "0")}`;
  const drop = dropBar * bar;
  const mood = o.mood ?? "warm, confident, modern Indian";
  const prompt = [
    `Instrumental only, no vocals. A ${seconds}-second bed for a vertical product reel, ${bpm} BPM, 4/4, ${mood}.`,
    "Instrumentation: tight kick and clap, dholak or tabla groove, plucked sitar or santoor motif, warm sub bass. Leave the 1–4 kHz range open for a voice-over.",
    `[${ts(0)} - ${ts(bar)}] Hook: start on a hard downbeat, no fade-in, a single memorable motif.`,
    `[${ts(bar)} - ${ts(drop)}] Build: percussion thins out, riser into the drop.`,
    `[${ts(drop)} - ${ts(seconds - bar)}] Drop: full groove, the motif returns, energy high but not busy.`,
    `[${ts(seconds - bar)} - ${ts(seconds)}] Tag: a clean two-beat ending that can be cut on the last bar.`,
  ].join("\n");
  return { prompt, bpm, dropBar, seconds };
}

/** A shot prompt for a video model in camera language, with the hook's first-frame rule on shot 1. */
export function shotPrompt(shot: Pick<StoryShot, "n" | "beat" | "visual" | "seconds">, hook?: HookChoice): string {
  const camera: Record<StoryShot["beat"], string> = {
    hook: "Handheld, already moving in the first frame, a fast push-in, 35mm, shallow depth of field.",
    problem: "Static medium shot, natural window light, slight handheld breathing.",
    product: "Slow orbit around the product, 50mm macro detail, soft key light, crisp texture.",
    proof: "Locked-off close-up of the proof moment, high shutter, every detail sharp.",
    offer: "Clean hero shot, product centred, gentle dolly-in, soft shadows.",
    cta: "Hands handing the product toward camera, a smile, ends on a still frame.",
  };
  return [
    "Vertical 9:16, photoreal, shot on a modern phone with cinematic colour. One continuous shot, no cuts.",
    shot.n === 1 && hook ? `First frame: ${hook.spec.firstFrame}` : "",
    camera[shot.beat],
    `Scene: ${shot.visual}`,
    CASTING_LINE,
    "Believable hands.",
    "No on-screen text, no logos, no brand names, no watermarks; captions are added later. Ambient sound only, no music, no speech.",
  ]
    .filter(Boolean)
    .join("\n");
}
