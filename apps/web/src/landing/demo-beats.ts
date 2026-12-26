/**
 * The hero demo's clock (Figma 19:1400): where each beat starts, in ms of playing time.
 * Say it, heard, Scout checks, found, the reel arrives, then it holds: no loop, no timer.
 */
export const BEAT_AT = [0, 1600, 3800, 5800, 8000, 10500] as const;
export const HOLD = BEAT_AT.length - 1;
/** Her sentence is fully typed a moment before the first beat ends. */
const TYPE_MS = 1450;

export function demoFrame(elapsed: number, chars: number): { beat: number; typed: number } {
  let beat = 0;
  while (beat < HOLD && elapsed >= BEAT_AT[beat + 1]!) beat += 1;
  return { beat, typed: beat > 0 ? chars : Math.min(chars, Math.floor((elapsed / TYPE_MS) * chars)) };
}
