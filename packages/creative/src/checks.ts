import type { Storyboard, StoryShot } from "@scout/contracts";

/**
 * A storyboard's self-check, as rules instead of a promise. The model is asked to hit these (see the storyboard prompt in
 * apps/api/src/ai/structured.ts); this says, shot by shot, whether it did. Pure: no model, no network, no clock. It never rewrites
 * a draft, it only reports, so the owner sees what to fix before paying for images and a render.
 */

/** Spoken words per second the pacing rule aims for. Above `FAST` a line cannot be said in its shot without rushing. */
export const TARGET_WPS = 2.6;
export const FAST_WPS = 3.2;
export const HOOK_MAX_SECONDS = 3;
export const HOOK_MAX_WORDS = 8;
/** The default reel is 15 to 30 s; the renderer refuses anything past 44 s. */
export const REEL_MIN_SECONDS = 15;
export const REEL_TARGET_SECONDS = 30;
export const REEL_MAX_SECONDS = 44;
/**
 * Fewer, longer shots. Each shot becomes one generated clip; a clip of 2 to 3 seconds has no room for an action to start and finish,
 * so a reel of seven of them plays as a run of fragments. Every shot after the hook holds one whole action.
 */
export const SHOTS_MIN = 4;
export const SHOTS_MAX = 6;
export const SCENE_MIN_SECONDS = 4;
export const SCENE_MAX_SECONDS = 8;

export type CheckLevel = "pass" | "warn";
export interface StoryCheck {
  id: "hook" | "engage" | "repeat" | "length" | "flow" | "pace" | "cta" | "brand" | "numbers" | "casting";
  level: CheckLevel;
  /** One plain sentence for the owner. */
  text: string;
  /** The shots it is about, when it is about particular shots. */
  shots?: number[];
}
export interface ShotPace {
  n: number;
  words: number;
  seconds: number;
  wordsPerSecond: number;
  /** The most words the shot can hold at the target pace. */
  room: number;
  fast: boolean;
}
export interface StoryReport {
  checks: StoryCheck[];
  pace: ShotPace[];
  totalSeconds: number;
  totalWords: number;
  /** True when every check passes. */
  clean: boolean;
}

/**
 * Words that ask for lighter skin or sell fairness ("fair skin", "lighter skin", "skin lighter", "glowing fair", "whitening cream", गोरापन). Skin-colour wording only:
 * "fair price", "pale yellow walls" and "teeth whitening" are fine. Scout's reels are for Indian customers of every skin tone, so a
 * script that treats lighter skin as the goal or the default is sent back, not shipped.
 */
const FAIRNESS = new RegExp(
  [
    String.raw`\bfair(?:ness|[- ]skin(?:ned)?|[- ]complexion|[- ]toned?|[- ]faced?)\b`,
    String.raw`\b(?:glowing|radiant|bright)[- ]fair\b`,
    String.raw`\b(?:light(?:er)?|pale(?:r)?|fair(?:er)?|whiter|porcelain|milky|snow[- ]white)[- ](?:skin(?:ned)?|complexion|toned?|faced?)\b`,
    // Skin changing colour, by construction only: "make her skin look lighter", "skin to get fairer", "skin lighter". A bare gap would
    // also catch "deep brown skin wears a lighter kurta".
    String.raw`\b(?:make|makes|making|get|gets|getting|want|wants|turn|turns|turning)\b\W+(?:\w+\W+){0,2}skin\W+(?:(?:to|will|can|that|which|look|looks|looking|appear|appears|become|becomes|get|gets|go|goes)\W+){0,3}(?:lighter|fairer|whiter|paler)\b`,
    String.raw`\bskin\W+(?:(?:to|will|can|that|which)\W+)*(?:look|looks|looking|appear|appears|become|becomes|get|gets|getting|turn|turns|go|goes|grow|grows)\W+(?:(?:a|lot|much|visibly|noticeably|even|so|way|bit|little|shade|shades|tone|tones)\W+){0,3}(?:lighter|fairer|whiter|paler)\b`,
    String.raw`\bskin\s+(?:lighter|fairer|whiter|paler)\b`,
    String.raw`\bskin[- ]?(?:whiten|lighten|bleach)\w*`,
    String.raw`\b(?:whiten|lighten|bleach)(?:s|es|ing|ed)?\b[^.]{0,20}\b(?:skin|face|complexion)\b`,
    String.raw`\bgor(?:a|i|apan)\b`,
    String.raw`(?<![\p{L}\p{M}])गोर(?:ा|ी|े|ापन)(?![\p{L}\p{M}])`,
  ].join("|"),
  "giu",
);

