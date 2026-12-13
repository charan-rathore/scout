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

export function realtimeSession(c: RealtimeContext) {
  return {
    type: "realtime" as const,
    model: REALTIME.model,
    output_modalities: ["audio"],
    instructions: realtimeInstructions(c),
    tools: REALTIME_TOOLS,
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
