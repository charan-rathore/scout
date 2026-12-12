import { FAST_WPS, HOOK_MAX_SECONDS, HOOK_MAX_WORDS, REEL_MAX_SECONDS, REEL_TARGET_SECONDS, SCENE_MAX_SECONDS, SCENE_MIN_SECONDS, SHOTS_MAX, SHOTS_MIN, TARGET_WPS } from "./checks.js";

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

/** The ways a reel can tell its story. One per reel; `sparks` draws from the same list. */
export const STORY_FORMATS: readonly string[] = [
  "a mini-drama between two people, a doubting regular and the owner",
  "a this-or-that face-off between two real offerings",
  "guess-before-you-see",
  "a short countdown or numbered list",
  "the viewer's own POV from the street to the first bite or use",
  "what people assume versus what really happens",
  "one object's journey from being made to the customer's hands",
  "the shop's own things talking: a tawa, a chair, a weighing scale or a measuring tape tells what it sees all day",
  "a playful complaint that turns into praise: someone opens annoyed at what they have been missing, and it turns out to be this",
  "a detective trail: the narrator notices a smell, a parcel or a habit, follows it, and it leads to this shop",
  "a warm elder's tip: an everyday puzzle, explained with small examples, that ends at this counter",
  "rewind: the payoff first, then back to the moment it started",
];

/** Openings that need no evidence: a gag, a question or an address. These are safe to suggest for any shop. */
export const COPY_HOOKS: readonly string[] = [
  "an absurd-but-harmless gag, already happening in the first frame",
  "one of the shop's things complaining or boasting",
  "an everyday curiosity question",
  "a this-or-that choice",
  "\"guess what happens next\"",
  "a friendly warning (\"before you order, see this\")",
  "something held back until the end (\"what is in this box, last\")",
  "a confession (\"I should not be telling you this\")",
  "a small daily annoyance everyone recognises",
  "envy of the shop down the road (never named)",
  "a direct \"if you also...\" address",
];

/** Openings that state a fact, so each needs its quote from the sources. The first is the one to reach for when research has it. */
export const FACT_HOOKS: readonly string[] = [
  "what buyers here are looking for right now, from the research (a rising search, a question people keep asking, a price they compare, an angle many ads run), asked back as an excited question or said as a surprising fact",
  "a customer's doubt said out loud",
  "a concrete number or price from the sources",
  "the result first, then \"but it wasn't always like this\"",
  "a numbered promise (\"3 reasons...\")",
];

/** A starting point for one concept: a story format and a way to open it. */
export interface Spark {
  format: string;
  hook: string;
}

/**
 * Three starting points drawn for one request, so that two reels for the same shop do not come out alike (a model left to itself
 * keeps reaching for the same safe story). No two share a format or an opening. `random` is injectable for tests.
 */
export function sparks(random: () => number = Math.random): Spark[] {
  const draw = (from: readonly string[]) => {
    const left = [...from];
    return () => left.splice(Math.min(left.length - 1, Math.floor(random() * left.length)), 1)[0]!;
  };
  const format = draw(STORY_FORMATS);
  const hook = draw(COPY_HOOKS);
  return [0, 1, 2].map(() => ({ format: format(), hook: hook() }));
}