/** The skin-colour wording found in `text` (the matched phrases, lower-cased). Empty when the text is clean. */
export function castingProblems(...texts: Array<string | undefined>): string[] {
  const found = new Set<string>();
  for (const text of texts) for (const m of text?.matchAll(FAIRNESS) ?? []) found.add(m[0].trim().toLowerCase());
  return [...found];
}

/**
 * Asking for the engagement itself ("like and share", "tag 3 friends", "comment YES"). Instagram shows such posts to fewer people, so
 * the reel asks a real question instead. A question about the shop ("which would you pick?") is not this.
 */
const BAIT = new RegExp(
  [
    String.raw`\b(?:like|follow|subscribe)\s+(?:and|&|karo|karein|kijiye|for\s+more)\b`,
    String.raw`\b(?:and|&)\s+(?:like|follow|subscribe)\b`,
    String.raw`\bshare\s+(?:karo|karein|kijiye|this\s+(?:reel|video))\b`,
    String.raw`\btag\s+(?:\w+\s+){0,2}(?:friends?|someone|dost(?:on)?)\b`,
    String.raw`\bcomment\s+["'“]?(?:yes|done|[0-9])\b`,
    String.raw`(?:लाइक|शेयर|फ़ॉलो|फॉलो|सब्सक्राइब|टैग)\s*(?:करें|करो|कीजिए|कीजिये)`,
  ].join("|"),
  "iu",
);

/** Does the text ask for the engagement itself? */
export const asksForEngagement = (text: string): boolean => BAIT.test(text);

