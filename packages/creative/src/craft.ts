import { FAST_WPS, HOOK_MAX_SECONDS, HOOK_MAX_WORDS, REEL_MAX_SECONDS, REEL_TARGET_SECONDS, TARGET_WPS } from "./checks.js";

/**
 * The craft every storyboard follows, in one place. Four things read it, so no generation can skip it:
 *  - the writing model's prompt (apps/api/src/ai/structured.ts),
 *  - the still-image prompt (images.ts) and the video prompt (reel-plan.ts `shotPrompt`), through `CASTING_LINE`,
 *  - `direction()`, the brief built from the business and sent with every request before the model writes a word,
 *  - the project skill (.claude/skills/scout-storyboards/SKILL.md), whose rules block a test keeps equal to `renderCraftRules()`.
 * Pure: no model, no network. Adapted from the team's Hinglish ad-script skill; see docs/architecture/storyboard-craft.md.
 */

/** Who is in the frame. Scout's owners and their customers are Indian; the pictures have to look like them. */
export const CASTING_RULES: readonly string[] = [
  "This is for an Indian audience. Anyone who appears is Indian and looks like an everyday customer or owner of this business in its city, not a Western stock-photo model.",
  "Show the natural range of Indian skin tones, from wheatish to deep brown, as they really are, and let different tones share a frame. Never lighten, whiten or airbrush skin, never make the lightest skin the default or the aspirational one, and never write fair, light, pale, glowing-fair or whitening skin as a goal or a result (गोरा, गोरापन included). For skincare and beauty, show healthy, even-toned skin on every tone.",
  "Describe real skin and hair: visible texture, natural shadows, hair that is black to dark brown, ordinary grooming. Light the face softly with enough fill that deeper skin tones keep their detail and highlights do not wash them out.",
  "Dress and settings are the everyday ones of this city and business (kurta, saree, salwar, shirt and trousers, jeans and tee as fits; steel tumblers, plastic chairs, tube lights, mixed street light, ordinary signboards), clean and ordinary, not a staged Western café, a snowy street or a luxury set. No caricature of any region, religion or community.",
];

