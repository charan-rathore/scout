import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { BusinessProfile } from "@scout/contracts";
import {
  LinkError,
  ONBOARDING_ESTIMATE_MICRO_USD,
  ToolError,
  buildProfile,
  createReplayTools,
  createTregTools,
  nameMatches,
  parseLink,
  quoteIndex,
  sameSite,
  resolveMapsShortLink,
  type ExtractionInput,
  type OnboardingFixture,
  type OnboardingTools,
  type ProfileModel,
} from "@scout/onboarding";

const fx: OnboardingFixture = JSON.parse(readFileSync(new URL("../fixtures/sample-business.json", import.meta.url), "utf8"));
const NOW = () => new Date("2026-11-30T05:00:00Z");

describe("parseLink: only public web links, and Maps links are recognised", () => {
  it("accepts a website with or without a scheme and normalises it", () => {
    expect(parseLink("masalaandco.example")).toEqual({ kind: "website", url: "https://masalaandco.example/" });
    expect(parseLink("http://www.toit.in/restaurant/#menu")).toEqual({ kind: "website", url: "https://www.toit.in/restaurant/" });
  });
  it("recognises Google Maps links and reads the place name, place id and cid", () => {
    const a = parseLink("https://www.google.com/maps/place/Toit+Brewpub/@12.97,77.64,17z/data=!4m6");
    expect(a).toMatchObject({ kind: "maps", short: false, name: "Toit Brewpub" });
    expect(parseLink("https://www.google.com/maps/place/Caf%C3%A9+Noir/?cid=6512482091477201989")).toMatchObject({ name: "Café Noir", cid: "6512482091477201989" });
    expect(parseLink("https://www.google.com/maps/search/?api=1&query=x&query_place_id=ChIJabc")).toMatchObject({ kind: "maps", placeId: "ChIJabc" });
    expect(parseLink("https://maps.google.co.in/?cid=123456789")).toMatchObject({ kind: "maps", short: false, cid: "123456789" });
    expect(parseLink("https://maps.google.com/?place_id=ChIJabc")).toMatchObject({ kind: "maps", placeId: "ChIJabc" });
    expect(parseLink("https://maps.google.com/")).toMatchObject({ kind: "website" });
    expect(parseLink("https://maps.app.goo.gl/AbCdEf123")).toMatchObject({ kind: "maps", short: true });
    expect(parseLink("https://www.google.com/search?q=maps")).toMatchObject({ kind: "website" }); // not a Maps path
  });
  it.each([
    "http://localhost:3000",
    "http://127.0.0.1/admin",
    "https://10.0.0.5/x",
    "https://[::1]/",
    "https://intranet/wiki",
    "https://printer.local/",
    "https://user:pass@example.com/",
    "https://example.com:8443/",
    "ftp://example.com/",
    "javascript:alert(1)",
    "not a link",
  ])("rejects %s", (bad) => expect(() => parseLink(bad)).toThrow(LinkError));
});

describe("resolveMapsShortLink: follows redirects only between Google hosts", () => {
  const redirect = (map: Record<string, string>): typeof fetch =>
    (async (url: string) => {
      const next = map[url];
      return new Response(null, { status: next ? 302 : 200, headers: next ? { location: next } : {} });
    }) as never;

  it("returns the long Google Maps URL", async () => {
    const f = redirect({ "https://maps.app.goo.gl/x": "https://www.google.com/maps/place/Masala+%26+Co/@12,77,17z" });
    expect(await resolveMapsShortLink("https://maps.app.goo.gl/x", f)).toBe("https://www.google.com/maps/place/Masala+%26+Co/@12,77,17z");
  });
  it("refuses a hop to any other host, and a loop of redirects", async () => {
    await expect(resolveMapsShortLink("https://maps.app.goo.gl/x", redirect({ "https://maps.app.goo.gl/x": "https://evil.example/steal" }))).rejects.toThrow(LinkError);
    await expect(resolveMapsShortLink("https://maps.app.goo.gl/x", redirect({ "https://maps.app.goo.gl/x": "https://maps.app.goo.gl/x" }))).rejects.toThrow(/too many/);
  });
});

