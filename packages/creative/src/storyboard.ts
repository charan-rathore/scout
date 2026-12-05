import { randomUUID } from "node:crypto";
import { Storyboard, StoryShot, type BusinessProfile, type EvidenceView, type InvestigationView, type StoryClaim } from "@scout/contracts";
import { quoteIndex } from "@scout/onboarding";

export class StoryboardError extends Error {}

/** What the model is shown: the business, the research, the idea. Retrieved text only, trimmed. */
export interface StoryboardInput {
  language: "hi-IN" | "en-IN";
  idea: string;
  /** The reel's first line, fixed by this week's move: write the rest to follow it. */
  hook?: string;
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
  repair?: { dropped: Array<{ shot: number; claim: string }>; previous: Array<{ n: number; beat: string; voiceover: string; onScreenText?: string }> };
  research: {
    subject: string;
    angles: string[];
    evidence: Array<{ id: string; kind: string; title: string; snippet: string; brand?: string; platform?: string }>;
    insights: string[];
  };
}
export interface StoryboardModel {
  readonly name: string;
  write(input: StoryboardInput): Promise<unknown>;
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
export function readProposal(raw: unknown): { title?: string; shots: RawShot[] } | undefined {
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
  return { title: str(raw.title)?.trim().slice(0, 120), shots };
}

const VISIBLE = new Set(["active", "reused", "preserved"]);
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s);

/** Trim the profile and the research to what the model needs. Exported so the prompt's input is testable. */
export function storyboardInput(profile: BusinessProfile, view: InvestigationView, opts: { language: "hi-IN" | "en-IN"; idea?: string }): StoryboardInput {
  const evidence = view.evidence
    .filter((e) => VISIBLE.has(e.applicability))
    .slice(0, 24)
    .map((e) => ({ id: e.id, kind: e.taskKind, title: clip(e.title, 140), snippet: clip(e.snippet, 260), brand: e.attributes.brand, platform: e.attributes.platform }));
  return {
    language: opts.language,
    idea: clip(opts.idea?.trim() || view.revision.scope.objective, 400),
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
    research: { subject: view.revision.scope.category, angles: view.revision.scope.topics, evidence, insights: view.insights.map((i) => i.text) },
  };
}

/** Keep a claim only if its words are really in what it cites. Returns the claim, or undefined when it cannot be backed. */
export function verifyClaim(
  c: { text: string; source: string; evidenceId?: string; quote: string },
  evidence: ReadonlyMap<string, Pick<EvidenceView, "title" | "snippet">>,
  profile: Pick<BusinessProfile, "customerVoice">,
): StoryClaim | undefined {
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
  /** This week's move hook (MOVE-02): becomes the first line of the first shot, whatever the model wrote. */
  hook?: string;
  now?: () => Date;
  /** Ask the model once to fix lines whose claims could not be verified. Default on. */
  repair?: boolean;
  onWarn?: (message: string) => void;
}

interface Draft {
  title?: string;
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
  const draft: Draft = { title: read.title, shots: [], verified: 0, dropped: 0, droppedClaims: [] };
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
function withHook(draft: Draft, hook: string): Draft {
  const first = draft.shots[0]!;
  const shots = [{ ...first, beat: "hook" as const, voiceover: hook, claims: [] }, ...draft.shots.slice(1)];
  return { ...draft, shots, verified: draft.verified - first.claims.length };
}

export async function buildStoryboard(o: BuildStoryboardOptions): Promise<Storyboard> {
  const language = o.language ?? "en-IN";
  const hook = o.hook?.trim().slice(0, 300) || undefined;
  const input = { ...storyboardInput(o.profile, o.view, { language, idea: o.idea }), ...(hook ? { hook } : {}) };
  const ask = async (i: StoryboardInput) => {
    try {
      return await o.model.write(i);
    } catch {
      throw new StoryboardError("The writing model could not be reached.");
    }
  };

  let draft = toDraft(await ask(input), o.view, o.profile);

  // A dropped claim leaves the line that asserted it in the script ("customers say the food is why they come back"). Ask the model once to
  // either quote the source exactly or stop asserting it; keep the better of the two drafts, and always report the counts of the one kept.
  if (draft.dropped > 0 && o.repair !== false) {
    try {
      const retry = toDraft(
        await ask({
          ...input,
          repair: { dropped: draft.droppedClaims.slice(0, 8), previous: draft.shots.map((s) => ({ n: s.n, beat: s.beat, voiceover: s.voiceover, ...(s.onScreenText ? { onScreenText: s.onScreenText } : {}) })) },
        }),
        o.view,
        o.profile,
      );
      if (retry.dropped < draft.dropped) draft = retry;
      else o.onWarn?.(`storyboard repair did not reduce unverified claims (${draft.dropped} -> ${retry.dropped}); kept the first draft`);
    } catch (e) {
      o.onWarn?.(`storyboard repair failed: ${(e as Error).message}`);
    }
  }

  if (hook) draft = withHook(draft, hook);

  return Storyboard.parse({
    id: `sb_${randomUUID().slice(0, 12)}`,
    projectId: o.projectId,
    investigationId: o.view.investigation.id,
    revision: o.view.revision.number,
    profileId: o.profile.id,
    title: draft.title || `${o.profile.name}: ${input.idea}`.slice(0, 120),
    language,
    idea: input.idea,
    shots: draft.shots,
    grounding: { verified: draft.verified, dropped: draft.dropped },
    createdAt: (o.now ?? (() => new Date()))().toISOString(),
  });
}
