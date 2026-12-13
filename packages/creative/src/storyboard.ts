import { randomUUID } from "node:crypto";
import { HookOption, Storyboard, StoryShot, type BusinessProfile, type EvidenceView, type InvestigationView, type StoryCast, type StoryClaim } from "@scout/contracts";
import { norm, quoteIndex } from "@scout/onboarding";
import { FAST_WPS, HOOK_MAX_SECONDS, TARGET_WPS, asksForEngagement, castingProblems, namesBusiness, spokenWords, statesNumber } from "./checks.js";
import type { GeneratedImage } from "./images.js";
import { direction, sparks, type Direction, type Spark } from "./craft.js";
import { requestLanguage } from "./language.js";

export class StoryboardError extends Error {}

/** What the model is shown: the business, the research, the idea. Retrieved text only, trimmed. */
/** What Scout remembers about this shop (MEM-01): the owner's own facts and words, and the hooks already used. */
export interface ShopContext {
  told: string[];
  avoid: string[];
  asked: string[];
  usedHooks: string[];
  results: string[];
}

export interface StoryboardInput {
  /** What the owner told Scout and did before. */
  memory?: ShopContext;
  language: "hi-IN" | "en-IN";
  /** What the owner asked this ad to be, in their words. Absent when they did not say: the writer then invents the concept. */
  idea?: string;
  /** The reel's first line, fixed by this week's move: write the rest to follow it. */
  hook?: string;
  /** Fixed before the model writes (craft.ts `direction`): who is in the frame, where, and how fast they speak. Every request carries it. */
  direction: Direction;
  /** Three starting points drawn for this request (craft.ts `sparks`): one concept is sketched from each, and one is built. */
  sparks: Spark[];
  /** Other businesses the script must never name (the shop's rivals on its street). Context only, never content. */
  avoid?: string[];
  business: {
    name: string;
    category?: string;
    summary?: string;
    offerings: string[];
    priceRange?: BusinessProfile["priceRange"];
    audience?: string;
    tone?: string;
    city?: string;
    languages: string[];
    customerVoice: Array<{ theme: string; sentiment: string; quotes: string[] }>;
  };
  /** Present only on the second try: the first draft's factual claims that could not be verified, and the draft itself, so the model edits instead of starting over. */
  repair?: { dropped: Array<{ shot: number; claim: string }>; previous: Array<{ n: number; beat: string; visual: string; voiceover: string; onScreenText?: string }> };
  research: {
    /** What the owner asked Scout to research. A spoken ad direction arrives here, so the writer reads it when there is no `idea`. */
    question: string;
    subject: string;
    angles: string[];
    evidence: Array<{ id: string; kind: string; title: string; snippet: string; brand?: string; platform?: string }>;
    insights: string[];
  };
}
export interface StoryboardModel {
  readonly name: string;
  /** `photos` are the business's own reference photos; a writer that cannot see pictures ignores them. */
  write(input: StoryboardInput, photos?: GeneratedImage[]): Promise<unknown>;
}

interface RawClaim { text: string; source: string; evidenceId?: string; quote: string }
interface RawShot { beat: string; seconds?: number; visual?: string; voiceover?: string; onScreenText?: string; claims: RawClaim[]; malformedClaims: number }

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : undefined);

/**
 * Read what the model wrote without being all-or-nothing. A `null` for an unknown field, a number as a string, or one malformed claim must not
 * discard a whole storyboard (strict validation did exactly that to a complete profile on the live site). Shots and claims are read one by one;
 * a claim that is not even shaped like a claim is counted as dropped.
 */