/** The craft rules, in the order the model is shown them. Numbers come from `checkStoryboard`, so the prompt and the checks cannot drift apart. */
export const CRAFT_RULES: readonly string[] = [
  `${SHOTS_MIN} to ${SHOTS_MAX} shots, 20 to ${REEL_TARGET_SECONDS} seconds in total (never over ${REEL_MAX_SECONDS}). The first shot is a hook that works in the first 3 seconds (seconds 2 to ${HOOK_MAX_SECONDS}, at most ${HOOK_MAX_WORDS} spoken words); every other shot is ${SCENE_MIN_SECONDS} to ${SCENE_MAX_SECONDS} seconds, and the last shot is a cta. Fewer, longer shots read as one film; many short ones read as a slideshow.`,
  "This reel is an ad for this business, and it must deliver, in this order: (1) the hook; (2) the business's real product, named the way the business names it and shown being used, held, served or made, by the second shot at the latest; (3) the business itself: its counter, shelves, signboard, street or area, with its name said or shown at least once before the last shot; (4) proof: a customer's words or a checked fact; (5) the offer, only when the business data states one; (6) the call to action. Beats in this order where they fit: hook, product, proof, offer, cta; use a problem beat only when the hook is a pain this product fixes, and keep it short.",
  `The call to action names the business and where it is (its area or a landmark the data gives) out loud, and its "onScreenText" carries the business name exactly as written in business.name, so a viewer with the sound off still knows whom to visit. Then one action (visit, order, WhatsApp) and one real question.`,
  "Whose idea: what the owner asked for comes first. Promote exactly the product, offer, occasion, message or mood they named, and invent the story around it; never swap it for a different ad. If they named nothing, you are the creative director: pick one offering and one true thing about this business, and invent your own concept.",
  `Choose ONE story format and commit to it: ${STORY_FORMATS.join("; ")}. Give it one person (or one talking thing) and one recurring object or detail the viewer can follow. Do not default to "the shop was quiet, then we fixed it".`,
  "\"sparks\" are three starting points (a format and an opening) drawn at random for this request, so two reels for one shop do not come out alike. Before writing, privately sketch one concept from each; swap a spark only when it cannot work for this business or contradicts what the owner asked. Build the one a viewer is least likely to have seen that still only makes sense for this shop.",
  "Shape of the story: hook, then tension that builds (a question, a doubt, a small problem), then a turn, then the payoff that answers the hook with the offering in use, then the call to action. Make it feel lived-in: a specific thing from this business's own offerings and customers beats a generic line every time.",
  `The hook uses ONE lever. Start from demand: read research for what buyers here search for, ask, compare or doubt this week, and when one of those fits this business, open on it as a question asked with excitement or a surprising fact (a fact needs its claim). Use a copy lever only when research has nothing that fits. Openings that are creative copy: ${COPY_HOOKS.join("; ")}. Openings that state a fact and so need their quote: ${FACT_HOOKS.join("; ")}. Its line leads straight into the second shot's.`,
  "The hook is performed, not read. Its first frame shows one person mid-feeling and already moving: eyebrows up in surprise, an excited lean toward the lens, a hushed aside with a hand by the mouth, a sceptical squint at the product, a grin while holding something back. Name that expression and gesture in its \"visual\". Its words are said that way (a real question mark, an exclamation, a pause before the reveal), and its \"onScreenText\" is the shortest form of the same words, so it reads with the sound off. Never open on a logo, a \"welcome to\", or the payoff the hook is holding back: if the hook asks what is inside the box, the first frame shows the closed box and the answer comes later.",
  "Hooks all the way through: the first shot opens a question the viewer wants answered, and the answer lands no earlier than the second-last shot. Every shot before the call to action pulls into the next one (a \"but...\", a reveal held back, a question, an action left half done), and one shot around the middle is a second hook: a twist, a surprise or a question to the viewer. Never promise something the reel does not show.",
  "The viewer plays along: at least one shot asks them to pick, guess or spot something, said aloud and short on screen. The call to action pairs the action (visit, order, WhatsApp) with one real question worth answering in the comments, such as a choice between two of this business's offerings. No engagement bait: never ask for likes, follows, shares, saves or tags, or for a \"comment YES\".",
  "One story, not separate slides: the voice-over read from first to last is one continuous piece of talk, each line picking up from the one before. Each shot's visual starts from where the last one ended (the same hand, cup, parcel or movement, now closer, further or a step later), with the same person, clothes, place and light. Every picture is drawn on its own, so name the recurring person and details the same way each time. Make the last visual echo the first, so a replay feels like it carries on.",
  "Each shot is one continuous take filmed on a phone, in which one real action starts and finishes at real speed: a hand lifts the lid, a tray slides out, a bite is taken, a parcel is handed over. Write \"visual\" as that move, from how it starts to how it ends (\"starts on ..., ends on ...\"). Objects keep their state between shots (a box that was opened stays open, a sweet that was bitten stays bitten), nothing appears or vanishes, and no action is cut off half way. Change the framing from one shot to the next (wide, medium, close-up) so each join feels like the camera moving, not a jump.",
  "Real products, not imagined ones: when photos of the business are attached, the product and shop shots are built on what they show. Call a photographed product or the shopfront by its plain name (\"the kaju katli tray\", \"the shopfront\") and say what happens to it; do not re-describe its colours, shape, packaging or count, so the picture keeps the real one instead of inventing a look-alike.",
  "Only this business: every shot carries something that belongs to it (a named offering, its city, a customer's words, or a thing seen in its photos). If a line would work for any shop, rewrite it.",
  "Name the thing, not the category: this trade's own objects, sounds and habits (the steel dabba, chalk marks on a blouse piece, the last two pedhas in the tray), never \"quality\", \"best service\" or \"wide range\". The payoff is a picture that could only come from this kind of shop.",
  "One line, one shot. Each shot has one spoken line (a short clause or two, joined by commas, the way a shopkeeper talks, not an essay) and its \"visual\" shows what that line says at that moment, literally. A line in the past tense (\"pehle\", \"earlier\", \"we tried\") needs a flashback visual, not today's scene. A quiet or failing moment is a pause on a plain frame (an empty counter, a still fan), never slapstick or a falling camera.",
  `Pacing: people speak about ${TARGET_WPS} words a second. A shot's voiceover must be no longer than ${TARGET_WPS} times its "seconds" in words (a 4-second shot holds about 10 words), and never more than 22. Count before you write "seconds". The reel's total is the sum of the shots.`,
  "Write the voiceover in the requested language: \"hi-IN\" is natural spoken Hindi in Devanagari as a small-shop owner or customer would say it, using everyday words (दुकान, ग्राहक, भीड़, माल, हिसाब, बस, मतलब, और तो और) and keeping the English words people really say (reel, Google, Instagram, order, WhatsApp, offer); \"en-IN\" is plain Indian English. Short spoken clauses, no corporate words. Use the business's tone. Write numbers as numerals on screen and as words that sound right when spoken.",
  "Visuals: whoever holds a phone sees its screen. No police, guards or weapons, no real brands or logos, no celebrity lookalikes, no fake search-engine or app screens, no emojis, and no text inside the image: words belong in \"onScreenText\".",
  "\"onScreenText\" is a short band (2 to 6 words) only where the picture needs it (a price, a name, a question). It must read with the sound off, and must not repeat the whole voiceover.",
  `"hookOptions": two other openings for the same reel, each a different lever from the first shot and from each other, with its own visual (a person mid-feeling and moving, as for the hook), so the owner can choose. Each follows the hook's length limit and leads just as well into the second shot. They are creative copy: no customer quote, number, price or offer. Return none when the input has a fixed "hook".`,
  "\"otherIdeas\": the two concepts you sketched and did not build, one plain English sentence each (at most 30 words), each a clearly different story. Never propose a price, discount or offer the business data does not state.",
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
