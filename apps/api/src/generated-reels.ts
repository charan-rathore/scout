import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { ApiError, Storyboard } from "@scout/contracts";
import type { Accounts } from "./accounts.js";
import type { ObjectStore } from "./object-store.js";
import { sendReelVideo } from "./render-routes.js";
import type { RenderRepo } from "./renders.js";
import type { StoryboardRepo } from "./storyboards.js";

export const GENERATED_REELS = "/v1/account/reels";
export const GENERATED_REEL_FILE = `${GENERATED_REELS}/:projectId/:jobId/:name`;
const PAGE_SIZE = 12;
const MEDIA_LINK_SECONDS = 600;
const Page = z.object({ before: z.string().regex(/^render_[a-f0-9]{20}$/).optional() });
const File = z.object({
  projectId: z.string().min(2).max(60).regex(/^[\w-]+$/),
  jobId: z.string().regex(/^render_[a-f0-9]{20}$/),
  name: z.enum(["reel.mp4", "poster.jpg", "download.mp4"]),
});

type Options = {
  identify: (req: FastifyRequest) => Promise<string | undefined>;
  accounts?: Accounts;
  renders: RenderRepo;
  storyboards: StoryboardRepo;
  objects?: ObjectStore;
  replay: (projectId: string, board: Storyboard) => Promise<boolean>;
  fail: (status: number, code: ApiError["error"]["code"], message: string) => never;
};

export function registerGeneratedReels(app: FastifyInstance, o: Options): void {
  async function account(req: FastifyRequest) {
    const userId = await o.identify(req);
    if (!userId || !o.accounts) return o.fail(401, "unauthorized", "Sign in to view your generated reels.");
    return { userId, accounts: o.accounts };
  }

  app.get(GENERATED_REELS, async (req, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const { userId, accounts } = await account(req);
    const { before } = Page.parse(req.query);
    const { workspaces } = await accounts.list(userId);
    const names = new Map(workspaces.map(({ projectId, name }) => [projectId, name]));
    const jobs = await o.renders.listFinished([...names.keys()], before, PAGE_SIZE + 1);
    const page = jobs.slice(0, PAGE_SIZE);
    const reels = await Promise.all(page.map(async (job) => {
      const board = await o.storyboards.getById(job.projectId, job.storyboardId);
      return {
        id: job.id,
        projectId: job.projectId,
        workspace: names.get(job.projectId) ?? "Workspace",
        title: board?.title ?? "Generated reel",
        completedAt: job.updatedAt,
        durationSeconds: job.durationSeconds,
        hasPoster: Boolean(job.posterKey),
        replay: board ? await o.replay(job.projectId, board) : true,
      };
    }));
    return { reels, before: jobs.length > PAGE_SIZE ? page.at(-1)?.id : undefined };
  });

  app.get(GENERATED_REEL_FILE, async (req, reply) => {
    reply.header("Cache-Control", "private, no-store").header("Referrer-Policy", "no-referrer");
    const { userId, accounts } = await account(req);
    const { projectId, jobId, name } = File.parse(req.params);
    if (!await accounts.role(userId, projectId)) return o.fail(404, "not_found", "That reel could not be found.");
    const job = await o.renders.get(projectId, jobId);
    const isPoster = name === "poster.jpg";
    const key = job?.status === "done" && (isPoster ? job.posterKey : job.reelKey);
    if (!key || !o.objects) return o.fail(404, "not_found", "That reel file could not be found.");
    const contentType = isPoster ? "image/jpeg" : "video/mp4";
    const downloadAs = name === "download.mp4" ? "scout-reel.mp4" : undefined;
    if (o.objects.signedUrl) {
      return reply.redirect(await o.objects.signedUrl(key, MEDIA_LINK_SECONDS, { contentType, downloadAs }), 302);
    }
    const bytes = await o.objects.get(key);
    if (!bytes) return o.fail(404, "not_found", "That reel file could not be found.");
    if (downloadAs) reply.header("Content-Disposition", `attachment; filename="${downloadAs}"`);
    if (isPoster) return reply.header("X-Content-Type-Options", "nosniff").type(contentType).send(bytes);
    return sendReelVideo(req, reply, bytes);
  });
}
