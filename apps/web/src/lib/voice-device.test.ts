import { describe, expect, it } from "vitest";
import { brokenRecogniserError, deviceVoiceFor, speechChunks } from "./voice";

const voices = (...langs: string[]) => langs.map((lang, i) => ({ lang, name: `v${i}` }));

describe("deviceVoiceFor", () => {
  it("reads Roman Hinglish with an Indian English voice, not a US one", () => {
    expect(deviceVoiceFor(voices("en-US", "en-IN", "hi-IN"), "Aapki dukaan ka naam boliye", "hi-IN")).toEqual({ index: 1, lang: "en-IN" });
  });
  it("needs a Hindi voice for Devanagari", () => {
    expect(deviceVoiceFor(voices("en-US", "en-IN"), "नमस्ते जी", "hi-IN")).toBeNull();
    expect(deviceVoiceFor(voices("en-US", "hi-IN"), "नमस्ते जी", "hi-IN")).toEqual({ index: 1, lang: "hi-IN" });
  });
  it("stays silent for Hinglish when only a US voice exists, rather than speak gibberish", () => {
    expect(deviceVoiceFor(voices("en-US", "en-GB"), "Kya bechna hai is hafte?", "hi-IN")).toBeNull();
  });
  it("prefers a girl's voice in either language over a man's en-IN one, and allows male preference when requested", () => {
    const mac = [{ lang: "en-IN", name: "Rishi" }, { lang: "hi-IN", name: "Lekha" }];
    expect(deviceVoiceFor(mac, "Aapki dukaan ka naam boliye", "hi-IN")).toEqual({ index: 1, lang: "hi-IN" });
    expect(deviceVoiceFor(mac, "Which shop is yours?", "en-IN")).toEqual({ index: 1, lang: "hi-IN" });
    expect(deviceVoiceFor(mac, "Aapki dukaan ka naam boliye", "hi-IN", false)).toEqual({ index: 0, lang: "en-IN" });
  });
  it("reads plain English in any English voice", () => {
    expect(deviceVoiceFor(voices("en-US"), "Which shop is yours?", "en-IN")).toEqual({ index: 0, lang: "en-IN" });
  });
});

describe("speechChunks", () => {
  it("splits on sentence ends, including the danda", () => {
    expect(speechChunks("Namaste ji. Main Scout hoon। Dukaan ka naam boliye?")).toEqual(["Namaste ji.", "Main Scout hoon।", "Dukaan ka naam boliye?"]);
  });
  it("breaks a long sentence at a comma or space under the limit", () => {
    const long = Array.from({ length: 60 }, (_, i) => `shabd${i},`).join(" ");
    const out = speechChunks(long, 100);
    expect(out.every((c) => c.length <= 100)).toBe(true);
    expect(out.join(" ").replace(/\s+/g, " ")).toBe(long);
  });
});

describe("brokenRecogniserError", () => {
  it("treats network and blocked service as a broken recogniser, silence as not", () => {
    expect(brokenRecogniserError("network")).toBe(true);
    expect(brokenRecogniserError("service-not-allowed")).toBe(true);
    expect(brokenRecogniserError("no-speech")).toBe(false);
    expect(brokenRecogniserError("not-allowed")).toBe(false);
  });
});