export function readProposal(raw: unknown): { title?: string; concept?: string; cast?: StoryCast; shots: RawShot[]; hookOptions: unknown[]; otherIdeas: unknown[] } | undefined {
  if (!isRecord(raw) || !Array.isArray(raw.shots)) return undefined;
  const shots: RawShot[] = [];
  for (const s of raw.shots.slice(0, 40)) {
    if (!isRecord(s) || !str(s.beat)) continue;
    const claims: RawClaim[] = [];
    let malformedClaims = 0;
    for (const c of Array.isArray(s.claims) ? s.claims : []) {
      if (isRecord(c) && str(c.text) && str(c.source) && str(c.quote)) claims.push({ text: c.text as string, source: c.source as string, quote: c.quote as string, ...(str(c.evidenceId) ? { evidenceId: c.evidenceId as string } : {}) });
      else malformedClaims++;
    }
    const seconds = typeof s.seconds === "number" ? s.seconds : typeof s.seconds === "string" && Number.isFinite(Number(s.seconds)) ? Number(s.seconds) : undefined;
    shots.push({ beat: s.beat as string, seconds, visual: str(s.visual)?.trim(), voiceover: str(s.voiceover)?.trim(), onScreenText: str(s.onScreenText)?.trim(), claims, malformedClaims });
  }
  const some = (v: unknown) => (Array.isArray(v) ? v.slice(0, 8) : []);
  const presenter = isRecord(raw.cast) ? str(raw.cast.presenter)?.trim().slice(0, 400) : undefined;
  const voice = isRecord(raw.cast) ? str(raw.cast.voice)?.trim().slice(0, 200) : undefined;
  const cast = presenter && voice ? { presenter, voice } : undefined;
  return { title: str(raw.title)?.trim().slice(0, 120), concept: str(raw.concept)?.trim().slice(0, 400), ...(cast ? { cast } : {}), shots, hookOptions: some(raw.hookOptions), otherIdeas: some(raw.otherIdeas) };
}

const VISIBLE = new Set(["active", "reused", "preserved"]);
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s);

/** Trim the profile and the research to what the model needs. Exported so the prompt's input is testable. */
export function storyboardInput(profile: BusinessProfile, view: InvestigationView, opts: { language: "hi-IN" | "en-IN"; idea?: string; memory?: ShopContext; random?: () => number }): StoryboardInput {
  const visible = view.evidence.filter((e) => VISIBLE.has(e.applicability));
  // Rising searches are what a hook opens on (TREND-01), but they come last in the plan: keep up to six of them in the 24 the
  // writer sees, ahead of the 25th ad or post, and leave everything else in its order.
  const trends = new Set(visible.filter((e) => e.taskKind === "search_trends").slice(0, 6));
  const others = visible.filter((e) => !trends.has(e)).slice(0, 24 - trends.size);
  const shown = new Set([...trends, ...others]);
  const evidence = visible
    .filter((e) => shown.has(e))
    .map((e) => ({ id: e.id, kind: e.taskKind, title: clip(e.title, 140), snippet: clip(e.snippet, 260), brand: e.attributes.brand, platform: e.attributes.platform }));
  return {
    language: opts.language,
    direction: direction({ city: profile.location?.city, category: profile.category, audience: profile.audience }),
    sparks: sparks(opts.random),
    ...(opts.idea?.trim() ? { idea: clip(opts.idea.trim(), 400) } : {}),
    business: {
      name: profile.name,
      category: profile.category,
      summary: profile.summary,
      offerings: profile.offerings,
      priceRange: profile.priceRange,
      audience: profile.audience,
      tone: profile.tone,
      city: profile.location?.city,
      languages: profile.languages,
      customerVoice: profile.customerVoice.map((t) => ({ theme: t.theme, sentiment: t.sentiment, quotes: t.quotes.map((q) => q.text) })),
    },
    research: { question: clip(view.revision.scope.objective, 400), subject: view.revision.scope.category, angles: view.revision.scope.topics, evidence, insights: view.insights.map((i) => i.text) },
    ...(opts.memory ? { memory: opts.memory } : {}),
  };
}

/** The numbers a line states ("Rs 1,250" and "4.5" count as 1250 and 4.5). A claim may not state a number its own quote does not carry. */
const numbersIn = (t: string) => new Set((t.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => String(Number(n.replace(/,/g, "")))));
const numbersBacked = (text: string, quote: string) => { const q = numbersIn(quote); return [...numbersIn(text)].every((n) => q.has(n)); };

/** Keep a claim only if its words are really in what it cites, and it states no number the quote does not carry. Returns the claim, or undefined when it cannot be backed. */
export function verifyClaim(
  c: { text: string; source: string; evidenceId?: string; quote: string },
  evidence: ReadonlyMap<string, Pick<EvidenceView, "title" | "snippet">>,
  profile: Pick<BusinessProfile, "customerVoice">,
): StoryClaim | undefined {
  if (!numbersBacked(c.text, c.quote)) return undefined;
  if (c.source === "evidence") {
    const ev = c.evidenceId ? evidence.get(c.evidenceId) : undefined;
    if (!ev || quoteIndex(c.quote, [`${ev.title}\n${ev.snippet}`]) < 0) return undefined;
    return { text: clip(c.text, 300), source: "evidence", evidenceId: c.evidenceId, quote: clip(c.quote, 400) };
  }
  if (c.source === "customer_voice") {
    if (quoteIndex(c.quote, profile.customerVoice.flatMap((t) => t.quotes.map((q) => q.text))) < 0) return undefined;
    return { text: clip(c.text, 300), source: "customer_voice", quote: clip(c.quote, 400) };
  }
  return undefined;
}

