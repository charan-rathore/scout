import { describe, expect, it } from "vitest";
import { mapEmbedUrl, searchableQuery } from "./LiveMap";

describe("LiveMap", () => {
  it("searches by name and area, never by a pasted link", () => {
    expect(searchableQuery(" Ajanta Sweets, Civil Lines ")).toBe("Ajanta Sweets, Civil Lines");
    expect(searchableQuery("https://maps.app.goo.gl/abc")).toBe("");
  });
  it("builds Google's keyless embed at street zoom", () => {
    expect(mapEmbedUrl("Ajanta Sweets, Bareilly")).toBe("https://maps.google.com/maps?q=Ajanta%20Sweets%2C%20Bareilly&z=16&output=embed");
  });
});
