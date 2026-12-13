import { describe, expect, it } from "vitest";
import { findingSource, sourceNames, sourcesOf } from "../src/app/finding-source";

const ev = (url: string, platform?: string) => ({ url, attributes: platform ? { platform } : {} });

describe("findingSource", () => {
  it("names the source a finding was read from, and the place inside it", () => {
    expect(findingSource(ev("https://www.reddit.com/r/jaipur/comments/1", "r/jaipur"))).toEqual({ mark: "reddit", name: "Reddit", where: "r/jaipur" });
    expect(findingSource(ev("https://www.facebook.com/ads/library/?id=9", "Instagram"))).toEqual({ mark: "meta", name: "Meta Ad Library", where: "Instagram" });
    expect(findingSource(ev("https://www.facebook.com/ads/library/?id=9", "Meta"))).toEqual({ mark: "meta", name: "Meta Ad Library" });
    expect(findingSource(ev("https://trends.google.com/trends/explore?q=x", "Google Trends"))).toEqual({ mark: "trends", name: "Google Trends" });
  });

  it("draws a bag for shops and writes the shop's own name", () => {
    expect(findingSource(ev("https://www.amazon.in/dp/B0", "Amazon India"))).toEqual({ mark: "shop", name: "Amazon India" });
    expect(findingSource(ev("https://www.flipkart.com/p/x", "Listing"))).toEqual({ mark: "shop", name: "Flipkart" });
  });

  it("never claims a brand for a page it does not know", () => {
    expect(findingSource(ev("https://hindu-blog.com/diwali"))).toEqual({ mark: "web", name: "hindu-blog.com" });
    expect(findingSource(ev("not a url"))).toEqual({ mark: "web", name: "The web" });
  });
});

describe("sourcesOf", () => {
  it("lists each source once, the most used first", () => {
    const s = sourcesOf([ev("https://youtube.com/watch?v=1"), ev("https://reddit.com/r/a", "r/a"), ev("https://reddit.com/r/b", "r/b")]);
    expect(s.map((x) => x.name)).toEqual(["Reddit", "YouTube"]);
    expect(sourceNames(s)).toBe("Reddit and YouTube");
  });
});

describe("replay samples", () => {
  it("name the source each sample stands in for, marked as a sample, never the made-up host", () => {
    expect(findingSource(ev("https://fixtures.scout.invalid/ads/kesari-skin", "Instagram"))).toEqual({ mark: "meta", name: "Meta Ad Library (sample)", where: "Instagram" });
    expect(findingSource(ev("https://fixtures.scout.invalid/posts/1", "r/IndianSkincareAddicts"))).toEqual({ mark: "reddit", name: "Reddit (sample)", where: "r/IndianSkincareAddicts" });
    expect(findingSource(ev("https://fixtures.scout.invalid/listings/sunveil", "Listing"))).toEqual({ mark: "shop", name: "Shop listing (sample)" });
    expect(findingSource(ev("https://fixtures.scout.invalid/other/x")).name).toBe("Sample data");
  });
});