export interface BuildStoryboardOptions {
  projectId: string;
  profile: BusinessProfile;
  view: InvestigationView;
  model: StoryboardModel;
  language?: "hi-IN" | "en-IN";
  idea?: string;
  /** The business's own reference photos, for the writer to build its visuals around. */
  photos?: GeneratedImage[];
  /** This week's move hook (MOVE-02): becomes the first line of the first shot, whatever the model wrote. */
  hook?: string;
  /**
   * The real review the hook's words come from (STREET-03, the street report's example for the phrase). When the hook's words are in it,
   * the hook shot keeps it as a `customer_voice` claim; otherwise the hook stays creative copy with no claim.
   */
  hookQuote?: string;
  /**
   * Businesses the script must not name: the shop's rivals (STREET-03). The model is told; a shot that still names one is sent back with
   * the repair, and dropped if the rewrite names it too. Names shorter than 4 letters, generic words and the shop's own name are ignored.
   */
  avoidNames?: readonly string[];
  now?: () => Date;
  /** Ask the model once to fix lines whose claims could not be verified. Default on. */
  repair?: boolean;
  onWarn?: (message: string) => void;
  /** What Scout remembers about this shop (MEM-01). */
  memory?: ShopContext;
  /** Draws the sparks. Injectable for tests. */
  random?: () => number;
}

interface Draft {
  hookOptions: unknown[];
  otherIdeas: unknown[];
  title?: string;
  concept?: string;
  cast?: StoryCast;
  shots: StoryShot[];
  verified: number;
  dropped: number;
  droppedClaims: Array<{ shot: number; claim: string }>;
}

function toDraft(raw: unknown, view: InvestigationView, profile: BusinessProfile): Draft {
  const read = readProposal(raw);
  if (!read) throw new StoryboardError("The model did not return a storyboard.");
  // Only evidence the investigation currently shows can back a claim: a card the user excluded (over the price cap, say) cannot.
  const byId = new Map(view.evidence.filter((e) => VISIBLE.has(e.applicability)).map((e) => [e.id, e]));
  const draft: Draft = { title: read.title, concept: read.concept, ...(read.cast ? { cast: read.cast } : {}), hookOptions: read.hookOptions, otherIdeas: read.otherIdeas, shots: [], verified: 0, dropped: 0, droppedClaims: [] };
  for (const s of read.shots) {
    const claims: StoryClaim[] = [];
    const lost: string[] = [];
    for (const c of s.claims) {
      const ok = verifyClaim(c, byId, profile);
      if (ok) claims.push(ok);
      else lost.push(c.text);
    }
    const shot = StoryShot.safeParse({
      n: draft.shots.length + 1,
      beat: s.beat,
      seconds: Math.min(15, Math.max(1, Math.round(s.seconds ?? 4))),
      visual: s.visual,
      voiceover: s.voiceover,
      ...(s.onScreenText ? { onScreenText: clip(s.onScreenText, 80) } : {}),
      claims: claims.slice(0, 3),
    });
    if (!shot.success) {
      draft.dropped += claims.length + lost.length + s.malformedClaims; // a shot we cannot use takes its claims with it
      continue;
    }
    draft.dropped += lost.length + s.malformedClaims;
    for (const text of lost) draft.droppedClaims.push({ shot: shot.data.n, claim: text });
    if (s.malformedClaims) draft.droppedClaims.push({ shot: shot.data.n, claim: "(a claim that was not in the required shape)" });
    draft.verified += shot.data.claims.length;
    draft.shots.push(shot.data);
    if (draft.shots.length === 8) break;
  }
  if (draft.shots.length < 3) throw new StoryboardError("The model did not return a usable storyboard. Try again.");
  return draft;
}

/**
 * The first line is the move's hook, in the customers' own words: the model's opening is replaced, not trusted. The hook is creative
 * copy, not a claim, so the claims the model hung on the replaced line go with it (and leave the verified count).
 */
