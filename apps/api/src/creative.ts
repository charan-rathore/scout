import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { StoryboardInput, type ApiError, type InvestigationView } from "@scout/contracts";
import { StoryboardError, buildStoryboard, type StoryboardModel } from "@scout/creative";
import type { Ai } from "./ai/index.js";
import type { ProfileRepo } from "./profiles.js";
import type { StoryboardRepo } from "./storyboards.js";

const RevisionQuery = z.coerce.number().int().positive().optional();

type Code = ApiError["error"]["code"];
interface Opts {
  project: (req: FastifyRequest) => string;
  enterRun: (req: FastifyRequest) => Promise<void>;
  view: (projectId: string, investigationId: string, revision?: number) => Promise<InvestigationView>;
  model?: StoryboardModel;
  profiles: ProfileRepo;
  storyboards: StoryboardRepo;
  fail: (status: number, code: Code, message: string, details?: unknown) => never;
}

/** The writing model: the AI ladder's `storyboard` task. */
export function storyboardModel(ai: Ai): StoryboardModel {
  return {
    name: "ladder:storyboard",
    async write(input) {
      const r = await ai.structured("storyboard", input);
      if (!r) throw new Error("no AI backend reachable");
      return r.value;
    },
  };
}

export async function registerCreativeRoutes(app: FastifyInstance, o: Opts) {
  app.post<{ Params: { id: string } }>("/v1/investigations/:id/storyboard", async (req, reply) => {
    const projectId = o.project(req);
    await o.enterRun(req);
    const body = StoryboardInput.parse(req.body ?? {});
    const profile = await o.profiles.latest(projectId);
    if (!profile) o.fail(422, "clarification_needed", "Tell me about your business first: paste a website or Google Maps link and I will build your profile.");
    const view = await o.view(projectId, req.params.id, body.revision); // 404 across projects
    if (!o.model) o.fail(503, "provider_unavailable", "Writing a storyboard needs the AI (a Sarvam key, or the Scout cloud).");
    try {
      const sb = await buildStoryboard({ projectId, profile: profile!, view, model: o.model!, language: body.language, idea: body.idea, onWarn: (m) => app.log.warn(m) });
      await o.storyboards.put(sb);
      return reply.status(201).send(sb);
    } catch (e) {
      if (e instanceof StoryboardError) o.fail(502, "provider_unavailable", e.message);
      throw e;
    }
  });

  app.get<{ Params: { id: string }; Querystring: { optional?: string; revision?: string } }>("/v1/investigations/:id/storyboard", async (req, reply) => {
    const projectId = o.project(req);
    await o.view(projectId, req.params.id); // 404 across projects
    const revision = RevisionQuery.parse(req.query.revision);
    const sb = await o.storyboards.latest(projectId, req.params.id, revision);
    if (!sb && req.query.optional === "1") return reply.status(204).send();
    if (!sb) o.fail(404, "not_found", "No storyboard yet for this investigation.");
    return sb;
  });
}
