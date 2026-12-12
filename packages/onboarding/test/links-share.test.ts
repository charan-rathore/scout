import { describe, expect, it } from "vitest";
import { cidFromFeatureId, parseLink } from "../src/links.js";

describe("Maps share links", () => {
  it("reads the name from ?q= on a desktop share link", () => {
    const l = parseLink("https://www.google.com/maps?mstk=AUtExfC3fyH_c19L3Qp1R&q=Asha+Tiffins,+Marathahalli&entry=ttu");
    expect(l).toMatchObject({ kind: "maps", name: "Asha Tiffins, Marathahalli" });
  });
  it("turns an ftid into the listing's cid", () => {
    expect(cidFromFeatureId("0x3bae13d5f5555555:0x10")).toBe("16");
    const l = parseLink("https://www.google.com/maps?ftid=0x3bae13d5f5555555:0xabc");
    expect(l).toMatchObject({ kind: "maps", cid: String(0xabc) });
  });
  it("finds the feature id inside a data= blob", () => {
    const l = parseLink("https://www.google.com/maps/@12.96,77.71,17z/data=!4m6!3m5!1s0x3bae13d5f5555555:0xff!8m2");
    expect(l).toMatchObject({ kind: "maps", cid: "255" });
  });
  it("reads /maps/search/<name>", () => {
    expect(parseLink("https://www.google.com/maps/search/Sharma+Kirana+Noida")).toMatchObject({ name: "Sharma Kirana Noida" });
  });
  it("ignores coordinates in q", () => {
    expect(parseLink("https://www.google.com/maps?q=12.96,77.71")).not.toHaveProperty("name");
  });
});

describe("where a Maps link points", () => {
  it("reads the pin from data=, else the map centre", () => {
    expect(parseLink("https://www.google.com/maps/place/Karachi+Bakery/@17.40,78.40,17z/data=!4m6!3m5!1s0x1:0x2!8m2!3d17.4126!4d78.4482")).toMatchObject({ at: { lat: 17.4126, lng: 78.4482 } });
    expect(parseLink("https://www.google.com/maps/place/Karachi+Bakery/@17.4126,78.4482,17z")).toMatchObject({ at: { lat: 17.4126, lng: 78.4482 } });
  });
});
