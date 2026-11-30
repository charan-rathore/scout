import { describe, expect, it } from "vitest";
import { normaliseAds, normaliseDiscussions, normalisePrices, trimForFixture } from "../src/index.js";

const ctx = { provider: "x", endpoint: "e", mode: "replay" as const, retrievedAt: "2026-11-30T00:00:00Z" };
const same = (kind: "comparable_ads" | "consumer_discussions" | "price_check", body: unknown, topics: string[]) => {
  const n = { comparable_ads: normaliseAds, consumer_discussions: normaliseDiscussions, price_check: normalisePrices }[kind];
  const raw = n(body, ctx, topics);
  const trimmed = n(trimForFixture(kind, body), ctx, topics);
  expect(trimmed).toEqual(raw);
  return raw;
};

describe("trimForFixture keeps what the normalisers would have used", () => {
  const copy = "Tired of the white cast? Invisible in 10 seconds with our SPF 50 gel.";

  it("flat ad rows", () => {
    const ads = same("comparable_ads", { items: [{ id: "1", pageName: "Foxtale", sourceUrl: "https://www.facebook.com/ads/library/?id=1", title: "SPF", text: copy, platforms: ["FACEBOOK"], startDate: 1760000000, pageProfilePicture: "https://img/x.jpg" }] }, ["white cast"]);
    expect(ads).toHaveLength(1);
    expect(ads[0]!.attributes.matchedTopics).toEqual(["white cast"]);
  });

  it("Meta snapshot rows: page_name and body.text live under snapshot, the link is built from ad_archive_id", () => {
    const ads = same("comparable_ads", { data: [{ ad_archive_id: "555", start_date: 1760000000, snapshot: { page_name: "Minimalist", body: { text: copy } } }] }, ["white cast"]);
    expect(ads).toHaveLength(1);
    expect(ads[0]!.url).toContain("id=555");
    expect(ads[0]!.attributes.brand).toBe("Minimalist");
    expect(ads[0]!.snippet).toContain("white cast");
  });

  it("adArchiveID, page_name and a missing advertiser name", () => {
    same("comparable_ads", { ads: [{ adArchiveID: "77", page_name: "Dot & Key", text: copy }, { adArchiveID: "78", text: copy }] }, []);
  });

  it("the same alias precedence as the normaliser when several are present", () => {
    same("comparable_ads", { items: [{ id: "1", ad_archive_id: "2", pageName: "A", page_name: "B", text: "first", snapshot: { page_name: "C", body: { text: "second" } } }] }, []);
  });

  it("discussions and prices are unchanged by trimming", () => {
    same("consumer_discussions", { posts: [{ permalink: "/r/IndianSkincareAddicts/comments/a/b/", subreddit: "IndianSkincareAddicts", title: "white cast help", selftext: "any SPF that leaves no white cast?", ups: 10, num_comments: 4, created_utc: 1760000000, author: "someone" }] }, ["white cast"]);
    same("price_check", { rows: [{ asin: "B0X", title: "Minimalist SPF 50 50g", price: "₹399", rating: 4.2, reviews: 100, image: "https://img/y.jpg" }] }, []);
  });

  it("drops personal fields", () => {
    const t = JSON.stringify(trimForFixture("consumer_discussions", { posts: [{ permalink: "/r/a/comments/b/", subreddit: "a", selftext: "x", author: "someone", author_fullname: "t2_abc", thumbnail: "https://t" }] }));
    expect(t).not.toMatch(/someone|t2_abc|thumbnail/);
  });
});
