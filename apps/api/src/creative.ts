import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { HookChoice, StoryboardInput, type ApiError, type InvestigationView, type StreetReport, type WeeklyMove } from "@scout/contracts";
import { StoryboardError, buildStoryboard, chooseHook, type GeneratedImage, type ShopContext, type StoryboardModel } from "@scout/creative";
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
  /** The shots of a storyboard that already have a saved picture. */
  videoApproved: (projectId: string, storyboardId: string) => Promise<boolean>;
  /** Held while the opening changes, so an approval cannot land in between. Null while another change holds it. */
  lockBoard: (projectId: string, storyboardId: string) => Promise<(() => Promise<void>) | null>;
  forgetPicture: (projectId: string, storyboardId: string, shot: number) => Promise<void>;
  /** The project's newest weekly move (MOVE-02), kept as a Rewind revision, and the street report it came from when kept (STREET-03). */
  /** What the owner told Scout and did before (MEM-01), so the script fits them and does not repeat itself. */
  memory?: (projectId: string) => Promise<ShopContext | undefined>;
  latestMove?: (projectId: string) => Promise<{ move: WeeklyMove; street?: StreetReport } | undefined>;
  /** The business's reference photos, if the owner added any. */
  references?: (projectId: string, profileId: string) => Promise<GeneratedImage[]>;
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
    const view = await o.view(projectId, req.params.id, body.revision);
    let hook: string | undefined;
    let hookQuote: string | undefined;
    let street: StreetReport | undefined;
    let idea = body.idea;
    if (body.fromMove) {
      const source = view.revision.move
        ? { move: view.revision.move, street: view.revision.street?.report }
        : await o.latestMove?.(projectId);
      const move = source?.move;
      if (!move) o.fail(422, "clarification_needed", "Ask me what to promote this week first, then I can write the reel for it.");
      if (move!.promote.basis === "ask_owner") o.fail(422, "clarification_needed", move!.askOwner ?? "I need to know what sells most before I can write this week's reel.");
      hook = move!.promote.hook;
      idea ||= move!.promote.what;
      // STREET-03: the hook is the customers' top praise phrase, so the review it came from backs it; the street's rivals are context only.
      street = source?.street;
      if (move!.promote.basis === "customer_phrase") hookQuote = street?.phrases.find((p) => p.phrase === move!.promote.hook)?.example;
    }
    const profile = await o.profiles.latest(projectId);
    if (!profile) o.fail(422, "clarification_needed", "Tell me about your business first: paste a website or Google Maps link and I will build your profile.");
    const avoidNames = body.fromMove ? [...(street?.rivals.map((r) => r.title) ?? []), ...profile!.competitors] : undefined;
    if (!o.model) o.fail(503, "provider_unavailable", "Writing a storyboard needs the AI (a Sarvam key, or the Scout cloud).");
    // A script written without the photos is still useful, so a storage hiccup does not stop it.
    const photos = await o.references?.(projectId, profile!.id).catch((error) => {
      req.log.warn(error, "Could not load reference photos");
      return [];
    });
    const memory = await o.memory?.(projectId);
    try {
      const sb = await buildStoryboard({ projectId, profile: profile!, view, model: o.model!, language: body.language, idea, photos, hook, hookQuote, avoidNames, memory, onWarn: (m) => app.log.warn(m) });
      await o.storyboards.put(sb);
      return reply.status(201).send(sb);
    } catch (e) {
      if (e instanceof StoryboardError) o.fail(502, "provider_unavailable", e.message);
      throw e;
    }
  });

  /** Open the reel with one of its other hooks. No model call: the options came with the script. */
  app.post<{ Params: { id: string; storyboardId: string } }>("/v1/investigations/:id/storyboards/:storyboardId/hook", async (req) => {
    const projectId = o.project(req);
    const { option } = HookChoice.parse(req.body ?? {});
    const find = () => o.storyboards.get(projectId, req.params.id, req.params.storyboardId);
    const gone = () => o.fail(404, "not_found", "That storyboard draft could not be found.");
    if (!(await find())) return gone();
    const release = await o.lockBoard(projectId, req.params.storyboardId);
    if (!release) return o.fail(409, "revision_conflict", "This reel is being changed. Try again in a moment.");
    try {
      // read under the lock, so two swaps cannot both start from the same opening
      const board = await find();
      if (!board) return gone();
      // A video is made from exactly what was approved, so the opening is fixed from then on.
      if (await o.videoApproved(projectId, board.id)) return o.fail(409, "revision_conflict", "This reel is already approved for video. Rewrite the script to open it differently.");
      const changed = chooseHook(board, option);
      if (!changed) return o.fail(404, "not_found", "That opening is not one of this reel's options.");
      await o.storyboards.put(changed);
      // The first shot's picture was drawn for the old words. The other shots are unchanged and keep theirs.
      await o.forgetPicture(projectId, board.id, changed.shots[0]!.n);
      return changed;
    } finally {
      await release();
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
