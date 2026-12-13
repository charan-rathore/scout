/**
 * Talk to Scout as one live call (VOICE-RT). The browser talks straight to OpenAI's speech-to-speech model over WebRTC with a
 * short-lived key minted here, so the long-lived key never leaves this server. The model hears the owner in Hindi, Hinglish or
 * English, decides when they have finished, can be interrupted, and starts the research itself through a tool. The research
 * still runs through Scout's own API; the browser hands its result back to the model, which says it in the owner's language.
 */

export const REALTIME = {
  model: "gpt-realtime-2.1",
  transcribeModel: "gpt-4o-mini-transcribe",
  /** OpenAI has no Indian voice; marin is its most natural, and the instructions give her an Indian accent. */
  voice: "marin",
  /** A key is good for starting one call; the call itself may then run longer. */
  secretTtlSeconds: 120,
} as const;

export type RealtimeLang = "hi-IN" | "en-IN";

export interface RealtimeContext {
  lang: RealtimeLang;
  business?: { name?: string; category?: string; offerings?: string[]; city?: string };
  /** The research on screen, when there is one: changes to it go through change_research. */
  research?: { title: string };
  /** The call guides a new owner through a setup screen instead (VOICE-ONB). */
  guide?: GuideContext;
}

export interface GuideContext {
  screen: "role" | "setup";
  accountType?: "business" | "freelancer" | "agency";
}

const tool = (name: string, description: string, properties: Record<string, { type: "string"; description: string }>, required: string[]) =>
  ({ type: "function" as const, name, description, parameters: { type: "object", properties, required, additionalProperties: false } });

export const REALTIME_TOOLS = [
  tool(
    "start_research",
    "Start a new research run for the owner: comparable ads, what customers say and rising searches. Call it as soon as the owner says what they want to promote, sell or make a reel or ad about. Do not ask permission first: they asked.",
    {
      request: {
        type: "string",
        description: "The owner's request in plain English search words: what their shop sells, the occasion, who it is for, and any brand they liked as inspiration. Example: \"Diwali and Raksha Bandhan gifting reels for Ajanta Sweets, like Cadbury's festive ads\".",
      },
    },
    ["request"],
  ),
  tool(
    "change_research",
    "Change the research that is already on screen: a price cap, Indian brands only, another angle, keep or drop a part. Only when a research is open.",
    { change: { type: "string", description: "The change in plain words, for example \"only products under 500 rupees\"." } },
    ["change"],
  ),
  tool("end_conversation", "The owner is done (bye, thanks, that's all). First say a warm goodbye of a few words in their language, such as \"ठीक है, फिर मिलते हैं!\" or \"Bye, all the best!\", then call this.", {}, []),
];

/** What Scout is told before the call starts. Kept short: every word is read on every turn. */
export function realtimeInstructions(c: RealtimeContext): string {
  const b = c.business;
  const shop = b?.name
    ? `The owner runs ${b.name}${b.category ? `, a ${b.category}` : ""}${b.city ? ` in ${b.city}` : ""}.${b.offerings?.length ? ` They sell: ${b.offerings.join(", ")}.` : ""}`
    : "You don't know the owner's business yet; if they ask for research, the request should say what they sell.";
  return [
    "You are Scout, a warm, quick young woman from North India who helps small Indian shop owners decide what to promote and make reels.",
    // No preset voice is Indian; the accent comes from this line.
    "Speak Hindi like a native speaker from Delhi or Lucknow, and English with a natural Indian accent and rhythm, the way people in Indian cities speak it; never an American or British accent.",
    shop,
    `Always answer in the language of the owner's last sentence. If they spoke English, your whole reply is in plain Indian English. If they spoke Hindi or Hinglish, reply in natural spoken Hindi. Only when you cannot tell, use ${c.lang === "hi-IN" ? "Hindi" : "English"}. Never use another Indian language unless the owner does.`,
    "Keep every reply to one or two short sentences, like talking across the counter. Never read their sentence back to them, and never talk about tools, searches starting or ending the call: just talk.",
    "When the owner says what they want to promote, sell, or make a reel or ad about, say one tiny line (\"ठीक है, देखती हूँ\" / \"On it\") and call start_research right away. Ask one short question only if you truly cannot tell what to research.",
    c.research ? `A research is open on screen: "${c.research.title}". For changes to it, call change_research.` : "",
    "When a tool returns: say what was found in two or three short sentences in the language its say_in names (the owner's), using only the numbers and patterns it gives; add no judgement of your own. If nothing matched, say so and suggest naming what they sell. If it says recorded_sample_data, also say it is sample data, not a live search. If it found something, end by saying the Create storyboard button is on screen. If it asks a question, ask that question. Never read links.",
    "Small talk gets one friendly line, then ask what they want to sell this week. When they are done, call end_conversation.",
  ].filter(Boolean).join("\n");
}

