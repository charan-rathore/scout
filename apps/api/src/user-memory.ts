/**
 * The user memory's service and routes (MEM-01): records entries, keeps the facts the owner stated in step with them, hands the AI
 * a digest, and lets the owner read, download and forget all of it. Private to the workspace (app.ts's onRequest hook has already
 * checked the signed-in owner's access).
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { MemoryBook, MemoryDidInput, MemoryEventInput, ShopFactInput, ShopMemory, type ApiError, type MemoryEvent, type ShopFact } from "@scout/contracts";
import { compileMemory, isSpokenTwin, memoryDigest, threadSlug, type MemoryDigest } from "@scout/exports";
import type { Entry } from "./memory-capture.js";
import { redact, type MemoryLog } from "./memory-log.js";
import { factKey, factsFromSaid, storyFact, type MemoryStore as FactStore } from "./shop-memory.js";
import type { ProfileRepo } from "./profiles.js";

export interface UserMemoryOptions {
  log: MemoryLog;
  facts?: () => Promise<FactStore>;
  onError: (error: unknown, message: string) => void;
}

export function userMemory(o: UserMemoryOptions) {
  /** The facts store is separate and may be unreachable: the memory still reads without it. */
  const facts = async (workspace: string): Promise<ShopFact[]> => {
    if (!o.facts) return [];
    try {
      return await (await o.facts()).list(workspace);
    } catch (error) {
      o.onError(error, "Could not read shop facts");
      return [];
    }
  };

  return {
    facts,
    /** Never throws: remembering must not fail the thing being remembered. */
    async record(workspace: string, entries: readonly Entry[]) {
      for (const { event, key } of entries) {
        try {
          await o.log.add(workspace, event, key);
          // a price or a timing said in a request or on a call is a fact too (spoken lines are filed by /v1/memory/said)
          if (!o.facts || !event.words || event.replay || (event.kind !== "asked" && event.kind !== "call")) continue;
          const found = event.words.split("\n").flatMap((line) => factsFromSaid(redact(line)));
          if (!found.length) continue;
          const store = await o.facts();
          for (const fact of found) await store.add(workspace, fact);
        } catch (error) {
          o.onError(error, "Could not add to the user memory");
        }
      }
    },
    async digest(workspace: string): Promise<MemoryDigest | undefined> {
      try {
        const [events, known] = await Promise.all([o.log.list(workspace), facts(workspace)]);
        return memoryDigest({ events, facts: known });
      } catch (error) {
        o.onError(error, "Could not read the user memory");
        return undefined;
      }
    },
  };
}

/**
 * The facts an entry states, with the sentence each came from. Only the owner's requests, voice lines and calls state facts; a call
 * also states the story Scout took from it, on its own lines of the detail.
 */
const statedIn = (event: MemoryEvent): ShopFactInput[] =>
  event.replay || (event.kind !== "said" && event.kind !== "asked" && event.kind !== "call")
    ? []
    : [
        ...(event.kind === "said" ? [event.words ?? ""] : (event.words ?? "").split("\n")).flatMap((line) => factsFromSaid(redact(line))),
        ...(event.kind === "call" ? (event.detail ?? []).flatMap((line) => storyFact(line) ?? []) : []),
      ];

/**
 * Forgetting entries also forgets what they taught. A fact that the remaining entries state too is kept, quoting one of those
 * instead; a fact typed in directly has no sentence behind it and is left alone.
 */
async function forgetDerived(store: FactStore, workspace: string, forgotten: readonly MemoryEvent[], kept: readonly MemoryEvent[]) {
  const taught = new Set(forgotten.flatMap(statedIn).map(factKey));
  if (!taught.size) return;
  // oldest first, so the newest surviving sentence for each fact is the one left in the map
  const support = new Map(kept.flatMap((event) => statedIn(event).map((fact) => [factKey(fact), { fact, at: event.at }] as const)));
  for (const known of await store.list(workspace)) {
    const key = factKey(known);
    if (!known.said || !taught.has(key)) continue;
    const other = support.get(key);
    if (other) await store.add(workspace, other.fact, other.at);
    else await store.remove(workspace, known.id);
  }
}

const FORGOTTEN = "(forgotten)";
const literal = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Finds a forgotten fact in any text: a line that states it, however it was worded or spaced, or the sentence it was quoted from.
 * A fact's quote has its whitespace collapsed and is cut at 600 characters, so an exact match would miss what was typed.
 */
function traceOf(fact: ShopFact) {
  const key = factKey(fact);
  const words = fact.said ? redact(fact.said).trim().split(/\s+/).map(literal).join("\\s+") : undefined;
  const states = (line: string) => [...factsFromSaid(line), storyFact(line)].some((f) => f && factKey(f) === key);
  const scrub = (text: string) =>
    (words ? text.replace(new RegExp(words, "g"), FORGOTTEN) : text).split("\n").map((line) => (states(line) ? FORGOTTEN : line)).join("\n");
  return { scrub, in: (text: string) => scrub(text) !== text };
}
type Trace = ReturnType<typeof traceOf>;

/** Take a forgotten fact out of an entry, wherever it was kept. Undefined when the entry never held it. */
function without(event: MemoryEvent, trace: Trace): MemoryEventInput | undefined {
  const { id, at, ...rest } = event;
  void id; void at;
  const next: MemoryEventInput = {
    ...rest,
    title: trace.scrub(rest.title),
    words: rest.words === undefined ? undefined : trace.scrub(rest.words),
    detail: rest.detail?.map(trace.scrub),
    thread: rest.thread && { ...rest.thread, title: rest.thread.title === undefined ? undefined : trace.scrub(rest.thread.title) },
  };
  return JSON.stringify(next) === JSON.stringify(rest) ? undefined : next;
}

