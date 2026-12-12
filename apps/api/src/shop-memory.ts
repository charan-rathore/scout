/**
 * Shop memory (design: docs/architecture/shop-memory.md). What Scout keeps for a signed-in shop, private to its
 * workspace: products and prices, timings, plans, what not to promote, what customers say, results of posted reels.
 * Facts come only from the owner's own words or the shop's own sources, never from Scout's guesses, and each keeps
 * its source. The owner can see every fact and delete one, or all.
 *
 * Storage: MongoDB Atlas when MONGODB_URI is set (one document per fact, collection `shop_facts`, indexed by
 * workspace), else Postgres when the API has a database, else an in-process map (local runs and tests). Atlas also gives
 * vector search for the next step: retrieving past facts and enrichment pages by meaning.
 */
import { ownerOffer } from "@scout/onboarding";
import { randomUUID } from "node:crypto";
import type { ShopFact, ShopFactInput } from "@scout/contracts";
import type { SqlClient } from "@scout/rewind";

export interface MemoryStore {
  readonly kind: "mongodb" | "postgres" | "memory";
  list(workspace: string): Promise<ShopFact[]>;
  /** `at` keeps the date the thing was said when an older fact is written again; it is now otherwise. */
  add(workspace: string, input: ShopFactInput, at?: string): Promise<ShopFact>;
  remove(workspace: string, id: string): Promise<boolean>;
  clear(workspace: string): Promise<number>;
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}₹]+/gu, " ").trim();
/** One fact per thing said: the key every store files it under. */
export const factKey = (f: Pick<ShopFactInput, "kind" | "text">) => `${f.kind}:${norm(f.text.trim().slice(0, 400))}`;
const make = (input: ShopFactInput, at = new Date().toISOString()): ShopFact => ({
  id: randomUUID(),
  kind: input.kind,
  text: input.text.trim().slice(0, 400),
  source: input.source ?? "owner",
  ...(input.said ? { said: input.said.slice(0, 600) } : {}),
  at,
});

export function memoryStore(): MemoryStore {
  const byWs = new Map<string, ShopFact[]>();
  return {
    kind: "memory",
    async list(ws) { return [...(byWs.get(ws) ?? [])].sort((a, b) => b.at.localeCompare(a.at)); },
    async add(ws, input, at) {
      const all = byWs.get(ws) ?? [];
      // the same fact said twice is one fact, refreshed: the newer words win
      const same = all.findIndex((f) => f.kind === input.kind && norm(f.text) === norm(input.text));
      const fact = make(input, at);
      if (same >= 0) all.splice(same, 1);
      all.push(fact);
      if (all.length > 500) all.shift();
      byWs.set(ws, all);
      return fact;
    },
    async remove(ws, id) {
      const all = byWs.get(ws) ?? [];
      const i = all.findIndex((f) => f.id === id);
      if (i < 0) return false;
      all.splice(i, 1);
      return true;
    },
    async clear(ws) { const n = byWs.get(ws)?.length ?? 0; byWs.delete(ws); return n; },
  };
}

/** The slice of a MongoDB collection this store uses, so tests can fake it. */
export interface FactsCollection {
  find(q: Record<string, unknown>, o?: Record<string, unknown>): { sort(s: Record<string, 1 | -1>): { limit(n: number): { toArray(): Promise<Array<Record<string, unknown>>> } } };
  findOneAndUpdate(q: Record<string, unknown>, u: Record<string, unknown>, o: Record<string, unknown>): Promise<unknown>;
  deleteOne(q: Record<string, unknown>): Promise<{ deletedCount?: number }>;
  deleteMany(q: Record<string, unknown>): Promise<{ deletedCount?: number }>;
}