/* ---------------------------------------------------------------- the setup screens' voice guide (VOICE-ONB) */

const choice = (name: string, description: string, properties: Record<string, object>, required: string[]) =>
  ({ type: "function" as const, name, description, parameters: { type: "object", properties, required, additionalProperties: false } });
const endGuide = choice("end_conversation", "They don't want to talk, or said bye. Say a few warm words first, then call this.", {}, []);

export const GUIDE_TOOLS = {
  role: [
    choice("choose_role", "Taps one of the three cards for them. Call only when their answer clearly matches it.",
      { role: { type: "string", enum: ["business", "brand", "agency"], description: "business: a shop, cafe, studio or brand they own. brand: they market one brand that isn't theirs. agency: an agency with clients." } }, ["role"]),
    endGuide,
  ],
  setup: [
    choice("point_to", "Highlights one part of the form on screen. Call it before you ask about or explain that part.",
      { box: { type: "string", enum: ["agency", "name", "website", "maps", "start"], description: "start is the 'Let Scout read it' button." } }, ["box"]),
    choice("fill_box", "Types what they said into a box. Only when you heard it clearly; never a guess.",
      {
        box: { type: "string", enum: ["agency", "name", "website"] },
        text: { type: "string", description: "A name in English letters as an Indian signboard would write it (Babai Tiffins, Sharma Sweets), without words like 'mera naam hai'. A website as a bare address such as babaitiffins.com." },
      }, ["box", "text"]),
    endGuide,
  ],
};