function withHook(draft: Draft, hook: string, quote?: string): Draft {
  const first = draft.shots[0]!;
  // STREET-03: when the hook's words are in a real review, that review backs it. Otherwise the hook stays copy, with no claim.
  const claims: StoryClaim[] = quote ? [{ text: clip(`Customers' own words: "${hook}"`, 300), source: "customer_voice", quote: clip(quote, 400) }] : [];
  const shots = [{ ...first, beat: "hook" as const, voiceover: hook, claims }, ...draft.shots.slice(1)];
  return { ...draft, shots, verified: draft.verified - first.claims.length + claims.length };
}

/**
 * After the repair: a shot that still names a rival is dropped (its claims with it). The move's hook shot is never dropped, since the reel
 * promised to open with it: a rival in its on-screen text loses the text, a rival in its visual gets `hookVisual` instead. A hook line that
 * itself names a rival cannot be rewritten, so the reel is refused rather than shipped without its opening.
 */
function withoutRivals(draft: Draft, names: readonly string[], hookVisual?: string): Draft {
  if (!names.length) return draft;
  let { verified, dropped } = draft;
  const kept: StoryShot[] = [];
  draft.shots.forEach((s, k) => {
    if (!namedRival(shotTexts(s), names)) return void kept.push(s);
    if (k === 0 && hookVisual !== undefined) {
      if (namedRival([s.voiceover], names) || namedRival([hookVisual], names)) throw new StoryboardError("This week's hook names another shop, so Scout won't put it in a reel.");
      const { onScreenText, ...rest } = s;
      return void kept.push({
        ...rest,
        ...(onScreenText && !namedRival([onScreenText], names) ? { onScreenText } : {}),
        visual: namedRival([s.visual], names) ? hookVisual : s.visual,
      });
    }
    verified -= s.claims.length;
    dropped += s.claims.length;
  });
  if (kept.length < 3) throw new StoryboardError("Scout could not write this reel without naming another shop. Try again.");
  return { ...draft, verified, dropped, shots: kept.map((s, k) => ({ ...s, n: k + 1 })) };
}

/**
 * The reel advertises this business, so its closing band always carries the name as the profile writes it: a muted viewer has to know
 * whom to visit. The writer is asked to do this; when it did not, the name goes in front of its band, or replaces a band too long to share.
 */
export function withBusinessName(shots: StoryShot[], name: string): StoryShot[] {
  const brand = name.trim().replace(/\s+/g, " ").slice(0, 80);
  const last = shots.at(-1);
  if (!brand || !last || namesBusiness(last.onScreenText, brand)) return shots;
  const joined = last.onScreenText ? `${brand} · ${last.onScreenText}` : brand;
  return [...shots.slice(0, -1), { ...last, onScreenText: joined.length <= 80 ? joined : brand }];
}

/** Are the hook's words in the review, in order? Phrases are word pairs with filler words dropped ("service ... slow"). */
export function hookInReview(hook: string, review: string): boolean {
  if (quoteIndex(hook, [review]) >= 0) return true;
  const want = norm(hook).split(" ").filter(Boolean);
  if (!want.length) return false;
  let k = 0;
  for (const w of norm(review).split(" ")) if (w === want[k] && ++k === want.length) return true;
  return false;
}

const GENERIC = new Set([
  "the", "and", "bakery", "bakers", "bakehouse", "cake", "cakes", "cafe", "café", "coffee", "tea", "house", "restaurant", "salon", "sweets",
  "mithai", "boutique", "store", "shop", "kitchen", "food", "foods", "hotel", "dhaba", "parlour", "parlor", "studio", "corner", "point", "centre", "center",
]);

/**
 * The names a script could use for each rival, normalised: the title before a separator ("Glen's Bakehouse - HSR Layout" ->
 * "glen s bakehouse"), and, when two or more words are left, the same without a leading "the" or trailing generic or area words
 * ("Kaapi Katte Café" -> "kaapi katte", "Filter House Indiranagar" -> "filter house"). A single leftover word is not used ("Nimbu Café"
 * stays whole: "nimbu" alone is just lemon). Generic-only names, names under 4 letters and anything overlapping the shop's own name are
 * left out. `area` is the shop's address and city, whose words count as area words.
 */