export function mongoStore(facts: FactsCollection): MemoryStore {
  const toFact = (d: Record<string, unknown>): ShopFact => {
    const { _id, workspace, key, ...rest } = d;
    void _id; void workspace; void key;
    return rest as unknown as ShopFact;
  };
  return {
    kind: "mongodb",
    async list(ws) {
      return (await facts.find({ workspace: ws }, { projection: { _id: 0 } }).sort({ at: -1 }).limit(500).toArray()).map(toFact);
    },
    async add(ws, input, at) {
      const fact = make(input, at);
      // upsert on (workspace, kind, normalised text): saying it again refreshes it
      await facts.findOneAndUpdate(
        { workspace: ws, key: `${fact.kind}:${norm(fact.text)}` },
        {
          $set: { ...fact, workspace: ws, key: `${fact.kind}:${norm(fact.text)}` },
          // Mongo's $set preserves omitted fields, unlike the in-memory replacement.
          ...(fact.said === undefined ? { $unset: { said: "" } } : {}),
        },
        { upsert: true },
      );
      return fact;
    },
    async remove(ws, id) { return ((await facts.deleteOne({ workspace: ws, id })).deletedCount ?? 0) > 0; },
    async clear(ws) { return (await facts.deleteMany({ workspace: ws })).deletedCount ?? 0; },
  };
}

/** Connect to Atlas once per process (a serverless instance reuses it across requests). */
export async function connectMongoStore(uri: string, dbName = "scout"): Promise<MemoryStore> {
  const { MongoClient } = await import("mongodb");
  const client = new MongoClient(uri, { maxPoolSize: 5, serverSelectionTimeoutMS: 5000, appName: "scout" });
  await client.connect();
  const coll = client.db(dbName).collection("shop_facts");
  await coll.createIndex({ workspace: 1, key: 1 }, { unique: true }).catch(() => undefined);
  await coll.createIndex({ workspace: 1, at: -1 }).catch(() => undefined);
  return mongoStore(coll as unknown as FactsCollection);
}

/** Same DDL as supabase/migrations/0015_memory_events.sql, created on first use. */
export function sqlStore(db: SqlClient): MemoryStore {
  let ready: Promise<void> | undefined;
  const ensure = () =>
    (ready ??= (async () => {
      await db.query(`create table if not exists shop_facts (project_id text not null references projects (id) on delete cascade, key text not null,
        id text not null, at timestamptz not null, payload jsonb not null, primary key (project_id, key))`);
      await db.query("alter table shop_facts enable row level security");
    })().catch((e) => {
      ready = undefined;
      throw e;
    }));
  return {
    kind: "postgres",
    async list(ws) {
      await ensure();
      const { rows } = await db.query<{ payload: unknown }>("select payload from shop_facts where project_id = $1 order by at desc limit 500", [ws]);
      return rows.map((r) => (typeof r.payload === "string" ? JSON.parse(r.payload) : r.payload) as ShopFact);
    },
    async add(ws, input, at) {
      await ensure();
      const fact = make(input, at);
      await db.query("insert into projects (id, name) values ($1, $1) on conflict (id) do nothing", [ws]);
      await db.query(`insert into shop_facts (project_id, key, id, at, payload) values ($1, $2, $3, $4, $5)
        on conflict (project_id, key) do update set id = excluded.id, at = excluded.at, payload = excluded.payload`,
        [ws, factKey(fact), fact.id, fact.at, JSON.stringify(fact)]);
      return fact;
    },
    async remove(ws, id) {
      await ensure();
      return (await db.query("delete from shop_facts where project_id = $1 and id = $2 returning id", [ws, id])).rows.length > 0;
    },
    async clear(ws) {
      await ensure();
      return (await db.query("delete from shop_facts where project_id = $1 returning id", [ws])).rows.length;
    },
  };
}

/* ------------------------------------------------------------ facts from what the owner says */

// Require a currency marker or explicit per-unit wording. "Bread 40 packets" is stock.
const PRICE = /([\p{L}\p{M}][\p{L}\p{M} ]{1,40}?) +((?:₹|rs\.?|रु\.?) *)?([1-9]\d{0,6}|[1-9]\d{0,2},\d{3}) *(rupaye|rupaiye|rupees|rupee|rs|₹|रुपये|रुपए)? *(ka|ki|ke|का|की|के|per|प्रति)? *(kilo|kg|किलो|piece|pc|dozen|darjan|दर्जन|plate|प्लेट|packet|pack)(?![\p{L}\p{M}\p{N}])/giu;