describe("Google share links (share.google)", () => {
  const hop = "https://www.google.com/share.google?q=AbC123";
  /** Answers like Google does, and records what was fetched. */
  const share = (target: string) => {
    const map: Record<string, string> = { "https://share.google/AbC123": hop, [hop]: target };
    const fetched: string[] = [];
    const f = (async (url: string) => {
      fetched.push(url);
      return new Response(null, { status: map[url] ? 302 : 200, headers: map[url] ? { location: map[url] } : {} });
    }) as never as typeof fetch;
    return { f, fetched };
  };
  const resolve = (target: string) => resolveMapsShortLink("https://share.google/AbC123", share(target).f);

  it("needs following before it says what was shared", () => {
    expect(parseLink("https://share.google/AbC123")).toMatchObject({ kind: "maps", short: true });
  });
  it("turns a shared listing into a Maps search for its name", async () => {
    const url = await resolve("https://www.google.com/search?kgmid=/g/11abc&q=Masala+%26+Co&source=sh/x/loc/uni/m1/1");
    expect(parseLink(url)).toMatchObject({ kind: "maps", short: false, name: "Masala & Co" });
  });
  it("returns a shared web page without fetching it", async () => {
    const { f, fetched } = share("https://masalaandco.example/menu");
    expect(await resolveMapsShortLink("https://share.google/AbC123", f)).toBe("https://masalaandco.example/menu");
    expect(fetched).toEqual(["https://share.google/AbC123", hop]);
  });
  it.each([
    "https://www.google.com/search?si=opaque",
    "https://www.google.com/search?q=chai",
    "https://www.google.com/imgres?imgurl=x",
    "https://consent.google.com/ml?continue=x",
  ])("says so when no business is named: %s", async (target) => {
    await expect(resolve(target)).rejects.toThrow(/Could not read a business/);
  });
  it("reports a dead link", async () => {
    await expect(resolve("https://share.google/error")).rejects.toThrow(/could not open that share link/);
  });
});

describe("quoteIndex: a quote must be in a real review", () => {
  const corpus = fx.reviews.map((r) => r.text);
  it("finds an exact, a case/punctuation-insensitive, and an ellipsis quote", () => {
    expect(quoteIndex("The filter coffee here is the best I have had in Bangalore", corpus)).toBe(0);
    expect(quoteIndex("THE SERVICE WAS VERY SLOW!!", corpus)).toBe(2);
    expect(quoteIndex("Waited forty minutes … the service was very slow", corpus)).toBe(2);
  });
  it("rejects invented words, words from different reviews joined together, out-of-order fragments, and tiny quotes", () => {
    expect(quoteIndex("The coffee was cold and the staff were rude", corpus)).toBe(-1);
    expect(quoteIndex("the best I have had in Bangalore … lovely ragi pancakes", corpus)).toBe(-1);
    expect(quoteIndex("very slow … waited forty minutes", corpus)).toBe(-1);
    expect(quoteIndex("good", corpus)).toBe(-1);
    expect(quoteIndex("", corpus)).toBe(-1);
  });
});

/** A model stub: returns what it is told, and records what it was shown. */
const model = (proposal: unknown): ProfileModel & { seen: ExtractionInput[] } => {
  const seen: ExtractionInput[] = [];
  return { name: "stub", seen, async extract(input) { seen.push(input); return proposal; } };
};
const GOOD = {
  category: "cafe",
  summary: "A small-batch café in Indiranagar serving filter coffee, chai and all-day breakfast.",
  offerings: ["filter coffee", "masala chai", "ragi pancakes"],
  priceRange: { min: 70, max: 240 },
  tone: "warm and local",
  languages: ["English", "Hindi", "Kannada"],
  competitors: ["Third Wave Coffee"],
  customerVoice: [
    { theme: "slow service when busy", sentiment: "negative", quotes: [{ text: "The service was very slow", reviewIndex: 2 }, { text: "the service is slow when it is busy", reviewIndex: 4 }] },
    { theme: "loved for filter coffee", sentiment: "positive", quotes: [{ text: "The filter coffee here is the best I have had in Bangalore", reviewIndex: 0 }] },
  ],
};

