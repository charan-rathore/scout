import type { FastifyInstance, FastifyRequest } from "fastify";
import { BusinessProfile, ProfileEditInput, ProfileFields, ProfileLinkInput, type ApiError } from "@scout/contracts";
import { LinkError, ToolError, buildProfile, parseLink, type OnboardingTools, type ProfileModel, type StoredBusinessProfile } from "@scout/onboarding";
import type { Ai } from "./ai/index.js";
import type { ProfileRepo } from "./profiles.js";

type Code = ApiError["error"]["code"];
interface Opts {
  /** Scopes the request to a project (and checks the shared secret). */
  project: (req: FastifyRequest) => string;
  /** Per-visitor limit: building a profile makes paid calls. */
  enterRun: (req: FastifyRequest) => Promise<void>;
  tools?: OnboardingTools;
  model?: ProfileModel;
  profiles: ProfileRepo;
  fetchImpl?: typeof fetch;
  fail: (status: number, code: Code, message: string, details?: unknown) => never;
}

/** The model the profile builder uses: the AI ladder's `business_profile` task, or none (the facts from the listing and page still stand). */
export function profileModel(ai?: Ai): ProfileModel | undefined {
  if (!ai) return undefined;
  return {
    name: "ladder:business_profile",
    async extract(input) {
      const r = await ai.structured("business_profile", input);
      if (!r) throw new Error("no AI backend reachable");
      return r.value;
    },
  };
}

export async function registerOnboardingRoutes(app: FastifyInstance, o: Opts) {
  async function build(projectId: string, link: string, mapsLink?: string): Promise<StoredBusinessProfile> {
    if (!o.tools) o.fail(503, "provider_unavailable", "Business onboarding needs live research (TREG_TOKEN) or the replay sample.");
    try {
      return await buildProfile({ projectId, link, mapsLink, tools: o.tools!, model: o.model, fetchImpl: o.fetchImpl, onWarn: (m) => app.log.warn(m) });
    } catch (e) {
      if (e instanceof LinkError) o.fail(400, "validation_failed", e.message);
      if (e instanceof ToolError && e.status === 429) o.fail(429, "budget_exceeded", e.message);
      app.log.error(e);
      return o.fail(502, "provider_unavailable", "Could not read that business right now. Check the link, or try again in a moment.");
    }
  }

  app.post("/v1/business/profile", async (req, reply) => {
    const projectId = o.project(req);
    await o.enterRun(req);
    const { link, mapsLink } = ProfileLinkInput.parse(req.body);
    const profile = await build(projectId, link, mapsLink);
    await o.profiles.put(profile);
    return reply.status(201).send(BusinessProfile.parse(profile));
  });

  /** Enrich the current business, rather than replace it. Provenance comes only from the stored profile. */
  app.post<{ Params: { profileId: string } }>("/v1/business/profile/:profileId/maps", async (req) => {
    const projectId = o.project(req);
    const current = await o.profiles.latest(projectId);
    if (!current || current.id !== req.params.profileId) return o.fail(404, "not_found", "That business profile is no longer current.");
    const { link: mapsLink } = ProfileLinkInput.parse(req.body);
    try {
      if (parseLink(mapsLink).kind !== "maps") throw new LinkError("The Google Maps field needs a Google Maps link.");
    } catch (e) {
      if (e instanceof LinkError) return o.fail(400, "validation_failed", e.message);
      throw e;
    }
    await o.enterRun(req);
    const rebuilt = await build(projectId, current.website ?? mapsLink, current.website ? mapsLink : undefined);
    // The owner may have edited the profile or finished an interview while the provider was reading the listing.
    const latest = await o.profiles.latest(projectId);
    if (!latest || latest.id !== current.id || latest.website !== current.website) {
      return o.fail(409, "revision_conflict", "The business profile changed. Reload it before adding reviews.");
    }
    const fieldSources = { ...rebuilt.fieldSources };
    const carried = Object.fromEntries(ProfileFields.keyof().options.flatMap((key) => {
      const source = latest.fieldSources[key];
      if ((source !== "manual" && source !== "interview") || latest[key] === undefined) return [];
      fieldSources[key] = source;
      return [[key, latest[key]]];
    }));
    const next = BusinessProfile.parse({
      ...rebuilt, ...carried, id: latest.id, createdAt: latest.createdAt, fieldSources,
      sources: [...rebuilt.sources, ...latest.sources.filter(({ kind }) => kind === "interview" || kind === "manual")],
      confirmed: false, updatedAt: new Date().toISOString(),
    });
    await o.profiles.put({ ...next, websiteContacts: rebuilt.websiteContacts });
    return next;
  });

  app.get<{ Querystring: { optional?: string } }>("/v1/business/profile", async (req, reply) => {
    const p = await o.profiles.latest(o.project(req));
    if (!p && req.query.optional === "1") return reply.status(204).send();
    if (!p) o.fail(404, "not_found", "No business profile yet. Paste a website or Google Maps link to create one.");
    return BusinessProfile.parse(p);
  });

  app.get("/v1/business/contacts", async (req, reply) => {
    const profile = await o.profiles.latest(o.project(req));
    return reply.header("Cache-Control", "private, no-store").send(profile?.websiteContacts ?? null);
  });

  /** The owner's corrections. Whatever they change is recorded as their own (`manual`); `confirmed: true` says they have looked at it. */
  app.put("/v1/business/profile", async (req) => {
    const projectId = o.project(req);
    const edit = ProfileEditInput.parse(req.body);
    const current = await o.profiles.latest(projectId);
    if (!current) o.fail(404, "not_found", "No business profile yet.");
    const { confirmed, ...parsedFields } = edit;
    // Zod applies array defaults even in a partial object. An omitted field is not an edit.
    const fields = Object.fromEntries(Object.entries(parsedFields).filter(([k]) => Object.hasOwn(req.body as object, k)));
    const fieldSources = { ...current!.fieldSources };
    for (const k of Object.keys(fields)) fieldSources[k] = "manual";
    const next = BusinessProfile.parse({ ...current, ...fields, fieldSources, confirmed: confirmed ?? current!.confirmed, updatedAt: new Date().toISOString() });
    await o.profiles.put({ ...next, websiteContacts: current!.websiteContacts });
    return next;
  });
}
