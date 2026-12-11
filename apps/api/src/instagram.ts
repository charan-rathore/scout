/**
 * The owner's own Instagram, through Composio: connect once, post Scout's reel, and read how it did, so next week's move
 * starts from the shop's real results instead of the street alone. Each workspace is its own Composio user
 * (`scout-<projectId>`), so one shop's connection can never post for another, and Scout never holds Instagram tokens.
 *
 * Instagram's API only serves Business and Creator accounts linked to a Facebook Page; a personal account gets a plain
 * "switch to a professional account" message. The video must be at a public HTTPS URL (the reel's 7-day share link).
 */
import { Composio } from "@composio/core";
import type { ComposioConfig, ComposioSessionLike } from "./composio.js";

export const INSTAGRAM = "instagram";
export const T = {
  user: "INSTAGRAM_GET_USER_INFO",
  container: "INSTAGRAM_POST_IG_USER_MEDIA",
  status: "INSTAGRAM_GET_POST_STATUS",
  publish: "INSTAGRAM_POST_IG_USER_MEDIA_PUBLISH",
  insights: "INSTAGRAM_GET_IG_MEDIA_INSIGHTS",
  media: "INSTAGRAM_GET_IG_USER_MEDIA",
} as const;

export class InstagramNotConnected extends Error {
  constructor(public connectLink: string | undefined) {
    super("Instagram isn't connected yet. Connect your shop's Instagram, then post again.");
  }
}

export const composioUserFor = (projectId: string) => `scout-${projectId}`;

export async function instagramSession(cfg: ComposioConfig, projectId: string): Promise<ComposioSessionLike> {
  const scoped = { ...cfg, userId: composioUserFor(projectId) };
  if (cfg.createSession) return cfg.createSession(scoped);
  const composio = new Composio({ apiKey: cfg.apiKey, baseURL: cfg.baseUrl });
  return (await composio.create(scoped.userId, { toolkits: [INSTAGRAM] })) as unknown as ComposioSessionLike;
}

/** The first string field named like an id anywhere in a tool result. Pure, tested. */
export function findId(data: unknown, names = ["id", "creation_id", "ig_user_id", "user_id", "media_id"]): string | undefined {
  if (!data || typeof data !== "object") return undefined;
  for (const [k, v] of Object.entries(data as Record<string, unknown>)) if (names.includes(k) && (typeof v === "string" || typeof v === "number") && String(v).length > 3) return String(v);
  for (const v of Object.values(data as Record<string, unknown>)) {
    const r = findId(v, names);
    if (r) return r;
  }
  return undefined;
}

/** Container status: FINISHED, IN_PROGRESS, ERROR, EXPIRED or PUBLISHED, wherever the tool put it. Pure, tested. */
export function findStatus(data: unknown): string | undefined {
  if (!data || typeof data !== "object") return undefined;
  for (const [k, v] of Object.entries(data as Record<string, unknown>)) if ((k === "status_code" || k === "status") && typeof v === "string") return v.toUpperCase();
  for (const v of Object.values(data as Record<string, unknown>)) {
    const r = findStatus(v);
    if (r) return r;
  }
  return undefined;
}

/** Insight rows ({name, values:[{value}]} or {name, value}) as a flat map. Pure, tested. */
export function readInsights(data: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  const walk = (o: unknown) => {
    if (Array.isArray(o)) return o.forEach(walk);
    if (!o || typeof o !== "object") return;
    const r = o as Record<string, unknown>;
    if (typeof r.name === "string") {
      const v = typeof r.value === "number" ? r.value : Array.isArray(r.values) ? (r.values[0] as { value?: unknown } | undefined)?.value : undefined;
      if (typeof v === "number") out[r.name] = v;
    }
    Object.values(r).forEach(walk);
  };
  walk(data);
  return out;
}

const notConnected = (e: string) => /connect|no .*account|not authori|auth|token/i.test(e);

