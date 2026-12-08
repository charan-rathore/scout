import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MarketSuggestion, OutreachCall, Pitch, ProspectSearch, ProspectSearchInput, type Prospect } from "@scout/contracts";
import {
  answersBrief,
  businessBrief,
  createReplayTools,
  createTregTools,
  distanceKm,
  draftPitch,
  e164,
  findProspects,
  locateBusiness,
  openingLines,
  outcomeFromTurns,
  simulateCall,
  simulatedOutcome,
  splitCustomers,
  suggestMarket,
  transcriptTurns,
  type OnboardingFixture,
  type OnboardingTools,
} from "../src/index.js";

const fx: OnboardingFixture = JSON.parse(readFileSync(new URL("../fixtures/sample-business.json", import.meta.url), "utf8"));
const at = () => new Date("2026-12-06T10:00:00Z");

describe("suggestMarket", () => {
  it("reads a café as selling to people", () => {
    const s = suggestMarket({ category: "Cafe", additionalCategories: ["Coffee shop"] });
    expect(s).toMatchObject({ kind: "b2c", by: "rules" });
    expect(s.reasons[0]).toContain("Google lists it as Cafe");
  });
  it("reads a wholesale bakery as both, and a packaging maker as B2B, and says why", () => {
    expect(suggestMarket({ category: "Wholesale bakery" }).kind).toBe("both");
    const b2b = suggestMarket({ category: "Packaging supply store", summary: "We manufacture takeaway boxes for restaurants and cafés." });
    expect(b2b.kind).toBe("b2b");
    expect(b2b.reasons.join(" ")).toMatch(/packaging/);
  });
  it("keeps every reason within the contract's limit, however long the Google listing", () => {
    const extra = ["Packaging company", "Corrugated box manufacturer", "Plastic bag supplier", "Paper bag manufacturer", "Food packaging wholesaler", "Industrial equipment supplier", "Label printing service"];
    for (const proposed of [undefined, "both"] as const) {
      const s = MarketSuggestion.parse(suggestMarket({ category: "Packaging supply store", additionalCategories: extra, proposed }));
      expect(s.reasons.every((r) => r.length <= 200)).toBe(true);
      expect(s.reasons.join(" ")).toContain("Packaging supply store · Packaging company · Corrugated box manufacturer …");
    }
  });
  it("assumes people when nothing points either way, and says so", () => {
    const s = suggestMarket({});
    expect(s.kind).toBe("b2c");
    expect(s.reasons[0]).toMatch(/assumed/);
  });
  it("prefers what the model read, keeping the rules' reasons", () => {
    const s = suggestMarket({ category: "Cafe", proposed: "both" });
    expect(s).toMatchObject({ kind: "both", by: "model" });
    expect(s.reasons).toContain("Read from its website and Google listing");
  });
});

describe("e164 and Treg place rows", () => {
  it("normalises published numbers and refuses what is not a phone", () => {
    expect(e164("+91 91138 92539")).toBe("+919113892539");
    expect(e164("091138 92539")).toBe("+919113892539");
    expect(e164("9113892539")).toBe("+919113892539");
    expect(e164("080-2345")).toBeUndefined();
    expect(e164(null)).toBeUndefined();
  });
  it("keeps the phone and the location from a Maps row", async () => {
    const fetchImpl = (async () =>
      new Response(
        JSON.stringify({ result: { output: { places: [{ title: "Bonheur Bakehouse", category: "Cake shop", phone: "+919113892539", latitude: 12.9063, longitude: 77.6414, place_id: "ChIJx" }] } } }),
        { status: 200, headers: { "x-treg-cost-micro": "1400" } },
      )) as typeof fetch;
    const tools = createTregTools({ token: "t", fetchImpl });
    const { places, costMicro } = await tools.mapsSearch("bakery in HSR Layout, Bengaluru");
    expect(places[0]).toMatchObject({ title: "Bonheur Bakehouse", phone: "+919113892539", lat: 12.9063, lng: 77.6414 });
    expect(costMicro).toBe(1400);
  });
});