describe("buildProfile from a Google Maps link", () => {
  const link = "https://www.google.com/maps/place/Masala+%26+Co.+Caf%C3%A9/@12.97,77.64,17z";

  it("takes listing facts from the listing, soft fields from the model, and verifies every customer quote", async () => {
    const m = model(GOOD);
    const p = await buildProfile({ projectId: "proj", link, tools: createReplayTools(fx), model: m, now: NOW });
    expect(BusinessProfile.safeParse(p).success).toBe(true);
    expect(p).toMatchObject({ name: "Masala & Co. Café", category: "Cafe", rating: { value: 4.4, count: 1280, source: "google_maps" }, location: { city: "Bengaluru" }, website: "https://masalaandco.example/", confirmed: false });
    expect(p.offerings).toEqual(["filter coffee", "masala chai", "ragi pancakes"]);
    expect(p.customerVoice.map((t) => t.theme)).toEqual(["slow service when busy", "loved for filter coffee"]);
    expect(p.customerVoice[0]!.quotes[0]).toMatchObject({ text: "The service was very slow", rating: 2, source: "Google review, 2026-11-26, 2★" });
    expect(p.fieldSources).toMatchObject({ name: "maps", rating: "maps", customerVoice: "maps", tone: "website", website: "maps" });
    expect(p.sources.every((s) => s.mode === "replay" && s.provider === "replay:sample-business")).toBe(true);
    // the model saw retrieved text only, with reviews numbered for citation
    expect(m.seen[0]!.websiteText).toContain("Filter coffee");
    expect(m.seen[0]!.reviews[2]).toMatchObject({ index: 2, rating: 2 });
  });

  it("drops a quote the model made up, and a theme left with no real quote", async () => {
    const p = await buildProfile({
      projectId: "proj", link, tools: createReplayTools(fx), now: NOW,
      model: model({
        customerVoice: [
          { theme: "cold coffee", sentiment: "negative", quotes: [{ text: "The coffee arrived cold and the barista was rude" }] },
          { theme: "mixed", sentiment: "mixed", quotes: [{ text: "Too crowded on weekends" }, { text: "Nobody ever complains about the price here" }] },
        ],
      }),
    });
    expect(p.customerVoice).toHaveLength(1);
    expect(p.customerVoice[0]!.theme).toBe("mixed");
    expect(p.customerVoice[0]!.quotes.map((q) => q.text)).toEqual(["Too crowded on weekends"]);
  });

  it("never lets a model set the rating, the address or the name", async () => {
    const p = await buildProfile({ projectId: "proj", link, tools: createReplayTools(fx), now: NOW, model: model({ ...GOOD, name: "Starbucks", rating: { value: 5, count: 99999 }, location: { address: "Mars" } }) });
    expect(p.name).toBe("Masala & Co. Café");
    expect(p.rating).toEqual({ value: 4.4, count: 1280, source: "google_maps" });
    expect(p.location?.address).toContain("Indiranagar");
  });

  it("still builds a factual profile when the model is absent, errors, or returns junk", async () => {
    for (const m of [undefined, { name: "boom", extract: async () => { throw new Error("down"); } }, model("not an object"), model({ category: 7 })]) {
      const p = await buildProfile({ projectId: "proj", link, tools: createReplayTools(fx), model: m as never, now: NOW });
      expect(p.name).toBe("Masala & Co. Café");
      expect(p.rating?.value).toBe(4.4);
      expect(p.customerVoice).toEqual([]);
    }
  });

  it("explains a link it cannot use", async () => {
    await expect(buildProfile({ projectId: "p", link: "https://www.google.com/maps", tools: createReplayTools(fx) })).rejects.toThrow(/name/);
    await expect(buildProfile({ projectId: "p", link: "http://localhost/x", tools: createReplayTools(fx) })).rejects.toThrow(LinkError);
  });
});

describe("buildProfile from a website", () => {
  const site = "https://masalaandco.example/";

  it("adds the Maps listing (rating, reviews) only when its own site is the same domain", async () => {
    const p = await buildProfile({ projectId: "proj", link: site, tools: createReplayTools(fx), model: model(GOOD), now: NOW });
    expect(p.rating?.count).toBe(1280);
    expect(p.customerVoice.length).toBe(2);
    expect(p.fieldSources.name).toBe("maps");
    expect(p.sources.map((s) => s.kind)).toEqual(["website", "maps", "maps"]);

    const other: OnboardingFixture = { ...fx, place: { ...fx.place, title: "A Different Cafe", domain: "someoneelse.example", website: "https://someoneelse.example/" } };
    const q = await buildProfile({ projectId: "proj", link: site, tools: createReplayTools(other), model: model(GOOD), now: NOW });
    expect(q.rating).toBeUndefined(); // a name match alone is not enough
    expect(q.customerVoice).toEqual([]);
    expect(q.name).toBe("Masala & Co. Café"); // from the page itself
  });

  it("works from the page alone, and survives a Maps failure", async () => {
    const noMaps: OnboardingTools = { ...createReplayTools(fx), async mapsSearch() { throw new ToolError("maps down", 502); } };
    const p = await buildProfile({ projectId: "proj", link: site, tools: noMaps, now: NOW });
    expect(p.name).toBe("Masala & Co. Café");
    expect(p.summary).toMatch(/Indiranagar/);
    expect(p.rating).toBeUndefined();
    expect(p.fieldSources.name).toBe("website");
  });
});

