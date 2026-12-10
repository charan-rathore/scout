import { describe, expect, it } from "vitest";
import { voiceEnergy } from "./VoiceHalo";

describe("voice energy for the halo", () => {
  it("is zero for silence and rises with louder speech bands", () => {
    const quiet = new Uint8Array(64).fill(20);
    const speech = new Uint8Array(64).fill(20).fill(200, 4, 30);
    expect(voiceEnergy(quiet, 4, 30)).toBe(0);
    expect(voiceEnergy(speech, 4, 30)).toBeGreaterThan(0.6);
  });
  it("stays within 0..1 at full scale", () => {
    expect(voiceEnergy(new Uint8Array(64).fill(255), 0, 64)).toBe(1);
  });
});

import { ringRadius } from "./VoiceHalo";

describe("listening ring shape", () => {
  it("is nearly a circle in silence and swells evenly with the voice", () => {
    const at = (level: number) => Array.from({ length: 36 }, (_, i) => ringRadius((i / 36) * Math.PI * 2, 1000, 60, level));
    const spread = (rs: number[]) => Math.max(...rs) - Math.min(...rs);
    expect(spread(at(0))).toBeLessThan(0.01); // breathing moves the whole ring, not its shape
    expect(spread(at(1))).toBeGreaterThan(6);
    expect(Math.max(...at(1))).toBeLessThan(60 + 1 + 7); // never wider than base + breath + swell
  });
});