describe("findProspects", () => {
  const tools = createReplayTools(fx);
  it("splits the owner's words into at most three searches", () => {
    expect(splitCustomers("cafés and bakeries, restaurants & hotels")).toEqual(["cafés", "bakeries", "restaurants"]);
    expect(splitCustomers("cafe aur bakery")).toEqual(["cafe", "bakery"]);
  });
  it("finds nearby businesses, leaves out the owner's own and the far ones, and puts callable ones first", async () => {
    const origin = await locateBusiness(tools, { name: fx.place.title, location: { address: fx.place.address } });
    expect(origin).toMatchObject({ label: fx.place.title, lat: fx.place.lat, lng: fx.place.lng });
    const input = ProspectSearchInput.parse({ customers: "cafés and bakeries", area: "Indiranagar, Bengaluru", radiusKm: 3 });
    const result = ProspectSearch.parse(await findProspects({ input, tools, self: { name: fx.place.title, origin }, now: at }));
    const names = result.prospects.map((p) => p.name);
    expect(result.searches).toEqual(["cafés in Indiranagar, Bengaluru", "bakeries in Indiranagar, Bengaluru"]);
    expect(names).not.toContain(fx.place.title);
    expect(names).not.toContain("Cup & Saucer"); // about 6 km away
    expect(result.skipped).toMatchObject({ self: 2, tooFar: 1 }); // the far café's copy from the second search counts as a duplicate
    expect(result.skipped.duplicate).toBeGreaterThan(0); // both searches return the same replay street
    expect(new Set(result.prospects.map((p) => p.id)).size).toBe(result.prospects.length);
    const firstWithout = result.prospects.findIndex((p) => !p.phone);
    expect(firstWithout).toBe(result.prospects.length - 1); // the one listing with no phone comes last
    for (const p of result.prospects) expect(p.distanceKm).toBeLessThanOrEqual(3);
    expect(result.mode).toBe("replay");
  });
  it("measures a Bareilly search from Bareilly when the only same-named shop is in Delhi", async () => {
    const delhi = { lat: 28.6139, lng: 77.209 };
    const bareilly = { lat: 28.367, lng: 79.4305 };
    const tools: OnboardingTools = {
      name: "fake",
      mode: "replay",
      async webExtract() { return { markdown: "", costMicro: 0 }; },
      async mapsReviews() { return { reviews: [], costMicro: 0 }; },
      async mapsSearch(q) {
        if (/ajanta/i.test(q)) return { places: [{ title: "Ajanta Sweets & Bakes", address: "Karol Bagh, New Delhi", lat: delhi.lat, lng: delhi.lng }], costMicro: 0 };
        return {
          places: [
            { title: "Sharma Bakery", address: "Civil Lines, Bareilly, Uttar Pradesh", lat: bareilly.lat + 0.01, lng: bareilly.lng, phone: "+919800000001" },
            { title: "Delhi Cafe", address: "Connaught Place, New Delhi", lat: delhi.lat, lng: delhi.lng + 0.01, phone: "+919800000002" },
          ],
          costMicro: 0,
        };
      },
    };
    const origin = await locateBusiness(tools, { name: "Ajanta Sweets & Bakes" });
    expect(origin).toMatchObject({ lat: delhi.lat, lng: delhi.lng });
    const input = ProspectSearchInput.parse({ customers: "cafes", area: "Bareilly UP", radiusKm: 10 });
    const result = await findProspects({ input, tools, self: { name: "Ajanta Sweets & Bakes", origin } });
    expect(result.prospects.map((p) => p.name)).toEqual(["Sharma Bakery"]);
    expect(result.skipped.tooFar).toBe(1);
    expect(result.origin?.label).toBe("Bareilly UP");
  });
  it("does not pin a same-named shop in another city when the profile names its own", async () => {
    const tools: OnboardingTools = {
      name: "fake",
      mode: "replay",
      async webExtract() { return { markdown: "", costMicro: 0 }; },
      async mapsReviews() { return { reviews: [], costMicro: 0 }; },
      async mapsSearch() {
        return {
          places: [
            { title: "Ajanta Sweets & Bakes", address: "Karol Bagh, New Delhi", lat: 28.6139, lng: 77.209 },
            { title: "Ajanta Sweets & Bakes", address: "Civil Lines, Bareilly, Uttar Pradesh", lat: 28.367, lng: 79.4305 },
          ],
          costMicro: 0,
        };
      },
    };
    const origin = await locateBusiness(tools, { name: "Ajanta Sweets & Bakes", location: { city: "Bareilly" } });
    expect(origin).toMatchObject({ lat: 28.367, lng: 79.4305 });
  });
  it("keeps everything when the owner's location is unknown", async () => {
    const input = ProspectSearchInput.parse({ customers: "cafes", area: "Indiranagar, Bengaluru" });
    const result = await findProspects({ input, tools, self: { name: fx.place.title } });
    expect(result.skipped.tooFar).toBe(0);
    expect(result.origin).toBeUndefined();
    expect(result.prospects.every((p) => p.distanceKm === undefined)).toBe(true);
  });
  it("measures distance in kilometres", () => {
    expect(distanceKm({ lat: 12.9719, lng: 77.6412 }, { lat: 12.9351, lng: 77.695 })).toBeCloseTo(7.1, 0);
  });
});