export function rivalNames(titles: readonly string[], ownName: string, area = ""): string[] {
  const own = norm(ownName);
  const areaWords = new Set(norm(area).split(" ").filter((w) => w.length > 2));
  const out = new Set<string>();
  const usable = (n: string) => n.replace(/\s/g, "").length >= 4 && !n.split(" ").every((w) => GENERIC.has(w)) && !(own && (own.includes(n) || n.includes(own)));
  for (const t of titles) {
    const core = norm(t.split(/\s[-–—|:]\s|[|,(]/)[0] ?? "");
    if (!usable(core)) continue;
    out.add(core);
    const words = core.split(" ");
    if (words[0] === "the") words.shift();
    while (words.length > 2 && (GENERIC.has(words.at(-1)!) || areaWords.has(words.at(-1)!))) words.pop();
    const short = words.join(" ");
    if (words.length >= 2 && short !== core && usable(short)) out.add(short);
  }
  return [...out];
}

/** The first rival named in any of the texts, matched on whole words. */
export function namedRival(texts: ReadonlyArray<string | undefined>, names: readonly string[]): string | undefined {
  if (!names.length) return undefined;
  const hay = ` ${texts.filter(Boolean).map((t) => norm(t!)).join(" ")} `;
  return names.find((n) => hay.includes(` ${n} `));
}

const shotTexts = (s: StoryShot) => [s.voiceover, s.onScreenText, s.visual];

/** Shots that name a rival, sent back with the repair like an unverified claim. */
function rivalHits(draft: Draft, names: readonly string[]): Array<{ shot: number; claim: string }> {
  return draft.shots.flatMap((s) => {
    const name = namedRival(shotTexts(s), names);
    return name ? [{ shot: s.n, claim: `names another business ("${name}"): rewrite the shot without naming it` }] : [];
  });
}

/** Shots that ask for fair or lighter skin, sent back with the repair like an unverified claim. */
function castingHits(draft: Draft): Array<{ shot: number; claim: string }> {
  return draft.shots.flatMap((s) => {
    const found = castingProblems(s.visual, s.voiceover, s.onScreenText);
    return found.length ? [{ shot: s.n, claim: `asks for fair or lighter skin ("${found[0]}"): rewrite it so every Indian skin tone is shown as it is, with no wish for lighter skin` }] : [];
  });
}

/**
 * The owner's idea as a safe phrase for a replacement picture. The idea is free text ("skin whitening cream"), so it is used only when it
 * passes the same casting check as everything else; otherwise the picture is described without it. A fallback must never put back the
 * wording it was written to remove.
 */
const safeIdea = (idea: string, otherwise: string) => (!idea || castingProblems(idea).length ? otherwise : idea);

/**
 * The last guard on casting, after the repair. A flagged on-screen text is dropped and a flagged visual is replaced with a neutral one;
 * a flagged voice-over cannot be edited here, so its shot is dropped. The move's hook is never dropped (the reel promised to open with
 * it), so a hook that itself asks for lighter skin refuses the reel instead.
 */
function withoutColourism(draft: Draft, idea: string): Draft {
  let { verified, dropped } = draft;
  const kept: StoryShot[] = [];
  draft.shots.forEach((s, k) => {
    if (!castingProblems(s.visual, s.voiceover, s.onScreenText).length) return void kept.push(s);
    if (castingProblems(s.voiceover).length) {
      if (k === 0) throw new StoryboardError("This week's hook asks for fair skin, so Scout won't put it in a reel.");
      verified -= s.claims.length;
      dropped += s.claims.length;
      return;
    }
    const { onScreenText, ...rest } = s;
    kept.push({
      ...rest,
      ...(onScreenText && !castingProblems(onScreenText).length ? { onScreenText } : {}),
      visual: castingProblems(s.visual).length ? clip(`People of different Indian skin tones, natural light, in the shop: ${safeIdea(idea, "the offering in use")}`, 400) : s.visual,
    });
  });
  if (kept.length < 3) throw new StoryboardError("Scout could not write this reel without asking for lighter skin. Try again.");
  return { ...draft, verified, dropped, shots: kept.map((s, k) => ({ ...s, n: k + 1 })) };
}

/** An invented price or offer in a suggestion the owner taps would come back as "what the owner asked for", so none is kept. */
const OFFER = /\b(?:free|discount|offer|sale|cashback|combo deal|buy one|off)\b|मुफ़्त|मुफ्त|फ्री|छूट|ऑफ़र|ऑफर/iu;

/** Words a 3-second hook can hold without rushing. */
const HOOK_ROOM = Math.floor(HOOK_MAX_SECONDS * FAST_WPS);

/** Safe to show beside the reel: no lighter-skin wish, no rival, no bait, and no number or offer that no source backs. */
function isCleanCopy(texts: Array<string | undefined>, rivals: readonly string[]): boolean {
  const said = texts.filter(Boolean).join(" ");
  return !castingProblems(said).length && !namedRival(texts, rivals) && !asksForEngagement(said) && !statesNumber(said) && !OFFER.test(said);
}

/** The writer's other openings, read one by one: a bad one is left out, never a reason to fail the reel. */
function usableHooks(raw: readonly unknown[], opening: StoryShot, rivals: readonly string[], used: readonly string[]): HookOption[] {
  const seen = new Set([opening.voiceover, ...used].map(norm));
  const out: HookOption[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const onScreenText = str(item.onScreenText)?.trim();
    const parsed = HookOption.safeParse({
      lever: clip(str(item.lever)?.trim() ?? "another way in", 60),
      voiceover: str(item.voiceover)?.trim(),
      visual: str(item.visual)?.trim(),
      ...(onScreenText ? { onScreenText: clip(onScreenText, 80) } : {}),
    });
    if (!parsed.success) continue;
    const h = parsed.data;
    const key = norm(h.voiceover);
    if (seen.has(key) || spokenWords(h.voiceover) > HOOK_ROOM || !isCleanCopy([h.voiceover, h.onScreenText, h.visual], rivals)) continue;
    seen.add(key);
    out.push(h);
    if (out.length === 2) break;
  }
  return out;
}

function usableIdeas(raw: readonly unknown[], built: string, rivals: readonly string[]): string[] {
  const seen = new Set([norm(built)]);
  const out: string[] = [];
  for (const item of raw) {
    const idea = str(item)?.trim();
    if (!idea || seen.has(norm(idea)) || !isCleanCopy([idea], rivals)) continue;
    seen.add(norm(idea));
    out.push(clip(idea, 400));
    if (out.length === 2) break;
  }
  return out;
}

/**
 * The same reel opened with one of its `hookOptions`: the first shot's picture and words change, nothing else does, and the opening it
 * replaces takes that place in the list (with its claims, so switching back restores it). Null when there is no such option.
 */
export function chooseHook(board: Storyboard, option: number): Storyboard | null {
  const pick = board.hookOptions?.[option];
  const [first, ...rest] = board.shots;
  if (!pick || !first) return null;
  const claims = pick.claims ?? [];
  const seconds = pick.seconds ?? Math.min(HOOK_MAX_SECONDS, Math.max(2, Math.ceil(spokenWords(pick.voiceover) / TARGET_WPS)));
  const shot: StoryShot = { n: first.n, beat: "hook", seconds, visual: pick.visual, voiceover: pick.voiceover, ...(pick.onScreenText ? { onScreenText: pick.onScreenText } : {}), claims };
  const replaced: HookOption = {
    lever: "the opening you had",
    voiceover: first.voiceover,
    visual: first.visual,
    ...(first.onScreenText ? { onScreenText: first.onScreenText } : {}),
    seconds: first.seconds,
    claims: first.claims,
  };
  return Storyboard.parse({
    ...board,
    shots: [shot, ...rest],
    hookOptions: board.hookOptions!.map((h, k) => (k === option ? replaced : h)),
    grounding: { ...board.grounding, verified: Math.max(0, board.grounding.verified - first.claims.length + claims.length) },
  });
}

export async function buildStoryboard(o: BuildStoryboardOptions): Promise<Storyboard> {
  // Nobody picked a language: write it in the one the owner asked for this research in.
  const language = o.language ?? requestLanguage(o.view) ?? "en-IN";
  const hook = o.hook?.trim().slice(0, 300) || undefined;
  const rivals = rivalNames(o.avoidNames ?? [], o.profile.name, [o.profile.location?.address, o.profile.location?.city].filter(Boolean).join(" "));
  const input = {
    ...storyboardInput(o.profile, o.view, { language, idea: o.idea, memory: o.memory, random: o.random }),
    ...(hook ? { hook } : {}),
    ...(o.avoidNames?.length ? { avoid: [...new Set(o.avoidNames.map((n) => n.trim()).filter(Boolean))].slice(0, 15) } : {}),
  };
  const ask = async (i: StoryboardInput) => {
    try {
      return await (o.photos?.length ? o.model.write(i, o.photos) : o.model.write(i));
    } catch {
      throw new StoryboardError("The writing model could not be reached.");
    }
  };

  let draft = toDraft(await ask(input), o.view, o.profile);
  let named = [...rivalHits(draft, rivals), ...castingHits(draft)];

  // A dropped claim leaves the line that asserted it in the script ("customers say the food is why they come back"). Ask the model once to
  // either quote the source exactly or stop asserting it; keep the better of the two drafts, and always report the counts of the one kept.
  // A shot that names a rival goes back the same way (STREET-03), and fewer rivals named wins over fewer claims dropped.
  if ((draft.dropped > 0 || named.length > 0) && o.repair !== false) {
    try {
      const retry = toDraft(
        await ask({
          ...input,
          repair: { dropped: [...named, ...draft.droppedClaims].slice(0, 8), previous: draft.shots.map((s) => ({ n: s.n, beat: s.beat, visual: s.visual, voiceover: s.voiceover, ...(s.onScreenText ? { onScreenText: s.onScreenText } : {}) })) },
        }),
        o.view,
        o.profile,
      );
      const retryNamed = [...rivalHits(retry, rivals), ...castingHits(retry)];
      if (retryNamed.length < named.length || (retryNamed.length === named.length && retry.dropped < draft.dropped)) (draft = retry), (named = retryNamed);
      else if (!rivals.length) o.onWarn?.(`storyboard repair did not reduce unverified claims (${draft.dropped} -> ${retry.dropped}); kept the first draft`);
      else o.onWarn?.(`storyboard repair did not improve the draft (unverified ${draft.dropped} -> ${retry.dropped}, rivals named ${named.length} -> ${retryNamed.length}); kept the first draft`);
    } catch (e) {
      o.onWarn?.(`storyboard repair failed: ${(e as Error).message}`);
    }
  }

  if (hook) {
    const quote = o.hookQuote && hookInReview(hook, o.hookQuote) ? o.hookQuote : undefined;
    if (o.hookQuote && !quote) o.onWarn?.("the move's hook was not found in its review excerpt; kept the hook without a claim");
    draft = withHook(draft, hook, quote);
  }
  // A neutral picture for the hook shot if its own visual names a rival: the product, in the shop, no names.
  const asked = input.idea ?? "";
  draft = withoutColourism(draft, asked);
  draft = withoutRivals(draft, rivals, hook ? clip(`A close-up of ${safeIdea(asked || "the offering", "the offering")}, served in the shop, warm natural light`, 400) : undefined);
  draft = { ...draft, shots: withBusinessName(draft.shots, o.profile.name) };

  // With nothing asked for, the storyboard keeps Scout's own concept, so the owner can read it, change it or clear it for a new one.
  const concept = draft.concept && !castingProblems(draft.concept).length && !namedRival([draft.concept], rivals) ? draft.concept : undefined;
  const idea = input.idea ?? concept ?? input.research.question;
  // A fixed hook (this week's move) is the promised opening, so no other opening is offered.
  const opening = draft.shots[0]!;
  const hookOptions = !hook && opening.beat === "hook" ? usableHooks(draft.hookOptions, opening, rivals, o.memory?.usedHooks ?? []) : [];
  const otherIdeas = usableIdeas(draft.otherIdeas, idea, rivals);
  // The cast travels into every picture prompt, so one that asks for lighter skin is dropped rather than repeated in each shot.
  const cast = draft.cast && !castingProblems(draft.cast.presenter, draft.cast.voice).length ? draft.cast : undefined;

  return Storyboard.parse({
    id: `sb_${randomUUID().slice(0, 12)}`,
    projectId: o.projectId,
    investigationId: o.view.investigation.id,
    revision: o.view.revision.number,
    profileId: o.profile.id,
    title: draft.title || `${o.profile.name}: ${idea}`.slice(0, 120),
    language,
    idea,
    shots: draft.shots,
    ...(cast ? { cast } : {}),
    ...(hookOptions.length ? { hookOptions } : {}),
    ...(otherIdeas.length ? { otherIdeas } : {}),
    grounding: { verified: draft.verified, dropped: draft.dropped },
    createdAt: (o.now ?? (() => new Date()))().toISOString(),
  });
}
