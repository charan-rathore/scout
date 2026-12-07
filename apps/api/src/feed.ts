import { randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { FeedHandle, FeedPost, OwnPage, PageEditInput, PublishReelInput, type ApiError, type PublicBusiness, type Storyboard } from "@scout/contracts";
import type { SqlClient } from "@scout/rewind";
import type { ObjectStore } from "./object-store.js";
import type { ProfileRepo } from "./profiles.js";
import type { RenderRepo } from "./renders.js";
import type { StoryboardRepo } from "./storyboards.js";

/** The Scout feed (FEED-02): a public page per business and the reels its owner chose to post. Only what the owner posts is public. */

export type LogoType = "image/png" | "image/jpeg" | "image/webp";
export interface Logo { type: LogoType; bytes: Buffer }
export interface PageRecord { projectId: string; handle: string; name: string; city?: string; bio?: string; /** When the logo last changed, so a new logo isn't served from a cache. Absent: no logo. */ logoVersion?: number }
export interface PostRecord { id: string; projectId: string; jobId: string; caption: string; language: "hi-IN" | "en-IN"; durationSeconds?: number; replay: boolean; publishedAt: string }
export interface Listed { post: PostRecord; page: PageRecord }

export interface FeedRepo {
  pageOf(projectId: string): Promise<PageRecord | null>;
  pageByHandle(handle: string): Promise<PageRecord | null>;
  /** The workspace's page, made on first use with a handle taken from its name. A second call returns the same page. */
  ensurePage(projectId: string, init: { name: string; city?: string }): Promise<PageRecord>;
  /** Change the bio and/or the logo (null removes it). Null when the workspace has no page. */
  editPage(projectId: string, edit: { bio?: string; logo?: Logo | null }): Promise<PageRecord | null>;
  logo(handle: string): Promise<Logo | null>;
  /** Post a reel. Posting the same render job again returns the existing post. */
  publish(projectId: string, post: Omit<PostRecord, "id" | "projectId" | "publishedAt">): Promise<{ listed: Listed; created: boolean }>;
  /** Take a post down. False when the workspace has no such post. */
  unpublish(projectId: string, postId: string): Promise<boolean>;
  post(id: string): Promise<Listed | null>;
  /** Newest first. `after` is the last item of the previous page. */
  list(q: { limit: number; after?: { at: string; id: string }; projectId?: string }): Promise<Listed[]>;
}

const RESERVED = new Set(["scout", "admin", "feed", "app", "api", "support", "help", "official", "root", "www"]);

/** A handle from a business name: "Masala & Co. Café" is `masala-co-cafe`. `attempt` 1, 2, … adds `-2`, `-3`, … when it is taken. */
export function handleFor(name: string, attempt = 0): string {
  let base = name.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (base.length < 3 || RESERVED.has(base)) base = base ? `${base}-shop` : "shop";
  const suffix = attempt === 0 ? "" : `-${attempt + 1}`;
  const handle = `${base.slice(0, 30 - suffix.length).replace(/-+$/, "")}${suffix}`;
  return FeedHandle.safeParse(handle).success ? handle : `shop-${randomBytes(3).toString("hex")}`;
}

const newPostId = () => `post_${randomBytes(10).toString("hex")}`;
const MAX_HANDLE_TRIES = 50;

export class MemoryFeed implements FeedRepo {
  private pages = new Map<string, PageRecord & { logo?: Logo }>();
  private posts = new Map<string, PostRecord>();
  private strip = ({ logo: _logo, ...page }: PageRecord & { logo?: Logo }): PageRecord => page;
  async pageOf(projectId: string) {
    const p = this.pages.get(projectId);
    return p ? this.strip(p) : null;
  }
  async pageByHandle(handle: string) {
    const p = [...this.pages.values()].find((x) => x.handle === handle);
    return p ? this.strip(p) : null;
  }
  async ensurePage(projectId: string, init: { name: string; city?: string }) {
    const have = this.pages.get(projectId);
    if (have) return this.strip(have);
    const taken = new Set([...this.pages.values()].map((p) => p.handle));
    for (let i = 0; i < MAX_HANDLE_TRIES; i++) {
      const handle = handleFor(init.name, i);
      if (taken.has(handle)) continue;
      const page: PageRecord = { projectId, handle, name: init.name, ...(init.city ? { city: init.city } : {}) };
      this.pages.set(projectId, page);
      return page;
    }
    throw new Error("Could not find a free handle.");
  }
  async editPage(projectId: string, edit: { bio?: string; logo?: Logo | null }) {
    const page = this.pages.get(projectId);
    if (!page) return null;
    if (edit.bio !== undefined) edit.bio ? (page.bio = edit.bio) : delete page.bio;
    if (edit.logo === null) { delete page.logo; delete page.logoVersion; }
    else if (edit.logo) { page.logo = edit.logo; page.logoVersion = Date.now(); }
    return this.strip(page);
  }
  async logo(handle: string) {
    return [...this.pages.values()].find((p) => p.handle === handle)?.logo ?? null;
  }
  async publish(projectId: string, post: Omit<PostRecord, "id" | "projectId" | "publishedAt">) {
    const page = this.pages.get(projectId);
    if (!page) throw new Error("No page for this workspace.");
    const same = [...this.posts.values()].find((p) => p.projectId === projectId && p.jobId === post.jobId);
    if (same) return { listed: { post: same, page: this.strip(page) }, created: false };
    const record: PostRecord = { ...post, id: newPostId(), projectId, publishedAt: new Date().toISOString() };
    this.posts.set(record.id, record);
    return { listed: { post: record, page: this.strip(page) }, created: true };
  }
  async unpublish(projectId: string, postId: string) {
    return this.posts.get(postId)?.projectId === projectId && this.posts.delete(postId);
  }
  async post(id: string) {
    const post = this.posts.get(id);
    const page = post && this.pages.get(post.projectId);
    return post && page ? { post, page: this.strip(page) } : null;
  }
  async list({ limit, after, projectId }: { limit: number; after?: { at: string; id: string }; projectId?: string }) {
    return [...this.posts.values()]
      .filter((p) => (!projectId || p.projectId === projectId) && (!after || p.publishedAt < after.at || (p.publishedAt === after.at && p.id < after.id)))
      .sort((a, b) => (a.publishedAt === b.publishedAt ? (a.id < b.id ? 1 : -1) : a.publishedAt < b.publishedAt ? 1 : -1))
      .slice(0, limit)
      .flatMap((post) => { const page = this.pages.get(post.projectId); return page ? [{ post, page: this.strip(page) }] : []; });
  }
}

/** Same tables as supabase/migrations/0013_feed.sql, created on first use so a deployment works before the migration is applied. */
const DDL = [
  `create table if not exists feed_pages (project_id text primary key references projects(id) on delete cascade,
    handle text not null unique check (handle ~ '^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$'), name text not null, city text, bio text, logo bytea,
    logo_type text check (logo_type in ('image/png', 'image/jpeg', 'image/webp')),
    created_at timestamptz not null default now(), updated_at timestamptz not null default now())`,
  `create table if not exists feed_posts (id text primary key, project_id text not null references feed_pages(project_id) on delete cascade,
    job_id text not null, caption text not null, language text not null check (language in ('hi-IN', 'en-IN')), duration_seconds real,
    replay boolean not null, published_at timestamptz not null, unique (project_id, job_id))`,
  "create index if not exists feed_posts_recent_idx on feed_posts(published_at desc, id desc)",
  "alter table feed_pages enable row level security",
  "alter table feed_posts enable row level security",
];

type PageRow = { project_id: string; handle: string; name: string; city: string | null; bio: string | null; logo_version: Date | string | null };
type PostRow = { id: string; project_id: string; job_id: string; caption: string; language: "hi-IN" | "en-IN"; duration_seconds: number | null; replay: boolean; published_at: Date | string };
const PAGE_COLS = "g.project_id, g.handle, g.name, g.city, g.bio, case when g.logo is null then null else g.updated_at end as logo_version";
const POST_COLS = "p.id, p.project_id, p.job_id, p.caption, p.language, p.duration_seconds, p.replay, p.published_at";
const toPage = (r: PageRow): PageRecord => ({
  projectId: r.project_id, handle: r.handle, name: r.name,
  ...(r.city ? { city: r.city } : {}), ...(r.bio ? { bio: r.bio } : {}), ...(r.logo_version ? { logoVersion: new Date(r.logo_version).getTime() } : {}),
});
const toPost = (r: PostRow): PostRecord => ({
  id: r.id, projectId: r.project_id, jobId: r.job_id, caption: r.caption, language: r.language, replay: r.replay,
  ...(r.duration_seconds === null ? {} : { durationSeconds: r.duration_seconds }), publishedAt: new Date(r.published_at).toISOString(),
});

export class SqlFeed implements FeedRepo {
  private ready?: Promise<void>;
  constructor(private readonly db: SqlClient) {}
  private ensure() {
    return (this.ready ??= (async () => {
      for (const statement of DDL) await this.db.query(statement);
    })().catch((error) => {
      this.ready = undefined;
      throw error;
    }));
  }
  private async page(where: string, param: string) {
    await this.ensure();
    const { rows } = await this.db.query<PageRow>(`select ${PAGE_COLS} from feed_pages g where ${where}`, [param]);
    return rows[0] ? toPage(rows[0]) : null;
  }
  pageOf(projectId: string) { return this.page("g.project_id = $1", projectId); }
  pageByHandle(handle: string) { return this.page("g.handle = $1", handle); }
  async ensurePage(projectId: string, init: { name: string; city?: string }) {
    const have = await this.pageOf(projectId);
    if (have) return have;
    for (let i = 0; i < MAX_HANDLE_TRIES; i++) {
      // a clash on the workspace or on the handle inserts nothing: either someone else made this page, or the handle is taken
      await this.db.query(
        "insert into feed_pages (project_id, handle, name, city) values ($1, $2, $3, $4) on conflict do nothing",
        [projectId, handleFor(init.name, i), init.name, init.city ?? null],
      );
      const made = await this.pageOf(projectId);
      if (made) return made;
    }
    throw new Error("Could not find a free handle.");
  }
  async editPage(projectId: string, edit: { bio?: string; logo?: Logo | null }) {
    await this.ensure();
    const sets: string[] = ["updated_at = $2"];
    const params: unknown[] = [projectId, new Date().toISOString()];
    const set = (column: string, value: unknown) => { params.push(value); sets.push(`${column} = $${params.length}`); };
    if (edit.bio !== undefined) set("bio", edit.bio || null);
    if (edit.logo !== undefined) { set("logo", edit.logo?.bytes ?? null); set("logo_type", edit.logo?.type ?? null); }
    const { rows } = await this.db.query(`update feed_pages set ${sets.join(", ")} where project_id = $1 returning project_id`, params);
    return rows.length ? this.pageOf(projectId) : null;
  }
  async logo(handle: string) {
    await this.ensure();
    const { rows } = await this.db.query<{ logo: Uint8Array; logo_type: LogoType }>("select logo, logo_type from feed_pages where handle = $1 and logo is not null", [handle]);
    return rows[0] ? { type: rows[0].logo_type, bytes: Buffer.from(rows[0].logo) } : null;
  }
  private async listed(where: string, params: unknown[], tail = "") {
    await this.ensure();
    const { rows } = await this.db.query<PostRow & PageRow>(
      `select ${POST_COLS}, ${PAGE_COLS} from feed_posts p join feed_pages g on g.project_id = p.project_id where ${where} order by p.published_at desc, p.id desc ${tail}`, params);
    return rows.map((r): Listed => ({ post: toPost(r), page: toPage(r) }));
  }
  async publish(projectId: string, post: Omit<PostRecord, "id" | "projectId" | "publishedAt">) {
    await this.ensure();
    const { rows } = await this.db.query<{ id: string }>(
      `insert into feed_posts (id, project_id, job_id, caption, language, duration_seconds, replay, published_at) values ($1, $2, $3, $4, $5, $6, $7, $8)
       on conflict (project_id, job_id) do nothing returning id`,
      [newPostId(), projectId, post.jobId, post.caption, post.language, post.durationSeconds ?? null, post.replay, new Date().toISOString()]);
    const [listed] = await this.listed("p.project_id = $1 and p.job_id = $2", [projectId, post.jobId]);
    return { listed: listed!, created: rows.length > 0 };
  }
  async unpublish(projectId: string, postId: string) {
    await this.ensure();
    const { rows } = await this.db.query("delete from feed_posts where project_id = $1 and id = $2 returning id", [projectId, postId]);
    return rows.length > 0;
  }
  async post(id: string) {
    return (await this.listed("p.id = $1", [id]))[0] ?? null;
  }
  list({ limit, after, projectId }: { limit: number; after?: { at: string; id: string }; projectId?: string }) {
    const params: unknown[] = [limit];
    const where = ["true"];
    if (projectId) { params.push(projectId); where.push(`p.project_id = $${params.length}`); }
    if (after) { params.push(after.at, after.id); where.push(`(p.published_at, p.id) < ($${params.length - 1}::timestamptz, $${params.length})`); }
    return this.listed(where.join(" and "), params, "limit $1");
  }
}

/* ------------------------------------------------------------------ routes */

const LINK_SECONDS = 600;
const MAX_LOGO_BYTES = 150_000;
const PostId = z.string().regex(/^post_[a-f0-9]{20}$/);
const Limit = z.coerce.number().int().min(1).max(30).default(10);

/** A cursor is the last post's time and id; it only says where to continue and carries nothing private. */
const encodeCursor = (l: Listed) => Buffer.from(JSON.stringify([l.post.publishedAt, l.post.id])).toString("base64url");
function decodeCursor(cursor: string | undefined): { at: string; id: string } | undefined | null {
  if (!cursor) return undefined;
  try {
    const [at, id] = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as unknown[];
    return typeof at === "string" && !Number.isNaN(Date.parse(at)) && PostId.safeParse(id).success ? { at, id: id as string } : null;
  } catch {
    return null;
  }
}

const publicBusiness = (p: PageRecord): PublicBusiness => ({
  handle: p.handle, name: p.name,
  ...(p.bio ? { bio: p.bio } : {}), ...(p.city ? { city: p.city } : {}),
  ...(p.logoVersion === undefined ? {} : { logoPath: `/v1/businesses/${p.handle}/logo?v=${p.logoVersion}` }),
});
const publicPost = ({ post, page }: Listed) => FeedPost.parse({
  id: post.id, business: publicBusiness(page), caption: post.caption, language: post.language, replay: post.replay, publishedAt: post.publishedAt,
  ...(post.durationSeconds === undefined ? {} : { durationSeconds: post.durationSeconds }),
  videoPath: `/v1/feed/${post.id}/video`, posterPath: `/v1/feed/${post.id}/poster`,
});

const MAGIC: Array<[LogoType, (b: Buffer) => boolean]> = [
  ["image/png", (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))],
  ["image/jpeg", (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ["image/webp", (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP"],
];

/** A logo sent as a data URL. Only PNG, JPEG and WebP: the bytes must start like the type they claim (no SVG, no scripts), under 150 KB. */
export function readLogo(dataUrl: string): Logo | null {
  const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!m) return null;
  const bytes = Buffer.from(m[2]!, "base64");
  const type = m[1] as LogoType;
  return bytes.length > 0 && bytes.length <= MAX_LOGO_BYTES && MAGIC.find(([t]) => t === type)![1](bytes) ? { type, bytes } : null;
}

export interface FeedRouteDeps {
  project: (req: FastifyRequest) => string;
  repo: FeedRepo;
  profiles: ProfileRepo;
  storyboards: StoryboardRepo;
  renders: RenderRepo;
  objects?: ObjectStore;
  /** Whether this reel was made from recorded sample research, read from the reel's own sources and not from the server's mode today. */
  replay: (projectId: string, board: Storyboard) => Promise<boolean>;
  fail: (status: number, code: ApiError["error"]["code"], message: string) => never;
}

export async function registerFeedRoutes(app: FastifyInstance, o: FeedRouteDeps) {
  const ownPage = async (projectId: string) => {
    const page = await o.repo.pageOf(projectId);
    if (!page) return OwnPage.parse({ page: null });
    const posts = await o.repo.list({ limit: 60, projectId });
    return OwnPage.parse({ page: { business: publicBusiness(page), posts: posts.map(publicPost) } });
  };
  /** The workspace's page, made from its profile on first use. */
  const pageFor = async (projectId: string) => {
    const profile = await o.profiles.latest(projectId);
    if (!profile) return o.fail(422, "clarification_needed", "Set up your business profile first, so your page has your name.");
    return o.repo.ensurePage(projectId, { name: profile.name.slice(0, 120), ...(profile.location?.city ? { city: profile.location.city.slice(0, 80) } : {}) });
  };

  // ---- the owner's side: signed in, scoped to their workspace
  app.get("/v1/business/page", async (req) => ownPage(o.project(req)));

  app.put("/v1/business/page", async (req) => {
    const projectId = o.project(req);
    const edit = PageEditInput.parse(req.body ?? {});
    await pageFor(projectId);
    let logo: Logo | null | undefined;
    if (typeof edit.logo === "string") {
      logo = readLogo(edit.logo);
      if (!logo) o.fail(400, "validation_failed", "The logo must be a PNG, JPEG or WebP picture under 150 KB.");
    } else if (edit.logo === null) logo = null;
    await o.repo.editPage(projectId, { ...(edit.bio === undefined ? {} : { bio: edit.bio }), ...(logo === undefined ? {} : { logo }) });
    return ownPage(projectId);
  });

  app.post("/v1/business/posts", async (req, reply) => {
    const projectId = o.project(req);
    const input = PublishReelInput.parse(req.body);
    const job = await o.renders.get(projectId, input.jobId);
    if (!job) return o.fail(404, "not_found", "That video doesn’t exist in this workspace.");
    if (job.status !== "done" || !job.reelKey || !job.posterKey) return o.fail(409, "revision_conflict", "This video isn’t finished yet.");
    const board = await o.storyboards.get(projectId, input.investigationId, job.storyboardId);
    if (!board) return o.fail(404, "not_found", "That storyboard doesn’t exist in this workspace.");
    await pageFor(projectId);
    const { listed, created } = await o.repo.publish(projectId, {
      jobId: job.id, caption: (input.caption || board.title).slice(0, 140), language: board.language,
      ...(job.durationSeconds === null ? {} : { durationSeconds: job.durationSeconds }), replay: await o.replay(projectId, board),
    });
    return reply.status(created ? 201 : 200).send(publicPost(listed));
  });

  app.delete<{ Params: { postId: string } }>("/v1/business/posts/:postId", async (req, reply) => {
    const projectId = o.project(req);
    const id = PostId.safeParse(req.params.postId);
    if (!id.success || !(await o.repo.unpublish(projectId, id.data))) return o.fail(404, "not_found", "That post doesn’t exist in this workspace.");
    return reply.status(204).send();
  });

  // ---- anyone's side: no sign-in, read only, and only what an owner posted
  const publicCache = "public, max-age=15, s-maxage=15, stale-while-revalidate=60";

  app.get<{ Querystring: { limit?: string; cursor?: string } }>("/v1/feed", async (req, reply) => {
    const limit = Limit.parse(req.query.limit);
    const after = decodeCursor(req.query.cursor);
    if (after === null) return o.fail(400, "validation_failed", "That cursor isn’t valid.");
    const rows = await o.repo.list({ limit: limit + 1, ...(after ? { after } : {}) });
    const page = rows.slice(0, limit);
    return reply.header("Cache-Control", publicCache).send({ posts: page.map(publicPost), nextCursor: rows.length > limit ? encodeCursor(page[page.length - 1]!) : null });
  });

  app.get<{ Params: { handle: string } }>("/v1/businesses/:handle", async (req, reply) => {
    const handle = FeedHandle.safeParse(req.params.handle);
    const page = handle.success ? await o.repo.pageByHandle(handle.data) : null;
    if (!page) return o.fail(404, "not_found", "There is no business with that name on Scout.");
    const posts = await o.repo.list({ limit: 60, projectId: page.projectId });
    return reply.header("Cache-Control", publicCache).send({ business: publicBusiness(page), posts: posts.map(publicPost) });
  });

  app.get<{ Params: { handle: string } }>("/v1/businesses/:handle/logo", async (req, reply) => {
    const handle = FeedHandle.safeParse(req.params.handle);
    const logo = handle.success ? await o.repo.logo(handle.data) : null;
    if (!logo) return o.fail(404, "not_found", "This business has no logo.");
    // the picture is the owner's upload: it may only ever be shown as a picture, never run
    return reply.header("Cache-Control", "public, max-age=300").header("X-Content-Type-Options", "nosniff").header("Content-Security-Policy", "default-src 'none'").type(logo.type).send(logo.bytes);
  });

  async function media(req: FastifyRequest<{ Params: { postId: string } }>, reply: FastifyReply, kind: "video" | "poster") {
    const id = PostId.safeParse(req.params.postId);
    const listed = id.success ? await o.repo.post(id.data) : null;
    const job = listed ? await o.renders.get(listed.post.projectId, listed.post.jobId) : null;
    const key = kind === "video" ? job?.reelKey : job?.posterKey;
    if (!job || job.status !== "done" || !key) return o.fail(404, "not_found", "This reel isn’t on Scout any more.");
    const type = kind === "video" ? "video/mp4" : "image/jpeg";
    reply.header("Referrer-Policy", "no-referrer");
    if (o.objects?.signedUrl) return reply.header("Cache-Control", "private, max-age=120").redirect(await o.objects.signedUrl(key, LINK_SECONDS, { contentType: type }), 302);
    const bytes = await o.objects?.get(key);
    if (!bytes) return o.fail(404, "not_found", "This reel isn’t on Scout any more.");
    return reply.header("Cache-Control", "private, max-age=120").header("X-Content-Type-Options", "nosniff").type(type).send(bytes);
  }
  app.get<{ Params: { postId: string } }>("/v1/feed/:postId/video", (req, reply) => media(req, reply, "video"));
  app.get<{ Params: { postId: string } }>("/v1/feed/:postId/poster", (req, reply) => media(req, reply, "poster"));
}