describe("pitch and calls", () => {
  const prospect: Prospect = { id: "ChIJsyntheticSTREET0000000001", name: "Kaapi Katte Café", phone: "+910000000100", matched: "cafés" };
  const pitch = Pitch.parse(draftPitch({ name: "Sharma Packaging", category: "Packaging supplier", offerings: ["Takeaway boxes"], location: { city: "Bengaluru" } }));

  it("drafts a pitch from the profile for the owner to edit", () => {
    expect(pitch).toMatchObject({ callerBusiness: "Sharma Packaging", language: "hi-IN" });
    expect(pitch.offer).toContain("takeaway boxes");
  });
  it("keeps a draft within the pitch's limits for the longest valid profile", () => {
    const long = "x".repeat(80);
    const draft = draftPitch({ name: "N".repeat(120), category: "Packaging supplier", offerings: [long, long], location: { city: "C".repeat(80) } });
    const parsed = Pitch.parse(draft);
    expect(parsed.about!.length).toBeLessThanOrEqual(200);
    expect(parsed.offer.length).toBeLessThanOrEqual(200);
  });
  it("opens by checking who answered, then says it is an AI and who it calls for, before the offer", () => {
    for (const language of ["hi-IN", "en-IN"] as const) {
      const lines = openingLines({ ...pitch, language }, prospect);
      expect(lines[0]).toContain("Kaapi Katte Café");
      expect(lines[1]).toMatch(/AI assistant/);
      expect(lines[1]).toContain("Sharma Packaging");
      expect(lines[2]).toContain(pitch.offer);
    }
  });
  it("simulates a call the same way twice, labelled simulated, with the opening first", () => {
    const a = OutreachCall.parse(simulateCall({ id: "c1", prospect, pitch, now: at }));
    const b = simulateCall({ id: "c2", prospect, pitch, now: at });
    expect(a.mode).toBe("simulated");
    expect(a.outcome).toBe(b.outcome);
    expect(a.outcome).toBe(simulatedOutcome(prospect.id));
    if (a.transcript.length) expect(a.transcript[0]).toEqual({ speaker: "scout", text: openingLines(pitch, prospect)[0] });
  });
  it("covers every outcome across a street, and refuses a business with no phone", () => {
    const outcomes = new Set(Array.from({ length: 200 }, (_, i) => simulatedOutcome(`place_${i}`)));
    expect(outcomes).toEqual(new Set(["interested", "callback", "not_interested", "no_answer", "do_not_call"]));
    const call = simulateCall({ id: "c3", prospect: { ...prospect, phone: undefined }, pitch });
    expect(call).toMatchObject({ status: "failed", transcript: [] });
  });
});

