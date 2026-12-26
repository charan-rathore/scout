import { describe, expect, it } from "vitest";
import { failedBox, isMapsLink, linksFromText, roleFromSpeech } from "../src/lib/onboarding-intent";

describe("roleFromSpeech", () => {
  it("hears a business owner in English, Hinglish and Hindi", () => {
    expect(roleFromSpeech("I run a sweet shop in Lucknow")).toBe("business");
    expect(roleFromSpeech("meri apni bakery hai")).toBe("business");
    expect(roleFromSpeech("मेरी मिठाई की दुकान है")).toBe("business");
  });
  it("hears a marketer and an agency, and an agency wins over 'marketer'", () => {
    expect(roleFromSpeech("I'm a freelance marketer")).toBe("freelancer");
    expect(roleFromSpeech("I am a marketer at an agency with five clients")).toBe("agency");
    expect(roleFromSpeech("हम एक एजेंसी हैं")).toBe("agency");
  });
  it("returns null instead of guessing", () => {
    expect(roleFromSpeech("hello Scout")).toBeNull();
    expect(roleFromSpeech("   ")).toBeNull();
  });
});

describe("links in what the owner pasted or said", () => {
  it("separates the Maps link from the website", () => {
    expect(linksFromText("site is ajantasweets.com, and maps https://maps.app.goo.gl/AbC123.")).toEqual({ website: "ajantasweets.com", maps: "https://maps.app.goo.gl/AbC123" });
    expect(linksFromText("https://www.google.com/maps/place/Ajanta+Sweets/@26.8,80.9")).toEqual({ maps: "https://www.google.com/maps/place/Ajanta+Sweets/@26.8,80.9" });
    expect(linksFromText("maps.google.co.in?cid=1")).toEqual({ maps: "maps.google.co.in?cid=1" });
    expect(linksFromText("no links here")).toEqual({});
  });
  it("treats a Google app share link as the listing", () => {
    expect(linksFromText("Masala & Co https://share.google/AbC123")).toEqual({ maps: "https://share.google/AbC123" });
    expect(isMapsLink("share.google/AbC123")).toBe(true);
    expect(isMapsLink("https://share.google/")).toBe(false);
    expect(isMapsLink("https://share.google.evil.example/AbC123")).toBe(false);
  });
  it("only calls Google's own Maps hosts a Maps link", () => {
    expect(isMapsLink("maps.google.co.in/?cid=1")).toBe(true);
    expect(isMapsLink("https://maps.google.com/?place_id=ChIJabc")).toBe(true);
    expect(isMapsLink("https://maps.google.com/")).toBe(false);
    expect(isMapsLink("https://maps.google.com/search?q=maps")).toBe(false);
    expect(isMapsLink("https://goo.gl/maps/x")).toBe(true);
    expect(isMapsLink("https://goo.gl/other")).toBe(false);
    expect(isMapsLink("https://google.com.evil.example/maps")).toBe(false);
    expect(isMapsLink("https://www.google.com/search?q=maps")).toBe(false);
  });
});

describe("failedBox", () => {
  it("blames the only link filled in, whatever the error says", () => {
    expect(failedBox("Could not open that short link.", "https://a.example", "")).toBe("website");
    expect(failedBox("Scout could not read that page.", "", "maps.app.goo.gl/x")).toBe("maps");
    expect(failedBox("Anything", "", "")).toBeUndefined();
  });
  it("with both, goes by what the reader said", () => {
    for (const message of ["Could not open that short link.", "Could not read that Google Maps link.", "Google could not open that share link."]) {
      expect(failedBox(message, "https://a.example", "maps.app.goo.gl/x")).toBe("maps");
    }
    expect(failedBox("Scout could not read that page.", "https://a.example", "maps.app.goo.gl/x")).toBe("website");
  });
});
