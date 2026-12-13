/**
 * What goes into the user memory (MEM-01), in one place: each API route an owner drives, turned into log entries. The routes
 * themselves know nothing about memory. The onboarding call is the one exception: its transcript reaches the server without an
 * owner request, so interview.ts hands it to `callEntry`.
 *
 * `words` is only ever the owner's own input. What Scout wrote or found goes in `detail`.
 */
import type { MemoryEventInput } from "@scout/contracts";
import { HOOK_PREFIX } from "@scout/exports";

export interface Exchange {
  method: string;
  /** The route pattern, such as `/v1/investigations/:id/revise`. */
  route: string;
  params: Record<string, string>;
  body: unknown;
  status: number;
  payload: unknown;
  /** The server is writing from a recorded sample rather than a model. */
  sampleWriting?: boolean;
  /** The storyboard a render job was made from, for a reel that gets posted. */
  storyboardOf?: (jobId: string) => Promise<string | undefined>;
}

/** The only reads worth remembering: what came back was not known when the owner asked for it. */
export const RECORDED_READS: ReadonlySet<string> = new Set(["/v1/share/instagram/results/:mediaId", "/v1/outreach/calls/:id"]);

export interface Entry {
  event: MemoryEventInput;
  key?: string;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const lines = (o: Obj, keys: string[]) =>
  keys.flatMap((k) => {
    const v = o[k];
    const text = Array.isArray(v) ? v.filter((x) => typeof x === "string").join(", ") : typeof v === "string" || typeof v === "number" ? String(v) : "";
    return text ? [`${k}: ${text}`] : [];
  });

const PROFILE_KEYS = ["name", "category", "summary", "offerings", "audience", "tone", "languages", "competitors", "market"];
const one = (event: MemoryEventInput, key?: string): Entry[] => [{ event, ...(key ? { key } : {}) }];
const did = (title: string, extra: Partial<MemoryEventInput> = {}, key?: string) => one({ kind: "did", title, ...extra }, key);

export async function entriesFor(x: Exchange): Promise<Entry[]> {
  const body = obj(x.body);
  const out = obj(x.payload);
  const ok = x.status >= 200 && x.status < 300;
  const route = `${x.method} ${x.route}`;
  const ad = (id: string, from?: string, title?: string) => ({ type: "ad" as const, id, ...(from ? { from } : {}), ...(title ? { title } : {}) });
  const channel = str(body.channel) as MemoryEventInput["channel"];

  // what the owner asked: kept even when Scout had to ask back, because they still said it
  if (route === "POST /v1/investigations" || route === "POST /v1/investigations/:id/revise") {
    const words = str(body.text);
    const error = obj(out.error);
    if (!words || (!ok && error.code !== "clarification_needed")) return [];
    const key = str(body.idempotencyKey) ? `ask:${str(body.idempotencyKey)}` : undefined;
    if (out.export) return did("Exported a brief", { words, channel, thread: x.params.id ? { type: "research", id: x.params.id } : undefined }, key);
    const investigation = obj(out.investigation);
    const id = str(investigation.id) ?? x.params.id;
    const move = obj(out.move);
    const detail = [
      ...(str(error.message) ? [`Scout asked: ${str(error.message)}`] : []),
      ...(str(move.spoken) ? [`Scout suggested: ${str(move.spoken)}`] : []),
    ];
    return one({
      kind: "asked", title: x.params.id ? "Changed the research" : "Asked Scout", words, detail, channel,
      thread: id ? { type: "research", id, ...(str(investigation.title) ? { title: str(investigation.title) } : {}) } : undefined,
    }, key);
  }
  if (!ok) return [];

  switch (route) {
    case "POST /v1/memory/said": {
      const words = str(body.text);
      return words && words.length >= 6 ? one({ kind: "said", title: "Said to Scout", words, channel: "browser" }) : [];
    }
    case "POST /v1/investigations/:id/restore":
      return did(`Went back to version ${String(body.targetRevision)}`, { thread: { type: "research", id: x.params.id! } }, `restore:${String(body.idempotencyKey)}`);
    case "POST /v1/captures":
      return did(`Saved a page: ${str(out.title) ?? str(out.url) ?? "untitled"}`, { detail: str(out.url) ? [str(out.url)!] : undefined });
    case "POST /v1/investigations/:id/storyboard": {
      const shots = list(out.shots);
      const id = str(out.id);
      if (!id) return [];
      const detail = [
        ...(str(shots[0]?.voiceover) ? [`${HOOK_PREFIX}${str(shots[0]!.voiceover)}`] : []),
        // the saved storyboard keeps Scout's own concept as its idea; the owner's words are already in `words`
        ...(str(out.idea) && str(out.idea) !== str(body.idea) ? [`Story: ${str(out.idea)}`] : []),
        ...shots.map((s) => `Shot ${String(s.n)} (${String(s.beat)}): “${str(s.voiceover) ?? ""}”${str(s.onScreenText) ? ` [on screen: ${str(s.onScreenText)}]` : ""} · ${str(s.visual) ?? ""}`),
      ];
      return one({ kind: "made", title: "Wrote an ad script", words: str(body.idea), detail, thread: ad(id, x.params.id, str(out.title)), replay: x.sampleWriting || undefined }, `script:${id}`);
    }
    case "POST /v1/investigations/:id/storyboards/:storyboardId/hook": {
      const line = str(list(out.shots)[0]?.voiceover);
      return line
        ? did("Chose another opening for the ad", { detail: [`${HOOK_PREFIX}${line}`], thread: ad(x.params.storyboardId!, x.params.id, str(out.title)), replay: x.sampleWriting || undefined }, `hook:${x.params.storyboardId}`)
        : [];
    }
    case "POST /v1/investigations/:id/storyboards/:storyboardId/images/:shot":
      return x.status === 201
        ? one({ kind: "made", title: `Made the picture for shot ${x.params.shot}`, thread: ad(x.params.storyboardId!, x.params.id) }, `picture:${x.params.storyboardId}:${x.params.shot}`)
        : [];
    case "POST /v1/investigations/:id/storyboards/:storyboardId/approve":
      return did("Approved the ad", { thread: ad(x.params.storyboardId!, x.params.id) }, `approve:${x.params.storyboardId}`);
    case "POST /v1/investigations/:id/storyboards/:storyboardId/render": {
      const job = str(obj(out.job).id);
      return x.status === 202 && job ? one({ kind: "made", title: "Started the reel video", thread: ad(x.params.storyboardId!, x.params.id) }, `render:${job}`) : [];
    }
    case "POST /v1/business/posts": {
      const job = str(body.jobId);
      const board = job ? await x.storyboardOf?.(job) : undefined;
      return did("Posted a reel on the Scout feed", { words: str(body.caption), thread: board ? ad(board, str(body.investigationId)) : undefined }, `post:${job}`);
    }
    case "DELETE /v1/business/posts/:postId":
      return did("Took a reel off the Scout feed");
    case "POST /v1/share/instagram/reel":
      return did("Posted a reel on Instagram", { words: str(body.caption) });
    case "GET /v1/share/instagram/results/:mediaId":
      return str(out.say) ? did("Instagram results", { detail: [str(out.say)!] }, `instagram:${x.params.mediaId}`) : [];
    case "POST /v1/business/profile":
      return did("Set up the business profile", { words: str(body.link), detail: lines(out, PROFILE_KEYS) });
    case "POST /v1/business/profile/:profileId/maps":
      return did("Added the Google Maps listing", { words: str(body.link) });
    case "PUT /v1/business/profile":
      return did("Edited the business profile", { detail: lines(body, [...PROFILE_KEYS, "confirmed"]) });
    case "PUT /v1/business/page":
      return did("Edited the public page", { words: str(body.bio), detail: body.logo !== undefined ? [body.logo === null ? "Removed the logo" : "Changed the logo"] : undefined });
    case "POST /v1/business/photos":
      return did("Added a photo of the business");
    case "POST /v1/business/photos/import":
      return did("Brought in photos of the business from online");
    case "DELETE /v1/business/photos/:photoId":
      return did("Removed a photo");
    case "POST /v1/outreach/prospects": {
      const words = [str(body.customers), str(body.area)].filter(Boolean).join(" · ");
      return x.status === 201 ? one({ kind: "asked", title: "Looked for businesses to sell to", words }) : [];
    }
    case "POST /v1/outreach/calls": {
      const pitch = obj(body.pitch);
      const prospect = str(obj(body.prospect).name) ?? "a business";
      return did(`${out.mode === "test_call" ? "Placed a test call" : "Rehearsed a call"} to ${prospect}`, {
        words: [str(pitch.offer), str(pitch.nextStep)].filter(Boolean).join("\n") || undefined,
        detail: list(out.transcript).map((t) => `${t.speaker === "scout" ? "Scout" : "Them (rehearsed)"}: ${str(t.text) ?? ""}`),
        replay: out.mode === "simulated" || undefined,
      });
    }
    case "GET /v1/outreach/calls/:id": {
      const turns = list(out.transcript);
      if (out.status !== "done" || !turns.length) return [];
      const id = String(x.params.id).split(".")[0]!;
      return one({
        kind: "call", title: str(out.summary) ? `Test call: ${str(out.summary)}` : "Test call",
        // the person on the other end is playing the business, so their lines are not the owner's facts
        detail: turns.map((t) => `${t.speaker === "scout" ? "Scout" : "Person on the phone"}: ${str(t.text) ?? ""}`),
        thread: { type: "call", id, title: "Test call" }, channel: "phone",
      }, `outreach:${id}`);
    }
    default:
      return [];
  }
}

/** The onboarding call, from its transcript ("assistant: …" and "user: …" lines). */
/**
 * `story` is what Scout took from a live call as shop facts ("How it started: since 1986"). Those lines lead the entry's detail (the
 * log keeps 80 lines, so a long call can't push them out), and forgetting the call forgets the facts that quote them.
 */
export function callEntry(call: { id: string; channel: "phone" | "web" }, transcript: string, mode: "live" | "replay", story: readonly string[] = []): Entry {
  const turns: Array<{ owner: boolean; text: string }> = [];
  for (const raw of transcript.split(/\n+/)) {
    const m = /^\s*(assistant|user|agent|bot|human)\s*:\s*(.*)$/i.exec(raw);
    if (m) turns.push({ owner: /^(user|human)$/i.test(m[1]!), text: m[2]!.trim() });
    else if (turns.length && raw.trim()) turns.at(-1)!.text += ` ${raw.trim()}`;
  }
  const sample = mode === "replay";
  const title = sample ? "Sample onboarding call (a recording, not your voice)" : "Onboarding call with Scout";
  return {
    key: `call:${call.id}`,
    event: {
      kind: "call", title, channel: call.channel === "phone" ? "phone" : "browser",
      words: sample ? undefined : turns.filter((t) => t.owner && t.text).map((t) => t.text).join("\n") || undefined,
      detail: [...(sample ? [] : story), ...turns.filter((t) => t.text).map((t) => `${t.owner ? "You" : "Scout"}: ${t.text}`)],
      thread: { type: "call", id: call.id, title },
      replay: sample || undefined,
    },
  };
}
