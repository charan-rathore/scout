import { describe, expect, it } from "vitest";
import { businessHref, dataUrlBytes, feedHref, initialOf, readFeedLocation, readHandle, seconds } from "../src/lib/feed";

const post = `post_${"a1".repeat(10)}`;

describe("feed addresses (FEED-03)", () => {
  it("builds the business page and feed links", () => {
    expect(businessHref("masala-co-cafe")).toBe("/b/masala-co-cafe");
    expect(feedHref()).toBe("/feed");
    expect(feedHref({ handle: "masala-co-cafe" })).toBe("/feed?b=masala-co-cafe");
    expect(feedHref({ handle: "masala-co-cafe", post })).toBe(`/feed?b=masala-co-cafe&post=${post}`);
  });

  it("reads only a real handle and a real post id from the feed address", () => {
    expect(readFeedLocation(`?b=masala-co-cafe&post=${post}`)).toEqual({ handle: "masala-co-cafe", post });
    expect(readFeedLocation("?b=Not%20A%20Handle&post=nope")).toEqual({});
    expect(readFeedLocation("?b=../../etc&post=post_x")).toEqual({});
    expect(readFeedLocation("")).toEqual({});
  });

  it("reads the handle from a business page address", () => {
    expect(readHandle("/b/masala-co-cafe")).toBe("masala-co-cafe");
    expect(readHandle("/b/masala-co-cafe/")).toBe("masala-co-cafe");
    for (const bad of ["/b/", "/b/ab", "/b/Masala", "/b/a/b", "/feed", "/b/-abc"]) expect(readHandle(bad), bad).toBeUndefined();
  });

  it("shows a name's first letter or digit, in any script, for a business with no logo", () => {
    expect(initialOf("masala & co")).toBe("M");
    expect(initialOf("  3 Brothers Bakery")).toBe("3");
    expect(initialOf("चाय पॉइंट")).toBe("च");
    expect(initialOf("!!!")).toBe("S");
  });

  it("labels a reel's length and counts a data URL's bytes", () => {
    expect(seconds(31.5)).toBe("32 s");
    expect(seconds(undefined)).toBe("");
    expect(dataUrlBytes(`data:image/png;base64,${Buffer.alloc(300).toString("base64")}`)).toBe(300);
  });
});