async function run(s: ComposioSessionLike, tool: string, args: Record<string, unknown>) {
  let r: Awaited<ReturnType<ComposioSessionLike["execute"]>>;
  try { r = await s.execute(tool, args); } catch (e) { r = { data: {}, error: (e as Error).message, logId: "" }; }
  if (r.error) {
    if (notConnected(r.error)) throw new InstagramNotConnected(await s.authorize(INSTAGRAM).then((x) => x.redirectUrl ?? undefined, () => undefined));
    if (/personal|professional|business account/i.test(r.error)) throw new Error("Instagram only lets Business or Creator accounts post through apps. Switch the shop's account to Professional in Instagram settings (free), then try again.");
    throw new Error(`Instagram said no${r.logId ? ` (log ${r.logId})` : ""}: ${r.error.slice(0, 200)}`);
  }
  return r.data;
}

export async function connectInstagram(cfg: ComposioConfig, projectId: string): Promise<{ connectLink?: string }> {
  const s = await instagramSession(cfg, projectId);
  const r = await s.authorize(INSTAGRAM);
  return r.redirectUrl ? { connectLink: r.redirectUrl } : {};
}

/** Post the reel: container, wait until Instagram has processed the video (up to ~2 min), publish. */
export async function postReel(cfg: ComposioConfig, projectId: string, input: { videoUrl: string; caption: string }, o: { sleep?: (ms: number) => Promise<void>; tries?: number } = {}) {
  const sleep = o.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const s = await instagramSession(cfg, projectId);
  const igUser = findId(await run(s, T.user, {}), ["id", "ig_user_id", "user_id"]);
  if (!igUser) throw new Error("Couldn't read the connected Instagram account. Reconnect it and try again.");
  const creation = findId(await run(s, T.container, { ig_user_id: igUser, media_type: "REELS", video_url: input.videoUrl, caption: input.caption.slice(0, 2200), share_to_feed: true }), ["id", "creation_id"]);
  if (!creation) throw new Error("Instagram didn't accept the video. Try again in a minute.");
  for (let i = 0; i < (o.tries ?? 24); i++) {
    const st = findStatus(await run(s, T.status, { ig_container_id: creation, creation_id: creation }));
    if (st === "FINISHED" || st === "PUBLISHED") break;
    if (st === "ERROR" || st === "EXPIRED") throw new Error("Instagram couldn't process the video. Scout will try a smaller file next time.");
    await sleep(5000);
  }
  const mediaId = findId(await run(s, T.publish, { ig_user_id: igUser, creation_id: creation }), ["id", "media_id"]);
  return { mediaId, igUser };
}

/** How a posted reel did: reach, plays, likes, saves, shares, comments. Instagram can lag up to 48 hours. */
export async function reelResults(cfg: ComposioConfig, projectId: string, mediaId: string) {
  const s = await instagramSession(cfg, projectId);
  return readInsights(await run(s, T.insights, { ig_media_id: mediaId, metric: ["reach", "plays", "likes", "saved", "shares", "comments"] }));
}

/** One line Scout can say about a reel's results, in Hinglish, with the number that matters most for a shop: saves. */
export function sayResults(m: Record<string, number>): string {
  const reach = m.reach ?? m.plays;
  if (!reach) return "Reel ke numbers abhi Instagram ne nahi diye. Kal tak aa jaate hain.";
  const saves = m.saved ?? 0;
  const parts = [`Aapki reel ${reach.toLocaleString("en-IN")} logon tak pahunchi`];
  if (saves) parts.push(`${saves} ne save ki, yaani aane ka soch rahe hain`);
  if (m.shares) parts.push(`${m.shares} ne aage bheji`);
  return `${parts.join(", ")}.${saves / reach > 0.02 ? " Ye achha hai: isi tarah ki ek aur banaiye." : " Agli reel pehle 2 second mein daam ya offer dikhaye."}`;
}