/** Words as a listener hears them: runs of letters or digits, in any script. "₹500" and "30,000" are one word each. */
export function spokenWords(text: string): number {
  return text.trim().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

const HAS_NUMBER = /[0-9०-९]|₹|\b(?:rs\.?|rupees?|rupaye|hazaar|hazar|lakh)\b|रुपये|हज़ार|हजार|लाख|प्रतिशत|%/iu;

/** Does the text state a number or a price? */
export const statesNumber = (text: string): boolean => HAS_NUMBER.test(text);

const list = (ns: number[]) => ns.map((n) => `shot ${n}`).join(", ").replace(/shot (\d+), shot (\d+)$/, "shots $1 and $2");

/** Lower-case letters and digits only, so "Ajanta Sweets" matches "AJANTA  sweets!" in a band. */
const squash = (s: string) => s.toLocaleLowerCase("en-IN").replace(/[^\p{L}\p{N}]+/gu, "");

/** Does the closing band name the business? A name in another script than the band's is not matched; the band uses the name as written. */
export const namesBusiness = (text: string | undefined, name: string): boolean => Boolean(text && squash(name) && squash(text).includes(squash(name)));

/** The questions a line asks, squashed, so "पहले कौन-सी चटनी?" and "पहले कौन सी चटनी?" are the same question. */
const questions = (text: string) => (text.match(/[^.!?？।]*[?？]/gu) ?? []).map(squash).filter((q) => q.length >= 6);

/** Shots that repeat an earlier shot's on-screen label or ask a question an earlier shot already asked. */
export function repeats(shots: Pick<StoryShot, "n" | "voiceover" | "onScreenText">[]): number[] {
  const labels = new Set<string>(), asked = new Set<string>(), out: number[] = [];
  for (const s of [...shots].sort((a, b) => a.n - b.n)) {
    const label = s.onScreenText ? squash(s.onScreenText) : "";
    const qs = questions(s.voiceover);
    if ((label && labels.has(label)) || qs.some((q) => asked.has(q) || [...asked].some((a) => a.includes(q) || q.includes(a)))) out.push(s.n);
    if (label) labels.add(label);
    qs.forEach((q) => asked.add(q));
  }
  return out;
}

/** `business` is the shop's name as written in its profile; without it the brand check is skipped. */
export function checkStoryboard(board: Pick<Storyboard, "shots">, o: { business?: string } = {}): StoryReport {
  const shots: StoryShot[] = [...board.shots].sort((a, b) => a.n - b.n);
  const checks: StoryCheck[] = [];
  const first = shots[0];

  // Hook: the first beat is a hook, short enough to land inside three seconds.
  if (first) {
    const words = spokenWords(first.voiceover);
    const problems: string[] = [];
    if (first.beat !== "hook") problems.push("does not open with a hook");
    if (first.seconds > HOOK_MAX_SECONDS) problems.push(`runs ${first.seconds} s (aim for ${HOOK_MAX_SECONDS} or less)`);
    if (words > HOOK_MAX_WORDS) problems.push(`has ${words} words (aim for ${HOOK_MAX_WORDS} or fewer)`);
    checks.push(problems.length
      ? { id: "hook", level: "warn", text: `The first shot ${problems.join(" and ")}.`, shots: [first.n] }
      : { id: "hook", level: "pass", text: `The hook is ${first.seconds} s and ${words} words, so it lands before the first swipe.`, shots: [first.n] });
  }

  // No engagement bait. A question for the viewer is welcome but not required: a reel that shows its proof plainly needs none.
  const said = (s: StoryShot) => `${s.voiceover} ${s.onScreenText ?? ""}`;
  const bait = shots.filter((s) => BAIT.test(said(s))).map((s) => s.n);
  const asks = shots.filter((s) => /[?？]/.test(said(s))).map((s) => s.n);
  if (shots.length) checks.push(
    bait.length ? { id: "engage", level: "warn", text: `${list(bait)} ${bait.length === 1 ? "asks" : "ask"} for likes, shares, follows or tags. Instagram shows those to fewer people, so ask a real question instead.`, shots: bait }
    : asks.length ? { id: "engage", level: "pass", text: "It asks the viewer something, without begging for likes.", shots: asks }
    : { id: "engage", level: "pass", text: "It never begs for likes, shares or follows." },
  );

  // Every shot says something new: the same question or label twice reads as a loop, not a story.
  const repeated = repeats(shots);
  if (shots.length) checks.push(repeated.length
    ? { id: "repeat", level: "warn", text: `${list(repeated)} ${repeated.length === 1 ? "repeats" : "repeat"} a question or label from an earlier shot. Give each shot something new to show or say.`, shots: repeated }
    : { id: "repeat", level: "pass", text: "Every shot brings something new." });

  // Length.
  const totalSeconds = shots.reduce((t, s) => t + s.seconds, 0);
  const totalWords = shots.reduce((t, s) => t + spokenWords(s.voiceover), 0);
  checks.push(
    totalSeconds > REEL_MAX_SECONDS ? { id: "length", level: "warn", text: `${totalSeconds} s is past the ${REEL_MAX_SECONDS} s the renderer allows. Cut a shot or shorten the lines.` }
    : totalSeconds > REEL_TARGET_SECONDS ? { id: "length", level: "warn", text: `${totalSeconds} s is longer than the ${REEL_TARGET_SECONDS} s a reel like this holds attention for.` }
    : totalSeconds < REEL_MIN_SECONDS ? { id: "length", level: "warn", text: `${totalSeconds} s is short; the renderer will stretch it to ${REEL_MIN_SECONDS} s with holds.` }
    : { id: "length", level: "pass", text: `${totalSeconds} s in ${shots.length} shots.` },
  );

  // Flow: each shot after the hook is long enough for one action to start and finish, and there are not so many that it plays as fragments.
  const brief = shots.slice(1).filter((s) => s.seconds < SCENE_MIN_SECONDS).map((s) => s.n);
  if (shots.length) checks.push(
    shots.length > SHOTS_MAX ? { id: "flow", level: "warn", text: `${shots.length} shots is a lot for one reel; it will feel like a slideshow. Merge some into ${SHOTS_MAX} or fewer longer takes.` }
    : brief.length ? { id: "flow", level: "warn", text: `${list(brief)} ${brief.length === 1 ? "is" : "are"} under ${SCENE_MIN_SECONDS} s, too short for an action to finish, so the cut feels abrupt. Give ${brief.length === 1 ? "it" : "them"} more time or merge with the next shot.`, shots: brief }
    : { id: "flow", level: "pass", text: `Every shot after the hook holds one whole action (${SCENE_MIN_SECONDS} s or more).` },
  );

  // Pace: every line has to be sayable inside its shot.
  const pace: ShotPace[] = shots.map((s) => {
    const words = spokenWords(s.voiceover);
    return { n: s.n, words, seconds: s.seconds, wordsPerSecond: Math.round((words / s.seconds) * 10) / 10, room: Math.floor(s.seconds * TARGET_WPS), fast: words / s.seconds > FAST_WPS };
  });
  const rushed = pace.filter((p) => p.fast);
  checks.push(rushed.length
    ? { id: "pace", level: "warn", text: `${list(rushed.map((p) => p.n))} ${rushed.length === 1 ? "has" : "have"} more words than can be said in the time. Trim the line or give the shot more seconds.`, shots: rushed.map((p) => p.n) }
    : { id: "pace", level: "pass", text: `Every line can be said at an easy pace (about ${TARGET_WPS} words a second).` });

  // The last shot asks for something.
  const last = shots.at(-1);
  if (last) checks.push(last.beat === "cta"
    ? { id: "cta", level: "pass", text: "It ends on a call to action.", shots: [last.n] }
    : { id: "cta", level: "warn", text: `It ends on a ${last.beat} shot; the viewer is never told what to do next.`, shots: [last.n] });

  // Brand: the last shot's band names the business, so the reel advertises someone a muted viewer can find.
  const business = o.business?.trim();
  if (last && business) checks.push(namesBusiness(last.onScreenText, business)
    ? { id: "brand", level: "pass", text: `The last shot shows the name ${business}.`, shots: [last.n] }
    : { id: "brand", level: "warn", text: `The last shot never shows the name ${business}, so a viewer with the sound off does not know whom to visit.`, shots: [last.n] });

  // A number or price spoken or shown with no source behind it is an invented fact unless the owner gave it.
  const unsourced = shots.filter((s) => !s.claims.length && HAS_NUMBER.test(`${s.voiceover} ${s.onScreenText ?? ""}`)).map((s) => s.n);
  checks.push(unsourced.length
    ? { id: "numbers", level: "warn", text: `${list(unsourced)} ${unsourced.length === 1 ? "mentions" : "mention"} a number or price with no source. Check it against the business before you post.`, shots: unsourced }
    : { id: "numbers", level: "pass", text: "No number or price appears without a source." });

  // Casting: nothing in the script treats lighter skin as the goal or the default.
  const colourist = shots.flatMap((s) => (castingProblems(s.visual, s.voiceover, s.onScreenText).length ? [s.n] : []));
  checks.push(colourist.length
    ? { id: "casting", level: "warn", text: `${list(colourist)} ${colourist.length === 1 ? "asks" : "ask"} for fair or lighter skin. Scout shows every Indian skin tone as it is, so rewrite ${colourist.length === 1 ? "it" : "them"}.`, shots: colourist }
    : { id: "casting", level: "pass", text: "No shot asks for fair or lighter skin." });

  return { checks, pace, totalSeconds, totalWords, clean: checks.every((c) => c.level === "pass") };
}