/**
 * Other facts read from the same sentence must not keep it either: one whose text is that sentence (a plan, a thing not to show)
 * goes with it, and one that only quotes it loses the quote.
 */
async function unquote(store: FactStore, workspace: string, forgotten: ShopFact, others: readonly ShopFact[], trace: Trace) {
  for (const other of others) {
    if (other.id === forgotten.id) continue;
    if (trace.in(other.text)) await store.remove(workspace, other.id);
    else if (other.said && trace.in(other.said)) await store.add(workspace, { kind: other.kind, text: other.text, source: other.source }, other.at);
  }
}

interface RouteOptions {
  project: (req: FastifyRequest) => string;
  log: MemoryLog;
  facts?: () => Promise<FactStore>;
  profiles: ProfileRepo;
  memory: ReturnType<typeof userMemory>;
  fail: (status: number, code: ApiError["error"]["code"], message: string) => never;
}

export async function registerMemoryRoutes(app: FastifyInstance, o: RouteOptions) {
  const store = async () => {
    if (!o.facts) return o.fail(503, "provider_unavailable", "Shop memory isn't switched on here.");
    try {
      return await o.facts();
    } catch {
      return o.fail(503, "provider_unavailable", "Scout's memory store can't be reached right now.");
    }
  };
  const gone = (reply: FastifyReply, message: string) => reply.status(404).send({ error: { code: "not_found", message } } satisfies ApiError);
  const book = async (workspace: string) => {
    const [events, facts, profile] = await Promise.all([o.log.list(workspace), o.memory.facts(workspace), o.profiles.latest(workspace)]);
    return { events, pages: compileMemory({ events, facts, profile }) };
  };

  app.get("/v1/memory", async (req) => {
    const m = await store();
    return ShopMemory.parse({ facts: await m.list(o.project(req)), store: m.kind });
  });
  app.post("/v1/memory", async (req, reply) => {
    const m = await store();
    return reply.status(201).send(await m.add(o.project(req), ShopFactInput.parse(req.body)));
  });
  app.post("/v1/memory/said", async (req) => {
    const { text } = z.object({ text: z.string().trim().min(1).max(600) }).parse(req.body);
    const found = factsFromSaid(redact(text));
    if (!found.length || !o.facts) return { added: [] };
    const m = await store();
    const ws = o.project(req);
    return { added: await Promise.all(found.map((f) => m.add(ws, f))) };
  });

  /** The whole memory as linked markdown pages, compiled now from the log. */
  app.get("/v1/memory/pages", async (req, reply) => {
    const { events, pages } = await book(o.project(req));
    return reply.header("Cache-Control", "private, no-store").send(MemoryBook.parse({ pages, events: events.length }));
  });
  /** A share or a download happens in the browser, so the browser says so. */
  app.post("/v1/memory/did", async (req, reply) => {
    const { action, what } = MemoryDidInput.parse(req.body);
    const verb = { shared: "Shared", copied_link: "Copied the link to", downloaded: "Downloaded" }[action];
    await o.memory.record(o.project(req), [{ event: { kind: "did", title: `${verb} ${what}`.slice(0, 200) } }]);
    return reply.status(204).send();
  });
  /** Forget everything on one call, ad or research page. */
  app.delete("/v1/memory/pages/:slug", async (req, reply) => {
    const { slug } = z.object({ slug: z.string().regex(/^(call|ad|research)-[a-z0-9-]{1,70}$/) }).parse(req.params);
    const ws = o.project(req);
    const events = await o.log.list(ws);
    const onPage = events.filter((e) => e.thread && threadSlug(e.thread) === slug);
    if (!onPage.length) return gone(reply, "There is nothing left to forget on that page.");
    // the spoken line that became one of these requests is hidden behind it, and goes with it
    const forgotten = events.filter((e) => onPage.includes(e) || onPage.some((request) => isSpokenTwin(e, request)));
    // facts first: if their store is unreachable nothing is removed, and the owner can try again
    if (o.facts) await forgetDerived(await store(), ws, forgotten, events.filter((e) => !forgotten.includes(e)));
    return { removed: await o.log.remove(ws, forgotten.map((e) => e.id)) };
  });

  app.delete("/v1/memory/:id", async (req, reply) => {
    const { id } = z.object({ id: z.string().min(1).max(64) }).parse(req.params);
    const m = await store();
    const ws = o.project(req);
    const known = await m.list(ws);
    const fact = known.find((f) => f.id === id);
    // forgetting a fact also takes what stated it out of the log and the other facts, or the AI would read it back from there.
    // The fact itself goes last, so a failure part-way leaves it there to forget again.
    if (fact) {
      const trace = traceOf(fact);
      for (const event of await o.log.list(ws)) {
        const next = without(event, trace);
        if (next) await o.log.replace(ws, event.id, next);
      }
      await unquote(m, ws, fact, known, trace);
    }
    return (await m.remove(ws, id)) ? reply.status(204).send() : gone(reply, "That fact is already gone.");
  });
  app.delete("/v1/memory", async (req) => {
    const ws = o.project(req);
    const forgotten = await o.log.clear(ws);
    const removed = o.facts ? await (await store()).clear(ws) : 0;
    return { removed, forgotten };
  });
}