function prices(said: string): ShopFactInput[] {
  if (/[?？]/u.test(said)) return [];
  const byItem = new Map<string, string | null>();
  const normalized = said.replace(/[०-९]/gu, d => String(d.charCodeAt(0) - 0x966));
  for (const clause of normalized.split(/[,;।](?!\d)|\s+(?:aur|and|और)\s+/iu)) {
    if (/[?%]|\b(?:no|not|nahi|nahin|maybe|if|kya|or|ya|from|was|about)\b|नहीं|क्या|या |शायद/iu.test(clause)) continue;
    for (const m of clause.matchAll(PRICE)) {
      if (!m[2] && !m[4] && !/^(per|प्रति)$/iu.test(m[5] ?? "")) continue;
      const item = m[1]!.trim().replace(/ (?:ab|now|अब)$/iu, "");
      const unit = m[6]!.toLowerCase();
      const key = item.toLowerCase() + ":" + unit;
      const value = `${item}: ₹${m[3]!.replace(",", "")} per ${unit}`;
      byItem.set(key, byItem.has(key) && byItem.get(key) !== value ? null : value);
    }
  }
  return [...byItem.values()].flatMap(text => text ? [{ kind: "price" as const, text, said }] : []).slice(0, 4);
}
const TIMING = /(subah|shaam|raat|सुबह|शाम|रात|morning|evening)?\s*(\d{1,2})\s*(?:baje|बजे|am|pm|o'?clock)\s*(?:se|tak|से|तक)?.{0,20}?(khul|band|खुल|बंद|open|close)/iu;
const CLOSED_DAY = /(somvaar|mangalvaar|budhvaar|guruvaar|shukravaar|shanivaar|ravivaar|sunday|monday|tuesday|wednesday|thursday|friday|saturday|सोमवार|मंगलवार|बुधवार|गुरुवार|शुक्रवार|शनिवार|रविवार)\s*(?:ko)?\s*(?:band|बंद|closed|chutti|छुट्टी)/iu;
const OCCASION = /(diwali|holi|navratri|eid|rakhi|raksha bandhan|christmas|new year|shaadi|wedding|dussehra|karva chauth|दिवाली|होली|नवरात्रि|ईद|राखी|शादी)/iu;
const PLAN_VERB = /(karenge|karna hai|chahta|chahti|plan|lagayenge|banayenge|denge|offer|करेंगे|करना है|चाहता|चाहती)/iu;
const AVOID = /(discount\s*(?:nahi|mat|na)|no discount|(?:mat|nahi|na)\s*(?:dikhana|dikhao|promote|dalna)|don'?t\s+(?:show|promote|post)|डिस्काउंट\s*नहीं|मत\s*(?:दिखाना|डालना))/iu;
const SELL = /(?:hum|ham|we|हम)\s+(.{3,60}?)\s+(?:bechte|banate|sell|make|बेचते|बनाते)/iu;

/** Facts an owner stated in one utterance. Pure and conservative: when unsure, nothing. Tested. */
export function factsFromSaid(said: string): ShopFactInput[] {
  const s = said.replace(/\s+/g, " ").trim();
  if (s.length < 6) return [];
  const offer = ownerOffer(s);
  // A voice observation is not a permanent promise of stock or a per-unit price.
  if (offer) return [{ kind: "product", text: offer.product, said: s }];
  const out = prices(s);
  const t = s.match(TIMING);
  if (t) out.push({ kind: "timing", text: `${/band|बंद|close/i.test(t[3]!) ? "closes" : "opens"} at ${t[2]}${t[1] ? ` (${t[1]})` : ""}`, said: s });
  const d = s.match(CLOSED_DAY);
  if (d) out.push({ kind: "timing", text: `closed on ${d[1]}`, said: s });
  if (OCCASION.test(s) && PLAN_VERB.test(s)) out.push({ kind: "plan", text: s.slice(0, 200), said: s });
  if (AVOID.test(s)) out.push({ kind: "avoid", text: s.slice(0, 200), said: s });
  const m = s.match(SELL);
  if (m) out.push({ kind: "product", text: m[1]!.trim(), said: s });
  return out;
}
