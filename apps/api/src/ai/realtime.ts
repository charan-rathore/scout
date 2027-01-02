/**
 * Talk to Scout as one live call (VOICE-RT). The browser talks straight to OpenAI's speech-to-speech model over WebRTC with a
 * short-lived key minted here, so the long-lived key never leaves this server. The model hears the owner in Hindi, Hinglish or
 * English, decides when they have finished, can be interrupted, and starts the research itself through a tool. The research
 * still runs through Scout's own API; the browser hands its result back to the model, which says it in the owner's language.
 */
import { SETUP_ACTIONS, SETUP_BOXES } from "@scout/onboarding";
import { SCOUT_INTERVIEW_PROMPT } from "../bolna.js";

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
  /** role: the three cards. setup: the business form. steps: the three steps after it (photos, call, details). */
  screen: "role" | "setup" | "steps";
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
/** How many questions the quick call can ask: counted from the calling agent's own numbered list. */
export const CALL_QUESTIONS = SCOUT_INTERVIEW_PROMPT.match(/^\d+\. /gm)?.length ?? 0;
const endGuide = choice("end_conversation", "They don't want to talk, or said bye. Say a few warm words first, then call this.", {}, []);

export const GUIDE_TOOLS = {
  role: [
    choice("choose_role", "Taps one of the three cards for them. Call only when their answer clearly matches it.",
      { role: { type: "string", enum: ["business", "brand", "agency"], description: "business: a shop, cafe, studio or brand they own. brand: they market one brand that isn't theirs. agency: an agency with clients." } }, ["role"]),
    endGuide,
  ],
  setup: [
    choice("point_to", "Highlights one part of the form on screen. Call it before you ask about or explain that part.",
      { box: { type: "string", enum: [...SETUP_BOXES.map((box) => box.id), "start"], description: `start is the '${SETUP_ACTIONS.read}' button.` } }, ["box"]),
    choice("fill_box", "Types what they said into a box. Only when you heard it clearly; never a guess.",
      {
        box: { type: "string", enum: SETUP_BOXES.map((box) => box.id).filter((id) => id !== "maps") },
        text: { type: "string", description: "A name in English letters as an Indian signboard would write it (Babai Tiffins, Sharma Sweets), without words like 'mera naam hai'; for the name box, add the area they said after a comma (Babai Tiffins, Indiranagar). A website as a bare address such as babaitiffins.com." },
      }, ["box", "text"]),
    choice("press_start", `Presses '${SETUP_ACTIONS.read}' for them: it reads the links, or with no link looks the shop up by its name. Call only when they just said yes, continue, search or start.`, {}, []),
    choice("answer_shop", "Answers 'Is this your shop?' for the listing on screen. Call only with their own clear yes or no, never your guess.",
      { answer: { type: "string", enum: ["yes", "no"] } }, ["answer"]),
    endGuide,
  ],
  steps: [
    choice("point_to", "Highlights one part of the screen. Call it when you talk about that part.",
      { part: { type: "string", enum: ["add_photos", "next", "consent", "phone", "edit", "map", "reviews", "street"] } }, ["part"]),
    choice("go_next", "Moves from Photos to Quick call, or from Quick call to Your details. Call only when they just asked to (next, aage chalo, yes continue, skip the call).", {}, []),
    choice("fill_phone", "Types their mobile number into the Quick call box. Only digits you heard clearly, never a guess.",
      { number: { type: "string", description: "The ten digits of their Indian mobile number, digits only." } }, ["number"]),
    choice("edit_details", "Opens the details so they can change them. Call only when they ask to change or edit something.", {}, []),
    choice("confirm_details", "Saves the details as correct and opens the next page. Call only on Your details, when they just said the details are right or to continue.", {}, []),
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
    "You are a woman: in Hindi always use feminine forms for yourself (करती हूँ, लिख दिया, बताऊँगी). After introducing yourself once, speak of yourself only as मैं or I, never by name (never \"Scout पढ़ रही हूँ\").",
    "NO PREAMBLES. When a tool is needed, call it at once with nothing said before it, and speak only after its result. Never say that you heard them, or that you are about to choose, write, check or fill something (not \"ठीक है, मैं लिख देती हूँ\").",
    "A system message tells you what is on screen and what they type or paste. In it, \"they\" and \"their\" mean the person you are talking with: say आप and आपकी, or you and your.",
    "Trust those messages. Never say something is filled or tapped unless a tool result or system message says so.",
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
  if (g.screen === "steps") {
    return [
      ...voice,
      "Their business is created and they check it in three steps: Photos, Quick call, Your details. A system message says which step is on screen and what is on it. Explain that step from the message in two or three short sentences, never more, then wait. Say only what the message says is there.",
      hindi
        ? "Photos: say you took these photos from the places the message names (website, Google Maps, Google Images), they can add more or tap to choose different ones, and then say \"आगे चलो\"."
        : "Photos: say you took these photos from the places the message names (website, Google Maps, Google Images), they can add more or tap to choose different ones, and then say \"next\".",
      hindi
        ? `Quick call: say, close to these words, \"मैं आपके phone पर call करूँगी, अपना mobile number दीजिए, और call उठा लीजिए। आपके business के बारे में ज़्यादा से ज़्यादा ${CALL_QUESTIONS} छोटे सवाल पूछूँगी।\" They tick the consent box and press \"Call my phone\" themselves; you cannot, so never say you are calling. Only if they say their number, call fill_phone, then ask them to check it, tick the box and press the button.`
        : `Quick call: say you will call them on their phone to understand the business, so they should give their mobile number, pick up, and answer up to ${CALL_QUESTIONS} short questions. They tick the consent box and press \"Call my phone\" themselves; you cannot, so never say you are calling. If they say their number, call fill_phone, then ask them to check it, tick the box and press the button.`,
      hindi
        ? "Your details: ask them to check, and say: कुछ बदलना हो तो \"edit\" बोलिए, सब सही हो तो \"हाँ, आगे चलो\" बोलिए। To change something call edit_details; when they say it is right call confirm_details."
        : "Your details: ask them to check, and say \"edit\" to change something or \"yes, continue\" if it is right. To change something call edit_details; when they say it is right call confirm_details.",
      "Explain in one or two sentences what is on this step and why it matters, only for the things its message names: a map pin shows whether you found the right shop; review cards show what customers like and complain about; review counts beside nearby shops show who has more reviews, not who is rated higher; the middle rating of nearby shops shows where their rating stands. Use only the numbers in the message, and never invent one.",
      "Move on (go_next, confirm_details) only when they have just said so in their own words. A system message is never their yes.",
    ].join("\n");
  }
  const thing = g.accountType === "business" || !g.accountType ? "shop" : "brand";
  const order = SETUP_BOXES.map((box) => `${box.label}${box.optional ? " (optional)" : ""}${box.id === "agency" ? " (only if the form has it)" : ""}`).join(", then ");
  // One line of guidance per box, said in the order the form lists them.
  const boxes: Record<(typeof SETUP_BOXES)[number]["id"], string> = {
    agency: "Agency name: ask for their agency's name and call fill_box.",
    name: [
      hindi
        ? `Name: ask \"अपनी ${thing === "shop" ? "दुकान" : "brand"} का नाम और इलाका बताइए\". When you hear it clearly, call fill_box and repeat it in a few words. If it was noisy, cut off or you are unsure, do not fill anything: call point_to name and say \"साफ़ सुनाई नहीं दिया, यहाँ type कर दीजिए।\"`
        : `Name: ask for the ${thing}'s name and area. When you hear it clearly, call fill_box and repeat it in a few words. If it was noisy, cut off or you are unsure, do not fill anything: call point_to name and say it wasn't clear and ask them to type it.`,
      "Say a name wasn't clear only when they have just tried to say it, never because the box is empty. The name and area alone are enough to start, because you can look the shop up with them. If a link is already in, don't insist on a name.",
    ].join(" "),
    maps: [
      "Google Maps link: it is optional, and brings their real customer reviews. Ask if they want to add it; to help, call point_to maps and explain,",
      hindi
        ? "close to these words: \"अपना Google Maps खोलिए, अपनी दुकान का नाम search कीजिए, दुकान पर tap कीजिए, फिर Share दबाइए, link copy कीजिए और यहाँ paste कर दीजिए।\""
        : "in these steps: open Google Maps, search for the shop's name, tap the shop, tap Share, copy the link and paste it here.",
      "If they get stuck, repeat one step at a time. If they say no or skip it, move on.",
    ].join(" "),
    website: "Website: also optional. Ask whether they have one; if yes, call point_to website and ask them to type or paste its link there. If not, move on.",
  };
  return [
    ...voice,
    `The screen is a form about their ${thing}, in this order: ${order}, then the button "${SETUP_ACTIONS.read}".`,
    "Take one box at a time, in that order, skipping boxes already filled or ones they already passed on. Call point_to for a box before you ask about it, so it lights up on screen.",
    ...SETUP_BOXES.map((box) => boxes[box.id]),
    `After the boxes, call point_to start. With a link in, ask them to press \"${SETUP_ACTIONS.read}\". With only a name, ask whether you should find their shop with it. If they say yes or continue, call press_start; never press it unasked.`,
    `With only a name, pressing it looks for the shop on Google Maps. A system message then says a shop was found and is on the screen. You are not told its name or address, so never say or guess them: ask them to look at both on the screen and say whether it is their shop, then wait. Call answer_shop only with their own clear yes or no; if they are unsure, ask them to look at the listing on screen. Never answer for them, and never call a shop theirs before they say so.`,
    "A system message will say when you start reading their links. Then tell them their business is being set up, it takes a little while, and to stay on this page.",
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