describe("createTregTools: parses Treg's answers, reserves before spending, settles to the real cost", () => {
  const reply = (body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json", ...headers } });
  const harness = (handler: (url: string, init: RequestInit) => Response, reserveOk = true) => {
    const calls: Array<{ url: string; body: unknown; headers: Record<string, string> }> = [];
    const ledger: Array<{ estimate: number; actual?: number }> = [];
    const tools = createTregTools({
      token: "t",
      baseUrl: "https://treg.test",
      fetchImpl: (async (url: string, init: RequestInit) => {
        calls.push({ url, body: JSON.parse(String(init.body)), headers: init.headers as Record<string, string> });
        return handler(url, init);
      }) as never,
      reserve: async (estimate) => {
        if (!reserveOk) return null;
        const entry: { estimate: number; actual?: number } = { estimate };
        ledger.push(entry);
        return { settle: async (actual) => void (entry.actual = actual) };
      },
    });
    return { tools, calls, ledger };
  };

  it("web.extract", async () => {
    const { tools, calls, ledger } = harness(() => reply({ output: { pages: [{ markdown: "# Hello\n\nA page.", final_url: "https://x.example/" }] } }, { "x-treg-cost-micro": "250", "x-treg-call-id": "c1" }));
    const r = await tools.webExtract("https://x.example");
    expect(r).toMatchObject({ markdown: "# Hello\n\nA page.", finalUrl: "https://x.example/", costMicro: 250, callId: "c1" });
    expect(calls[0]).toMatchObject({ url: "https://treg.test/call/treg.web.extract", body: { url: "https://x.example" } });
    expect(calls[0]!.headers["X-Treg-Route-Max-Cost"]).toBe("0.01");
    expect(ledger).toEqual([{ estimate: ONBOARDING_ESTIMATE_MICRO_USD.webExtract, actual: 250 }]);
  });

  it("maps search: keeps a business's own site, never a Google or aggregator URL", async () => {
    const { tools } = harness(() => reply({ output: { places: [
      { title: "A", url: "https://a.example/menu", domain: "www.a.example", rating: { value: 4.2, votes_count: 10 }, address_info: { city: "Pune" }, place_id: "ChIJ1", category: "Bakery", additional_categories: ["Cafe"] },
      { title: "B", url: "https://www.zomato.com/b", domain: "zomato.com" },
      { title: "", url: "x" },
    ] } }));
    const { places } = await tools.mapsSearch("a pune");
    expect(places).toHaveLength(2);
    expect(places[0]).toMatchObject({ title: "A", website: "https://a.example/menu", domain: "a.example", rating: { value: 4.2, count: 10 }, city: "Pune", placeId: "ChIJ1", additionalCategories: ["Cafe"] });
    expect(places[1]!.website).toBeUndefined();
  });

  it("maps search does not turn missing or invalid vote counts into zero", async () => {
    const { tools } = harness(() => reply({ output: { places: [
      { title: "Missing", rating: { value: 4.2 } },
      { title: "Zero", rating: { value: 0, votes_count: 0 } },
      { title: "Negative", rating: { value: 4.2, votes_count: -1 } },
      { title: "Fraction", rating: { value: 4.2, votes_count: 1.5 } },
      { title: "Invalid stars", rating: { value: 6, votes_count: 10 } },
    ] } }));
    const { places } = await tools.mapsSearch("test");
    expect(places.map(p => p.rating)).toEqual([undefined, { value: 0, count: 0 }, undefined, undefined, undefined]);
  });

  it("reviews: keeps only those with text, drops the reviewer's identity", async () => {
    const { tools } = harness(() => reply({ rows: [
      { text: null, rating: 5, date: "2026-11-29T22:42:19Z", author: { name: "Sona", url: "https://maps/contrib/1" } },
      { text: "Must visit place", rating: 5, date: "2026-11-29T17:45:58Z", author: { name: "Awful_Prince" } },
    ] }));
    const { reviews } = await tools.mapsReviews("ChIJ1", 20);
    expect(reviews).toEqual([{ text: "Must visit place", rating: 5, date: "2026-11-29" }]);
    expect(JSON.stringify(reviews)).not.toMatch(/Prince|Sona|contrib/);
  });

  it("refuses without calling Treg when the day's budget is used up, and reports a Treg error", async () => {
    const h = harness(() => reply({}), false);
    await expect(h.tools.webExtract("https://x.example")).rejects.toMatchObject({ status: 429 });
    expect(h.calls).toHaveLength(0);
    const bad = harness(() => new Response("nope", { status: 502 }));
    await expect(bad.tools.mapsReviews("x", 5)).rejects.toMatchObject({ status: 502 });
    // No cost header on that failure: the price is unknown, so the reservation is kept rather than settled to zero.
    expect(bad.ledger[0]!.actual).toBeUndefined();
    const priced = harness(() => new Response("nope", { status: 502, headers: { "x-treg-cost-micro": "0" } }));
    await expect(priced.tools.mapsReviews("x", 5)).rejects.toMatchObject({ status: 502 });
    expect(priced.ledger[0]!.actual).toBe(0); // a reported price of zero is settled as zero
  });
});

describe("sameSite: the same business's site, without confusing unrelated .co.in / .co.uk sites", () => {
  it.each([
    ["toit.in", "www.toit.in", true],
    ["www.masalaandco.example", "masalaandco.example", true],
    ["brand.co.in", "shop.brand.co.in", true], // a true subdomain of the listing's site
    ["shop.brand.co.in", "brand.co.in", true],
    ["alpha.co.in", "unrelated.co.in", false], // the reviewed bug: both used to reduce to co.in
    ["alpha.co.uk", "unrelated.co.uk", false],
    ["alpha.com.au", "other.com.au", false],
    ["shop.brand.com", "blog.brand.com", false], // siblings are not joined (safe: no profile is merged)
    ["co.in", "alpha.co.in", false], // a bare public suffix is never a business
    ["co.in", "co.in", false],
    ["com", "shop.example.com", false],
    ["notbrand.co.in", "brand.co.in", false], // a suffix match must be on a label boundary
    ["", "toit.in", false],
  ])("%s vs %s -> %s", (a, b, want) => expect(sameSite(a, b)).toBe(want));
});

describe("nameMatches: does a listing's title name the business a link names?", () => {
  it.each([
    ["Toit Brewpub Indiranagar", "Toit", true],
    ["Masala & Co. Café", "Masala & Co. Café", true],
    ["Masala Co Cafe Indiranagar Bangalore", "Masala & Co. Café", true],
    ["Starbucks Indiranagar", "Masala & Co. Café", false],
    ["Third Wave Coffee", "Blue Tokai Coffee", false],
    ["", "Toit", false],
  ])("%s ~ %s -> %s", (a, b, want) => expect(nameMatches(a, b)).toBe(want));
});

describe("buildProfile refuses to substitute a different business (review fixes)", () => {
  const name = "Masala+%26+Co.+Caf%C3%A9";

  it("a Maps link that names a place id gets exactly that place, never the first result", async () => {
    const good = await buildProfile({ projectId: "p", link: `https://www.google.com/maps/place/${name}/@12.97,77.64,17z?place_id=${fx.place.placeId}`, tools: createReplayTools(fx), now: NOW });
    expect(good.name).toBe("Masala & Co. Café");
    await expect(buildProfile({ projectId: "p", link: `https://www.google.com/maps/place/${name}/@12.97,77.64,17z?place_id=ChIJsomeOtherBranch`, tools: createReplayTools(fx), now: NOW })).rejects.toThrow(/did not return the business that link points to/);
    await expect(buildProfile({ projectId: "p", link: `https://www.google.com/maps/place/${name}/?cid=999`, tools: createReplayTools(fx), now: NOW })).rejects.toThrow(LinkError);
  });

  it("a Maps link with only a name must match the listing's name", async () => {
    await expect(buildProfile({ projectId: "p", link: "https://www.google.com/maps/place/Starbucks+Indiranagar/@12.97,77.64,17z", tools: createReplayTools(fx), now: NOW })).rejects.toThrow(/do not match the name in that link/);
    const ok = await buildProfile({ projectId: "p", link: "https://www.google.com/maps/place/Masala+Co+Cafe+Indiranagar/@12.97,77.64,17z", tools: createReplayTools(fx), now: NOW });
    expect(ok.rating?.value).toBe(4.4);
  });

  it("when Maps returns nothing it says so", async () => {
    const empty: OnboardingTools = { ...createReplayTools(fx), async mapsSearch() { return { places: [], costMicro: 0 }; } };
    await expect(buildProfile({ projectId: "p", link: `https://www.google.com/maps/place/${name}/@12.97,77.64,17z`, tools: empty, now: NOW })).rejects.toThrow(/returned no business/);
  });

  it("a website on a shared public suffix is not joined to an unrelated listing", async () => {
    const other: OnboardingFixture = { ...fx, place: { ...fx.place, title: "Unrelated Cafe", domain: "unrelated.co.in", website: "https://unrelated.co.in/" } };
    const p = await buildProfile({ projectId: "p", link: "https://alpha.co.in/", tools: createReplayTools(other), model: model(GOOD), now: NOW });
    expect(p.rating).toBeUndefined();
    expect(p.customerVoice).toEqual([]);
    expect(p.fieldSources.rating).toBeUndefined();
    const same: OnboardingFixture = { ...fx, place: { ...fx.place, domain: "alpha.co.in", website: "https://alpha.co.in/" } };
    expect((await buildProfile({ projectId: "p", link: "https://www.alpha.co.in/", tools: createReplayTools(same), model: model(GOOD), now: NOW })).rating?.count).toBe(1280);
  });
});

describe("buildProfile with a website and a separate Google Maps link (ONB-07)", () => {
  const site = "https://masalaandco.example/";
  const maps = `https://www.google.com/maps/place/Masala+%26+Co.+Caf%C3%A9/@12.97,77.64,17z?place_id=${fx.place.placeId}`;
  const elsewhere: OnboardingFixture = { ...fx, place: { ...fx.place, domain: "someoneelse.example", website: "https://someoneelse.example/" } };

  it("pins the listing the owner gave, even when its site does not match the website", async () => {
    // Without the Maps link this listing is not joined (different domain); with it, the owner's word decides.
    expect((await buildProfile({ projectId: "p", link: site, tools: createReplayTools(elsewhere), model: model(GOOD), now: NOW })).rating).toBeUndefined();
    const p = await buildProfile({ projectId: "p", link: site, mapsLink: maps, tools: createReplayTools(elsewhere), model: model(GOOD), now: NOW });
    expect(p.rating).toEqual({ value: 4.4, count: 1280, source: "google_maps" });
    expect(p.customerVoice.length).toBe(2);
    expect(p.summary).toMatch(/Indiranagar/); // the website's own page was still read
    expect(p.sources.map((s) => s.kind)).toEqual(["website", "maps", "maps"]);
    expect(p.mapsUrl).toContain(fx.place.placeId);
  });

  it("looks up a direct Maps CID link beside a website", async () => {
    const cid = "123456789";
    const tools = createReplayTools({ ...fx, place: { ...fx.place, cid } });
    const p = await buildProfile({ projectId: "p", link: site, mapsLink: `https://maps.google.co.in/?cid=${cid}`, tools, model: model(GOOD), now: NOW });
    expect(p.rating?.count).toBe(1280);
    expect(p.customerVoice).toHaveLength(2);
  });

  it("refuses a Maps field that is not a Maps link, and a listing that is not the one named", async () => {
    await expect(buildProfile({ projectId: "p", link: site, mapsLink: "https://example.com/", tools: createReplayTools(fx), now: NOW })).rejects.toThrow(/needs a Google Maps link/);
    await expect(buildProfile({ projectId: "p", link: site, mapsLink: maps.replace(fx.place.placeId!, "ChIJother"), tools: createReplayTools(fx), now: NOW })).rejects.toThrow(LinkError);
  });

  it("ignores the Maps field when the main link is already a Maps link, and treats a blank one as absent", async () => {
    const p = await buildProfile({ projectId: "p", link: maps, mapsLink: "https://example.com/", tools: createReplayTools(fx), now: NOW });
    expect(p.name).toBe("Masala & Co. Café");
    const q = await buildProfile({ projectId: "p", link: site, mapsLink: "  ", tools: createReplayTools(fx), now: NOW });
    expect(q.rating?.count).toBe(1280);
  });
});
