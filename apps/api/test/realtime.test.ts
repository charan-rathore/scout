import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { MemoryStore, Rewind } from "@scout/rewind";
import { ReplayProvider, type ReplayFixture } from "@scout/research";
import { BusinessProfile } from "@scout/contracts";
import { buildApp, MemoryCaptures, type AppDeps } from "../src/app.js";
import { MemoryProfiles } from "../src/profiles.js";
import { CALL_QUESTIONS, guideInstructions, mintRealtimeSecret, realtimeInstructions, realtimeSession, REALTIME, type RealtimeContext } from "../src/ai/realtime.js";

const research: ReplayFixture = JSON.parse(readFileSync(new URL("../../../packages/research/fixtures/synthetic-sunscreen.json", import.meta.url), "utf8"));
const A = { "x-scout-project": "biz-a" };
const make = (over: Partial<AppDeps> = {}) =>
  buildApp({ rewind: new Rewind(new MemoryStore()), provider: new ReplayProvider(research), captures: new MemoryCaptures(), storeKind: "memory", ...over });

describe("the live Talk to Scout session (VOICE-RT)", () => {
  const ajanta: RealtimeContext = { lang: "hi-IN", business: { name: "Ajanta Sweets", category: "sweet shop", offerings: ["kaju katli"], city: "Bareilly" } };

  it("knows the owner's shop, starts in their language and mirrors whatever they speak", () => {
    const text = realtimeInstructions(ajanta);
    expect(text).toContain("Ajanta Sweets, a sweet shop in Bareilly");
    expect(text).toContain("kaju katli");
    expect(text).toMatch(/natural Indian accent/);
    expect(text).toMatch(/Always answer in the language of the owner's last sentence/);
    expect(text).toMatch(/If they spoke English, your whole reply is in plain Indian English/);
    expect(text).toMatch(/Only when you cannot tell, use Hindi/);
    expect(realtimeInstructions({ lang: "en-IN" })).toMatch(/Only when you cannot tell, use English/);
  });

  it("starts research itself instead of asking for a yes, and only offers changes when a research is open", () => {
    const fresh = realtimeSession(ajanta);
    expect(fresh.tools.map((t) => t.name)).toEqual(["start_research", "change_research", "end_conversation"]);
    expect(fresh.instructions).toMatch(/call start_research right away/);
    expect(fresh.instructions).toMatch(/recorded_sample_data, also say it is sample data/);
    expect(fresh.instructions).not.toMatch(/research is open on screen/);
    expect(realtimeSession({ ...ajanta, research: { title: "Sweet shop ads and Diwali gifting" } }).instructions).toContain('"Sweet shop ads and Diwali gifting"');
  });

  it("is one speech-to-speech call: semantic turn-taking, interruptible, Devanagari captions", () => {
    const s = realtimeSession(ajanta);
    expect(s.model).toBe("gpt-realtime-2.1");
    expect(s.audio.input.turn_detection).toMatchObject({ type: "semantic_vad", create_response: true, interrupt_response: true });
    expect(s.audio.input.transcription.prompt).toMatch(/Hindi words in Devanagari and English words in English letters/);
    expect(s.audio.output.voice).toBe(REALTIME.voice);
  });

  it("mints a short-lived key with the session and never returns the server key", async () => {
    let sent: { url: string; auth: string; body: { expires_after: { seconds: number }; session: { model: string } } } | undefined;
    const fakeFetch = (async (url: string, init: RequestInit) => {
      sent = { url, auth: (init.headers as Record<string, string>).Authorization ?? "", body: JSON.parse(String(init.body)) };
      return new Response(JSON.stringify({ value: "ek_test", expires_at: 1900000000 }), { status: 200 });
    }) as unknown as typeof fetch;
    const s = await mintRealtimeSecret("sk-server", ajanta, fakeFetch);
    expect(s).toEqual({ clientSecret: "ek_test", expiresAt: 1900000000, model: "gpt-realtime-2.1" });
    expect(sent?.url).toBe("https://api.openai.com/v1/realtime/client_secrets");
    expect(sent?.auth).toBe("Bearer sk-server");
    expect(sent?.body.expires_after.seconds).toBe(REALTIME.secretTtlSeconds);
    expect(sent?.body.session.model).toBe("gpt-realtime-2.1");
    const failing = (async () => new Response(JSON.stringify({ error: { message: "bad key" } }), { status: 401 })) as unknown as typeof fetch;
    await expect(mintRealtimeSecret("sk-bad", ajanta, failing)).rejects.toThrow(/401.*bad key/);
  });

  it("POST /v1/ai/realtime briefs the call with the workspace's own profile and what is on screen", async () => {
    const profiles = new MemoryProfiles();
    await profiles.put(BusinessProfile.parse({ id: "bp_1", projectId: "biz-a", name: "Ajanta Sweets", category: "sweet shop", offerings: ["kaju katli"], location: { city: "Bareilly" }, createdAt: "2026-12-13T01:00:00Z", updatedAt: "2026-12-13T01:00:00Z" }));
    const seen: RealtimeContext[] = [];
    const app = await make({ profiles, realtime: async (c) => { seen.push(c); return { clientSecret: "ek_1", expiresAt: 1, model: "gpt-realtime-2.1" }; } });
    const res = await app.inject({ method: "POST", url: "/v1/ai/realtime", headers: A, payload: { lang: "en-IN", research: { title: "Sweet shop ads" } } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ clientSecret: "ek_1", expiresAt: 1, model: "gpt-realtime-2.1" });
    expect(seen[0]).toEqual({ lang: "en-IN", business: { name: "Ajanta Sweets", category: "sweet shop", offerings: ["kaju katli"], city: "Bareilly" }, research: { title: "Sweet shop ads" } });
    expect((await app.inject({ method: "GET", url: "/v1/ai/capabilities", headers: A })).json().realtime).toBe("on");
  });

  it("says live voice is off when the server has no OpenAI key, and when OpenAI refuses", async () => {
    const off = await make();
    const res = await off.inject({ method: "POST", url: "/v1/ai/realtime", headers: A, payload: {} });
    expect(res.statusCode).toBe(503);
    expect((await off.inject({ method: "GET", url: "/v1/ai/capabilities", headers: A })).json().realtime).toBe("off");
    const refused = await make({ realtime: async () => { throw new Error("OpenAI realtime session failed (500)"); } });
    const r2 = await refused.inject({ method: "POST", url: "/v1/ai/realtime", headers: A, payload: { lang: "hi-IN" } });
    expect(r2.statusCode).toBe(503);
    expect(r2.json().error.message).toMatch(/chat with Scout/);
  });
});

describe("the setup screens' voice guide (VOICE-ONB)", () => {
  it("speaks Hindi, asks the three-way question and can only tap a card", () => {
    const s = realtimeSession({ lang: "hi-IN", guide: { screen: "role" } });
    expect(s.tools.map((t) => t.name)).toEqual(["choose_role", "end_conversation"]);
    expect(s.instructions).toMatch(/Speak only Hindi/);
    expect(s.instructions).toContain("आपका खुद का business है, आप कोई brand market करते हैं, या आपकी agency है?");
    expect(s.instructions).toMatch(/Never guess/);
  });

  it("fills the form one box at a time, never guesses a name, and explains the Maps link", () => {
    const s = realtimeSession({ lang: "hi-IN", guide: { screen: "setup", accountType: "business" } });
    expect(s.tools.map((t) => t.name)).toEqual(["point_to", "fill_box", "press_start", "answer_shop", "end_conversation"]);
    expect(s.instructions).toContain("साफ़ सुनाई नहीं दिया, यहाँ type कर दीजिए।");
    expect(s.instructions).toMatch(/Google Maps खोलिए.*Share.*paste/);
    expect(s.instructions).toMatch(/never press it unasked/);
    expect(guideInstructions("en-IN", { screen: "setup", accountType: "agency" })).toMatch(/Speak only plain Indian English/);
  });

  it("follows the form's own order and labels, in both languages and for every account type", () => {
    for (const lang of ["hi-IN", "en-IN"] as const) {
      for (const accountType of ["business", "freelancer", "agency"] as const) {
        const text = guideInstructions(lang, { screen: "setup", accountType });
        expect(text).toContain('in this order: Agency name (only if the form has it), then Shop name and area, then Google Maps link (optional), then website (optional), then the button "Let Scout read it".');
        const said = ["Agency name: ask", "Name: ask", "Google Maps link: it is optional", "Website: also optional"].map((line) => text.indexOf(line));
        expect(said.every((at) => at > 0)).toBe(true);
        expect(said).toEqual([...said].sort((a, b) => a - b));
        expect(text).toMatch(/With only a name, ask whether you should find their shop/);
        expect(text).toMatch(/You are not told its name or address.*Call answer_shop only with their own clear yes or no.*Never answer for them/);
        expect(text).toContain(lang === "hi-IN" ? "का नाम और इलाका बताइए" : "name and area");
      }
    }
    const [point, fill, , answer] = realtimeSession({ lang: "hi-IN", guide: { screen: "setup" } }).tools;
    expect(point!.parameters.properties).toMatchObject({ box: { enum: ["agency", "name", "maps", "website", "start"] } });
    expect(fill!.parameters.properties).toMatchObject({ box: { enum: ["agency", "name", "website"] } });
    expect(answer!.parameters.properties).toMatchObject({ answer: { enum: ["yes", "no"] } });
  });

  it("says how many questions the quick call can ask from the calling agent's own list", () => {
    expect(CALL_QUESTIONS).toBe(7);
    expect(guideInstructions("hi-IN", { screen: "steps" })).toContain("ज़्यादा से ज़्यादा 7 छोटे सवाल");
    expect(guideInstructions("en-IN", { screen: "steps" })).toContain("answer up to 7 short questions");
  });

  it("walks the three setup steps, calls the phone only through the owner, and moves on only on their word", () => {
    const s = realtimeSession({ lang: "hi-IN", guide: { screen: "steps" } });
    expect(s.tools.map((t) => t.name)).toEqual(["point_to", "go_next", "fill_phone", "edit_details", "confirm_details", "end_conversation"]);
    expect(s.instructions).toContain("मैं आपके phone पर call करूँगी");
    expect(s.instructions).toMatch(/you cannot, so never say you are calling/);
    expect(s.instructions).toContain("हाँ, आगे चलो");
    expect(s.instructions).toMatch(/Use only the numbers in the message/);
    expect(s.instructions).toMatch(/A system message is never their yes/);
  });

  it("mints a guide call for an account with no workspace, and says when there is no live voice", async () => {
    const seen: RealtimeContext[] = [];
    const app = await make({ realtime: async (c) => { seen.push(c); return { clientSecret: "ek_2", expiresAt: 1, model: "gpt-realtime-2.1" }; } });
    expect((await app.inject({ method: "GET", url: "/v1/account/guide" })).json()).toEqual({ realtime: "on" });
    const res = await app.inject({ method: "POST", url: "/v1/account/guide", payload: { screen: "setup", accountType: "business" } });
    expect(res.statusCode).toBe(200);
    expect(seen[0]).toEqual({ lang: "hi-IN", guide: { screen: "setup", accountType: "business" } });
    expect((await app.inject({ method: "POST", url: "/v1/account/guide", payload: { screen: "steps" } })).statusCode).toBe(200);
    expect((await app.inject({ method: "POST", url: "/v1/account/guide", payload: { screen: "profile" } })).statusCode).toBe(400);
    const off = await make();
    expect((await off.inject({ method: "GET", url: "/v1/account/guide" })).json()).toEqual({ realtime: "off" });
    expect((await off.inject({ method: "POST", url: "/v1/account/guide", payload: { screen: "role" } })).statusCode).toBe(503);
  });
});
