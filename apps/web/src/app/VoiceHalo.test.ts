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