describe("what the B2B caller knows", () => {
  const profile = {
    name: "Sharma Packaging", category: "Packaging supplier", offerings: Array.from({ length: 12 }, (_, i) => `Box ${i + 1}`),
    location: { address: "HSR Layout, Bengaluru", city: "Bengaluru" }, audience: "cafés and cloud kitchens", languages: ["Hindi", "Kannada"],
    rating: { value: 4.4, count: 210, source: "google_maps" as const }, priceRange: { min: 5, max: 40, currency: "INR" as const },
  };
  const answers = { prices: "Takeaway boxes ₹6 each, {{offer}} 500 minimum", terms: "Free delivery in HSR; UPI", faqs: [{ question: "Custom print?", answer: "Yes, from 2,000 boxes" }] };

  it("briefs the caller from the profile, without the profile's price range", () => {
    const brief = businessBrief(profile);
    expect(brief).toContain("Box 10");
    expect(brief).not.toContain("Box 11");
    expect(brief).toContain("HSR Layout, Bengaluru.");
    expect(brief).not.toMatch(/Bengaluru, Bengaluru/);
    expect(brief).toContain("4.4 from 210 reviews");
    expect(brief).not.toMatch(/₹|\b40\b/);
    expect(businessBrief({ name: "Solo", offerings: [], languages: [] })).toBe("Solo.");
  });
  it("reads out only the answers the owner approved, with no template braces", () => {
    expect(answersBrief()).toBe("None approved.");
    expect(answersBrief({ faqs: [] })).toBe("None approved.");
    const said = answersBrief(answers);
    expect(said).toContain("Prices: Takeaway boxes ₹6 each, offer 500 minimum.");
    expect(said).toContain("Delivery, minimum order and payment: Free delivery in HSR; UPI.");
    expect(said).toContain('If asked "Custom print?": Yes, from 2,000 boxes.');
    expect(said).not.toMatch(/[{}]/);
    expect(answersBrief({ prices: " {{}}  ", terms: "   ", faqs: [] })).toBe("None approved.");

    const full = answersBrief({
      prices: "P".repeat(400),
      terms: "T".repeat(400),
      faqs: Array.from({ length: 6 }, (_, i) => ({
        question: `Q${i + 1} ${"q".repeat(155)}`,
        answer: `A${i + 1} ${"a".repeat(295)}`,
      })),
    });
    expect(full).toContain("P".repeat(400));
    expect(full).toContain("T".repeat(400));
    expect(full).toContain(`Q6 ${"q".repeat(155)}`);
    expect(full).toContain(`A6 ${"a".repeat(295)}`);
    expect(full).not.toContain("…");
  });
  it("carries the profile's answers into the draft, and an interested business hears them", () => {
    const draft = Pitch.parse(draftPitch({ ...profile, salesAnswers: answers }));
    expect(draft.answers).toEqual(answers);
    expect(draftPitch(profile).answers).toBeUndefined();
    const keen = Array.from({ length: 50 }, (_, i) => `place_${i}`).find((id) => simulatedOutcome(id) === "interested")!;
    const call = simulateCall({ id: "c4", prospect: { id: keen, name: "Kaapi Katte", phone: "+910000000100", matched: "cafés" }, pitch: draft });
    const asked = call.transcript.findIndex((t) => t.speaker === "business" && /Rate kya hai/.test(t.text));
    expect(asked).toBeGreaterThan(0);
    expect(call.transcript[asked + 1]).toMatchObject({ speaker: "scout" });
    expect(call.transcript[asked + 1]!.text).toContain("Free delivery in HSR");
    // Without approved answers nobody asks, so Scout never has to make a price up.
    const plain = simulateCall({ id: "c5", prospect: { id: keen, name: "Kaapi Katte", phone: "+910000000100", matched: "cafés" }, pitch: Pitch.parse(draftPitch(profile)) });
    expect(plain.transcript.some((t) => /Rate kya hai/.test(t.text))).toBe(false);
  });
});

describe("reading a real call", () => {
  it("parses Bolna's transcript into turns", () => {
    expect(transcriptTurns("assistant: Namaste!\nuser: Haan boliye\n\nuser:   \nassistant: Dhanyavaad")).toEqual([
      { speaker: "scout", text: "Namaste!" },
      { speaker: "business", text: "Haan boliye" },
      { speaker: "scout", text: "Dhanyavaad" },
    ]);
  });
  it("reads the outcome from what the business said, opt-outs first", () => {
    const say = (...lines: string[]) => outcomeFromTurns(lines.map((text) => ({ speaker: "business" as const, text })));
    expect(say()).toBe("no_answer");
    expect(say("Haan, bhej dijiye")).toBe("interested");
    expect(say("Yes interested, but please don't call this number again")).toBe("do_not_call");
    expect(say("I'm not interested")).toBe("not_interested");
    expect(say("नहीं चाहिए")).toBe("not_interested");
    expect(say("Abhi busy hoon, baad mein")).toBe("callback");
    expect(say("galat number hai")).toBe("wrong_number");
    expect(say("Haan boliye")).toBe("callback"); // nothing decided: someone should follow up
    // Asking to be called again is not an opt-out; refusing a repeat call is.
    expect(say("Haan, dobara call kijiye")).toBe("callback");
    expect(say("Please call me again tomorrow")).toBe("callback");
    expect(say("दोबारा फ़ोन कीजिए")).toBe("callback");
    expect(say("Dobara call mat karna")).toBe("do_not_call");
    expect(say("dobara phone nahi karna")).toBe("do_not_call");
    expect(say("दोबारा कॉल मत करना")).toBe("do_not_call");
  });
});
