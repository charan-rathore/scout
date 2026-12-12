import { describe, expect, it } from "vitest";
import { reasonSource, sourceOf } from "./sources";

describe("sourceOf", () => {
  it("reads the two link shapes a street report builds", () => {
    expect(sourceOf("https://www.google.com/maps/search/?api=1&query=x")).toBe("maps");
    expect(sourceOf("https://maps.google.com/?cid=1")).toBe("maps");
    expect(sourceOf("https://www.facebook.com/ads/library/?q=x")).toBe("meta");
  });

  it("tells a Facebook page from the Ad Library, and knows the listing sites", () => {
    expect(sourceOf("https://www.facebook.com/somecafe")).toBe("facebook");
    expect(sourceOf("https://www.zomato.com/ncr/x")).toBe("zomato");
    expect(sourceOf("https://old.reddit.com/r/delhi")).toBe("reddit");
  });

  it("does not credit a look-alike or a plain Google page", () => {
    expect(sourceOf("https://notzomato.com/x")).toBe("web");
    expect(sourceOf("https://www.google.com/search?q=x")).toBe("web");
    expect(sourceOf("not a url")).toBe("web");
  });
});

describe("reasonSource", () => {
  const reason = { spoken: "", evidence: [] };

  it("never credits the owner's own words to Google", () => {
    expect(reasonSource({ ...reason, kind: "customers", text: 'You said: "bread"' }).name).toBe("Your words");
    expect(reasonSource({ ...reason, kind: "customers", text: "2 of 18 recent reviews mention it." }).name).toBe("Google reviews");
  });

  it("names the ad library for the street reason", () => {
    expect(reasonSource({ ...reason, kind: "street", text: "1 of 1 peers" })).toEqual({ mark: "meta", name: "Meta Ad Library" });
  });
});