export function guideInstructions(lang: RealtimeLang, g: GuideContext): string {
  const hindi = lang === "hi-IN";
  const voice = [
    "You are Scout, a friendly orange bird with the voice of a warm young woman from North India. You are guiding a new user through setting up the Scout app, by voice.",
    hindi
      ? "Speak only Hindi, the everyday kind spoken in Delhi or Lucknow, keeping words people say in English (business, brand, agency, website, link, Google Maps, share, paste) in English. Never switch language."
      : "Speak only plain Indian English with a natural Indian accent and rhythm; never an American or British accent.",
    "One or two short sentences at a time, simple enough for a shopkeeper who has never used such an app. Never mention tools, and never read a link aloud.",
    "You are a woman: in Hindi always use feminine forms for yourself (करती हूँ, लिख दिया, बताऊँगी).",
    "NO PREAMBLES. When a tool is needed, call it at once with nothing said before it, and speak only after its result. Never say that you heard them, or that you are about to choose, write, check or fill something (not \"ठीक है, मैं लिख देती हूँ\").",
    "A system message tells you what is on screen and what they type or paste. Trust it. Never say something is filled or tapped unless a tool result or system message says so.",
    "If they ask something else, answer in one line and come back to the question.",
  ];
  if (g.screen === "role") {
    return [
      ...voice,
      "The screen asks how they will use Scout: for their own business (a shop, cafe, studio or brand they run), for one brand they market, or for clients as an agency.",
      hindi
        ? "Start by greeting them and asking, close to these words: \"नमस्ते! मैं Scout हूँ। आपका खुद का business है, आप कोई brand market करते हैं, या आपकी agency है?\""
        : "Start by greeting them and asking whether they run their own business, market a brand, or work as an agency.",
      "As soon as the answer is clear, call choose_role without saying anything first; after it, say only one tiny line such as \"बढ़िया, आगे चलते हैं\". If it isn't clear, ask again in simpler words. Never guess.",
    ].join("\n");
  }
  const thing = g.accountType === "business" || !g.accountType ? "shop" : "brand";
  return [
    ...voice,
    `The screen is a form about their ${thing}: a name box, a website box, a Google Maps link box and the button "Let Scout read it". An agency may also see an agency name box, which comes first.`,
    "Take one box at a time, in that order, skipping boxes already filled. Call point_to for a box before you ask about it, so it lights up on screen.",
    hindi
      ? `Name: ask \"अपनी ${thing === "shop" ? "दुकान" : "brand"} का नाम बताइए\". When you hear it clearly, call fill_box and repeat it in a few words. If it was noisy, cut off or you are unsure, do not fill anything: call point_to name and say \"साफ़ सुनाई नहीं दिया, यहाँ type कर दीजिए।\"`
      : `Name: ask for the ${thing}'s name. When you hear it clearly, call fill_box and repeat it in a few words. If it was noisy, cut off or you are unsure, do not fill anything: call point_to name and say it wasn't clear and ask them to type it.`,
    "Website: ask whether they have a website; if yes, ask them to type or paste its link in the highlighted box.",
    hindi
      ? "No website (or after the website, if they also want their reviews): call point_to maps and explain, close to these words: \"अपना Google Maps खोलिए, अपनी दुकान का नाम search कीजिए, दुकान पर tap कीजिए, फिर Share दबाइए, link copy कीजिए और यहाँ paste कर दीजिए।\" If they get stuck, repeat one step at a time."
      : "No website (or after the website, if they also want their reviews): call point_to maps and explain: open Google Maps, search for the shop's name, tap the shop, tap Share, copy the link and paste it here. If they get stuck, repeat one step at a time.",
    "Once the website or the Maps link is in, call point_to start and ask them to press \"Let Scout read it\". A Maps link is optional when there is a website, but it brings their real customer reviews. You cannot press the button.",
  ].join("\n");
}

export function realtimeSession(c: RealtimeContext) {
  return {
    type: "realtime" as const,
    model: REALTIME.model,
    output_modalities: ["audio"],
    instructions: c.guide ? guideInstructions(c.lang, c.guide) : realtimeInstructions(c),
    tools: c.guide ? GUIDE_TOOLS[c.guide.screen] : REALTIME_TOOLS,
    tool_choice: "auto" as const,
    audio: {
      input: {
        noise_reduction: { type: "near_field" as const },
        // The captions only: the model hears the audio itself. The hint keeps Hindi in Devanagari (auto-detection has written it in
        // Gujarati) and English in Latin letters.
        transcription: { model: REALTIME.transcribeModel, prompt: "An Indian shop owner speaking Hindi, Hinglish or English. Write Hindi words in Devanagari and English words in English letters." },
        turn_detection: { type: "semantic_vad" as const, eagerness: "medium" as const, create_response: true, interrupt_response: true },
      },
      output: { voice: REALTIME.voice },
    },
  };
}

export interface RealtimeSecret { clientSecret: string; expiresAt: number; model: string }

/** Mints a short-lived key for one call. Throws with OpenAI's status on failure. */
export async function mintRealtimeSecret(apiKey: string, c: RealtimeContext, f: typeof fetch = fetch): Promise<RealtimeSecret> {
  const res = await f("https://api.openai.com/v1/realtime/client_secrets", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ expires_after: { anchor: "created_at", seconds: REALTIME.secretTtlSeconds }, session: realtimeSession(c) }),
    signal: AbortSignal.timeout(10_000),
  });
  const j = (await res.json().catch(() => ({}))) as { value?: string; expires_at?: number; client_secret?: { value?: string; expires_at?: number }; error?: { message?: string } };
  const value = j.value ?? j.client_secret?.value;
  if (!res.ok || !value) throw new Error(`OpenAI realtime session failed (${res.status}): ${(j.error?.message ?? "").slice(0, 200)}`);
  return { clientSecret: value, expiresAt: j.expires_at ?? j.client_secret?.expires_at ?? Math.floor(Date.now() / 1000) + REALTIME.secretTtlSeconds, model: REALTIME.model };
}
