import { randomUUID } from "node:crypto";
import { z } from "zod";
import { Storyboard, StoryShot, type BusinessProfile, type EvidenceView, type InvestigationView, type StoryClaim } from "@scout/contracts";
import { quoteIndex } from "@scout/onboarding";

export class StoryboardError extends Error {}

/** What the model is shown: the business, the research, the idea. Retrieved text only, trimmed. */
export interface StoryboardInput {
  language: "hi-IN" | "en-IN";
  idea: string;
  business: {
    name: string;
    category?: string;
    summary?: string;
    offerings: string[];
    priceRange?: BusinessProfile["priceRange"];
    audience?: string;
    tone?: string;
    languages: string[];
    customerVoice: Array<{ theme: string; sentiment: string; quotes: string[] }>;
  };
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

const Proposed = z.object({
  title: z.string().max(120).optional(),
  shots: z
    .array(
      z.object({
        beat: z.string(),
        seconds: z.number().optional(),
        visual: z.string().optional(),
        voiceover: z.string().optional(),
        onScreenText: z.string().optional(),
        claims: z.array(z.object({ text: z.string(), source: z.string(), evidenceId: z.string().optional(), quote: z.string() })).optional(),
      }),
    )
    .max(40), // a long-winded model is cut to the first 8 usable shots below, not rejected
});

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
  now?: () => Date;
}

export async function buildStoryboard(o: BuildStoryboardOptions): Promise<Storyboard> {
  const language = o.language ?? "en-IN";
  const input = storyboardInput(o.profile, o.view, { language, idea: o.idea });
  let raw: unknown;
  try {
    raw = await o.model.write(input);
  } catch {
    throw new StoryboardError("The writing model could not be reached.");
  }
  const parsed = Proposed.safeParse(raw);
  if (!parsed.success) throw new StoryboardError("The model did not return a storyboard.");

  // Only evidence the investigation currently shows can back a claim: a card the user excluded (over the price cap, say) cannot.
  const byId = new Map(o.view.evidence.filter((e) => VISIBLE.has(e.applicability)).map((e) => [e.id, e]));
  let verified = 0;
  let dropped = 0;
  const shots: StoryShot[] = [];
  for (const s of parsed.data.shots) {
    const claims: StoryClaim[] = [];
    for (const c of s.claims ?? []) {
      const ok = verifyClaim(c, byId, o.profile);
      if (ok) claims.push(ok);
      else dropped++;
    }
    const shot = StoryShot.safeParse({
      n: shots.length + 1,
      beat: s.beat,
      seconds: Math.min(15, Math.max(1, Math.round(s.seconds ?? 4))),
      visual: s.visual?.trim(),
      voiceover: s.voiceover?.trim(),
      ...(s.onScreenText?.trim() ? { onScreenText: clip(s.onScreenText.trim(), 80) } : {}),
      claims: claims.slice(0, 3),
    });
    if (!shot.success) {
      dropped += claims.length; // a shot we cannot use takes its claims with it
      continue;
    }
    verified += shot.data.claims.length;
    shots.push(shot.data);
    if (shots.length === 8) break;
  }
  if (shots.length < 3) throw new StoryboardError("The model did not return a usable storyboard. Try again.");

  return Storyboard.parse({
    id: `sb_${randomUUID().slice(0, 12)}`,
    projectId: o.projectId,
    investigationId: o.view.investigation.id,
    revision: o.view.revision.number,
    profileId: o.profile.id,
    title: parsed.data.title?.trim() || `${o.profile.name}: ${input.idea}`.slice(0, 120),
    language,
    idea: input.idea,
    shots,
    grounding: { verified, dropped },
    createdAt: (o.now ?? (() => new Date()))().toISOString(),
  });
}
