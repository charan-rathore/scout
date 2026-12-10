import { describe, expect, it } from "vitest";
import { isMapsLink, readHeard } from "./hero-talk";

describe("reading what the owner said in the hero", () => {
  it("keeps a spoken shop and area, minus 'meri dukaan ka naam ... hai'", () => {
    expect(readHeard("meri dukaan ka naam Ajanta Sweets Civil Lines Bareilly hai")).toEqual({ kind: "shop", query: "Ajanta Sweets Civil Lines Bareilly" });
    expect(readHeard("Karachi Bakery Banjara Hills Hyderabad")).toEqual({ kind: "shop", query: "Karachi Bakery Banjara Hills Hyderabad" });
    expect(readHeard("my shop is Anand Sweets in Jayanagar")).toEqual({ kind: "shop", query: "Anand Sweets in Jayanagar" });
    expect(readHeard("अजंता स्वीट्स सिविल लाइन्स बरेली")).toMatchObject({ kind: "shop" });
  });
  it("hears a request for help with the link, in Hinglish, Hindi and English", () => {
    for (const s of ["link kaise milega", "mujhe nahi pata link kahan hai", "how do I get the maps link", "लिंक कैसे मिलेगा"]) expect(readHeard(s)).toEqual({ kind: "help" });
  });
  it("asks again for filler or one word", () => {
    for (const s of ["haan", "ok", "hmm", "Ajanta"]) expect(readHeard(s).kind).toBe("short");
    expect(readHeard("  ").kind).toBe("empty");
  });
  it("recognises Maps links", () => {
    expect(isMapsLink("https://maps.app.goo.gl/vsKyVYEAn8jbN66p7")).toBe(true);
    expect(isMapsLink("https://www.google.com/maps/place/Vidyarthi+Bhavan")).toBe(true);
    expect(isMapsLink("ajantasweets.com")).toBe(false);
  });
});