/** The craft rules, in the order the model is shown them. Numbers come from `checkStoryboard`, so the prompt and the checks cannot drift apart. */
export const CRAFT_RULES: readonly string[] = [
  `5 to 7 shots, 15 to ${REEL_TARGET_SECONDS} seconds in total (never over ${REEL_MAX_SECONDS}). Beats in this order where they fit: hook, problem, product, proof, offer, cta. The first shot is a hook that works in the first 3 seconds (seconds 2 to ${HOOK_MAX_SECONDS}, at most ${HOOK_MAX_WORDS} spoken words), and the last shot is a cta.`,
  "Whose idea: what the owner asked for comes first. Promote exactly the product, offer, occasion, message or mood they named, and invent the story around it; never swap it for a different ad. If they named nothing, you are the creative director: pick one offering and one true thing about this business, and invent your own concept.",
  "Choose ONE story format and commit to it: a mini-drama between two people (a doubting regular and the owner); a this-or-that face-off between two real offerings; guess-before-you-see; a short countdown or numbered list; the viewer's own POV from the street to the first bite or use; what people assume versus what really happens; one object's journey from being made to the customer's hands. Give it one person and one recurring object or detail the viewer can follow. Do not default to \"the shop was quiet, then we fixed it\".",
  "Shape of the story: hook, then tension that builds (a question, a doubt, a small problem), then a turn, then the payoff that answers the hook with the offering in use, then the call to action. Make it feel lived-in: a specific thing from this business's own offerings and customers beats a generic line every time.",
  "The hook uses ONE lever that fits the evidence: an absurd-but-harmless gag; a customer's doubt said out loud; a concrete number or price from the sources; the result first, then \"but it wasn't always like this\"; a numbered promise (\"3 reasons...\"); an everyday curiosity question; a this-or-that choice; \"guess what happens next\"; envy of the shop down the road (never named); a direct \"if you also...\" address. A hook that states a fact is a claim and needs its quote; a gag or a question is creative copy and does not.",
  "Hooks all the way through: the first shot opens a question the viewer wants answered, and the answer lands no earlier than the second-last shot. Every shot before the call to action pulls into the next one (a \"but...\", a reveal held back, a question, an action left half done), and one shot around the middle is a second hook: a twist, a surprise or a question to the viewer. Never promise something the reel does not show.",
  "The viewer plays along: at least one shot asks them to pick, guess or spot something, said aloud and short on screen. The call to action pairs the action (visit, order, WhatsApp) with one real question worth answering in the comments, such as a choice between two of this business's offerings. No engagement bait: never ask for likes, follows, shares, saves or tags, or for a \"comment YES\".",
  "One story, not separate slides: the voice-over read from first to last is one continuous piece of talk, each line picking up from the one before. Each shot's visual starts from where the last one ended (the same hand, cup, parcel or movement, now closer, further or a step later), with the same person, clothes, place and light. Every picture is drawn on its own, so name the recurring person and details the same way each time. Make the last visual echo the first, so a replay feels like it carries on.",
  "Only this business: every shot carries something that belongs to it (a named offering, its city, a customer's words, or a thing seen in its photos). If a line would work for any shop, rewrite it.",
  "One line, one shot. Each shot has one spoken line (a short clause or two, joined by commas, the way a shopkeeper talks, not an essay) and its \"visual\" shows what that line says at that moment, literally. A line in the past tense (\"pehle\", \"earlier\", \"we tried\") needs a flashback visual, not today's scene. A quiet or failing moment is a pause on a plain frame (an empty counter, a still fan), never slapstick or a falling camera.",
  `Pacing: people speak about ${TARGET_WPS} words a second. A shot's voiceover must be no longer than ${TARGET_WPS} times its "seconds" in words (a 4-second shot holds about 10 words), and never more than 22. Count before you write "seconds". The reel's total is the sum of the shots.`,
  "Write the voiceover in the requested language: \"hi-IN\" is natural spoken Hindi in Devanagari as a small-shop owner or customer would say it, using everyday words (दुकान, ग्राहक, भीड़, माल, हिसाब, बस, मतलब, और तो और) and keeping the English words people really say (reel, Google, Instagram, order, WhatsApp, offer); \"en-IN\" is plain Indian English. Short spoken clauses, no corporate words. Use the business's tone. Write numbers as numerals on screen and as words that sound right when spoken.",
  "Visuals: whoever holds a phone sees its screen. No police, guards or weapons, no real brands or logos, no celebrity lookalikes, no fake search-engine or app screens, no emojis, and no text inside the image: words belong in \"onScreenText\".",
  "\"onScreenText\" is a short band (2 to 6 words) only where the picture needs it (a price, a name, a question). It must read with the sound off, and must not repeat the whole voiceover.",
];

/** One sentence for an image or video model: it never sees the storyboard prompt, so the casting rules travel with every picture request. */
export const CASTING_LINE =
  "People are Indian, everyday customers or owners of this city, with a natural range of Indian skin tones from wheatish to deep brown shown true, never lightened or airbrushed, with real skin texture and soft light that keeps detail in deeper tones. Everyday Indian dress, shops and streets, not a Western stock-photo set, and no caricature of any region, religion or community.";

/** Everything the model must follow, as the bullet list the prompt uses. */
export const renderCraftRules = (): string => [...CRAFT_RULES, ...CASTING_RULES].map((r) => `- ${r}`).join("\n");

/** What the model is told about the place, before it writes: derived from the profile, never from the model. */
export interface Direction {
  audience: string;
  place: string;
  cast: string;
  pace: string;
}

export function direction(business: { city?: string; category?: string; audience?: string }): Direction {
  const place = business.city?.trim() ? `${business.city.trim()}, India` : "an Indian city";
  return {
    audience: business.audience?.trim() || `customers of a ${business.category?.trim() || "small"} business in ${place}`,
    place,
    cast: `Indian people as they really look in ${place}: a natural range of skin tones from wheatish to deep brown, never lightened; everyday dress and settings of that city.`,
    pace: `about ${TARGET_WPS} spoken words a second; a line over ${FAST_WPS} is too fast`,
  };
}
