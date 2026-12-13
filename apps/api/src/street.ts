import type { FastifyInstance, FastifyRequest } from "fastify";
import { ShopsHere, ShopsHereInput, StreetReport, StreetReportInput, WeeklyMove, WeeklyMoveInput, type ApiError, type StreetProgress } from "@scout/contracts";
import { LinkError, ToolError, buildStreetReport, shopsHere, metresBetween, nearMe, type Near, lookupStreetShop, buildWeeklyMove, withOwnerAnswer, todayInIndia, type OnboardingTools, type ReviewSorter } from "@scout/onboarding";

type Code = ApiError["error"]["code"];
interface Opts {
  tools?: OnboardingTools;
  /** Per-visitor limit: a report makes paid calls, and the route is open to signed-out visitors. */
  enterRun: (req: FastifyRequest) => Promise<void>;
  fail: (status: number, code: Code, message: string, details?: unknown) => never;
  fetchImpl?: typeof fetch;
  /** How long a shop's report is reused for the same words (default 30 minutes): a judge asking twice does not pay twice. */
  cacheMs?: number;
  now?: () => number;
  lookupTimeoutMs?: number;
  /** CORS headers for a hijacked (streamed) reply, which skips the app's CORS hook. */
  corsHeader?: (origin: string | undefined) => Record<string, string>;
  firecrawlKey?: string;
  tavilyKey?: string;
  /** A small model that sorts the reviews into love and complaints. */
  sortReviews?: ReviewSorter;
}

/**
 * The Gali Report, open without signing in: the landing page's free tool and the finale's live moment. It holds no personal
 * data (see the contract), so nothing is stored beyond a short in-process cache.
 */
export async function registerStreetRoutes(app: FastifyInstance, o: Opts) {
  const cacheMs = o.cacheMs ?? 24 * 60 * 60_000; // a day: the street changes with festivals and rivals, not by the minute
  const now = o.now ?? Date.now;
  const cache = new Map<string, { at: number; report: StreetReport }>();
  /** One build per set of words at a time: two tabs (or a phone and a laptop) asking the same thing pay once. */
  const reportPending = new Map<string, Promise<StreetReport>>();
  const lookupCache = new Map<string, { at: number; value: Awaited<ReturnType<typeof lookupStreetShop>> }>();
  const lookupPending = new Map<string, Promise<Awaited<ReturnType<typeof lookupStreetShop>>>>();
  const keyOf = (q: string) => q.toLowerCase().replace(/\s+/g, " ").trim();

  /** One failure path for a report, whether this request built it or joined someone else's. */
  const reportFailure = (e: unknown): never => {
    if (e instanceof LinkError) return o.fail(400, "validation_failed", e.message);
    if (e instanceof ToolError && e.status === 429) return o.fail(429, "budget_exceeded", e.message);
    app.log.error(e);
    return o.fail(502, "provider_unavailable", "Could not read that street right now. Try again in a moment.");
  };

  /** The report for these words: from the cache when fresh (no spend, no rate-limit slot), otherwise built and cached. */
  const getReport = async (req: FastifyRequest, query: string, onProgress?: (e: Extract<StreetProgress, { type: "step" }>) => void): Promise<{ report: StreetReport; cached: boolean }> => {
    if (!o.tools) return o.fail(503, "provider_unavailable", "The street report needs live research (TREG_TOKEN) or the replay sample.");
    const tools = o.tools;
    const key = `${tools.mode}:${keyOf(query)}`;
    const hit = cache.get(key);
    if (hit && now() - hit.at < cacheMs) return { report: hit.report, cached: true };
    await o.enterRun(req);
    // Join a build already running for the same words instead of paying for a second one.
    const running = reportPending.get(key);
    if (running) {
      try {
        return { report: await running, cached: false };
      } catch (e) {
        return reportFailure(e);
      }
    }
    const build = (async () => {
      const report = StreetReport.parse(await buildStreetReport({ query, tools, fetchImpl: o.fetchImpl, onProgress, sortReviews: tools.mode === "live" ? o.sortReviews : undefined, firecrawlKey: tools.mode === "live" ? o.firecrawlKey : undefined, tavilyKey: tools.mode === "live" ? o.tavilyKey : undefined, osm: tools.mode === "live" }));
      if (cache.size > 500) cache.clear(); // a bounded cache: a visitor cannot grow memory without limit
      cache.set(key, { at: now(), report });
      return report;
    })();
    reportPending.set(key, build);
    try {
      return { report: await build, cached: false };
    } catch (e) {
      return reportFailure(e);
    } finally {
      if (reportPending.get(key) === build) reportPending.delete(key);
    }
  };

  // Only public listing identity is cached. No owner/session information is shared.
  app.post("/v1/shop-lookup", async (req, reply) => {
    const { query } = StreetReportInput.parse(req.body);
    const tools = o.tools;
    if (!tools) return o.fail(503, "provider_unavailable", "Shop lookup needs live research or the replay sample.");
    const key = `${tools.mode}:${keyOf(query)}`;
    const started = now();
    const hit = lookupCache.get(key);
    if (hit && started - hit.at < cacheMs) return reply.header("x-scout-cache", "hit").send(hit.value);
    let pending = lookupPending.get(key);
    const joined = !!pending;
    if (!pending) {
      if (lookupPending.size >= 32) return o.fail(429, "budget_exceeded", "Scout is busy. Try again in a moment.");
      pending = (async () => {
        await o.enterRun(req);
        const signal = AbortSignal.timeout(o.lookupTimeoutMs ?? 10_000);
        const value = await lookupStreetShop({ query, tools, fetchImpl: o.fetchImpl, signal });
        signal.throwIfAborted();
        if (lookupCache.size >= 500) lookupCache.delete(lookupCache.keys().next().value!);
        lookupCache.set(key, { at: now(), value });
        return value;
      })();
      lookupPending.set(key, pending);
    }
    try {
      const value = await pending;
      reply.header("server-timing", `shop_lookup;dur=${Math.max(0, now() - started)}`);
      return reply.header("x-scout-cache", joined ? "joined" : "miss").send(value);
    } catch (e) {
      if (e instanceof LinkError) return o.fail(400, "validation_failed", e.message);
      if (e instanceof ToolError && e.status === 429) return o.fail(429, "budget_exceeded", e.message);
      if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) return o.fail(504, "provider_unavailable", "Shop lookup took too long. Try again or enter a Maps link.");
      // Preserve the existing rate limiter's HTTP error rather than disguising it as a provider failure.
      if (e instanceof Error && "statusCode" in e && e.statusCode === 429) throw e;
      if (e instanceof Error && "status" in e && e.status === 429) throw e;
      app.log.error(e);
      return o.fail(502, "provider_unavailable", "Could not find that shop right now. Try again in a moment.");
    } finally {
      if (lookupPending.get(key) === pending) lookupPending.delete(key);
    }
  });

  /**
   * The street behind the page, drawn from where the visitor is: the host's IP location (city level, no prompt, nothing
   * kept) and OpenStreetMap's road and shop names around it. Cached a day per ~1 km cell; replay and tests stay offline.
   */
  const nearCache = new Map<string, { at: number; value: Near }>();
  app.get("/v1/near-me", async (req, reply) => {
    const h = req.headers;
    const lat = Number(h["x-vercel-ip-latitude"]), lng = Number(h["x-vercel-ip-longitude"]);
    const raw = String(h["x-vercel-ip-city"] ?? "");
    let city: string | null = null;
    try { city = raw ? decodeURIComponent(raw) : null; } catch { city = raw || null; }
    const empty: Near = { city, roads: [], shops: [] };
    reply.header("cache-control", "private, max-age=86400");
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0) || o.tools?.mode !== "live") return reply.send(empty);
    const key = `${lat.toFixed(2)},${lng.toFixed(2)}`;
    const hit = nearCache.get(key);
    if (hit && now() - hit.at < cacheMs) return reply.send({ ...hit.value, city });
    const value = await nearMe({ lat, lng, city, fetchImpl: o.fetchImpl });
    if (value.roads.length || value.shops.length) {
      if (nearCache.size >= 500) nearCache.delete(nearCache.keys().next().value!);
      nearCache.set(key, { at: now(), value });
    }
    return reply.send(value);
  });

  /** "Use my location": the shops at the phone's GPS point, nearest first, from Google Maps and OpenStreetMap. One tap finds the shop. */
  const hereCache = new Map<string, { at: number; value: ShopsHere }>();
  app.post("/v1/shops-here", async (req, reply) => {
    const { lat, lng, accuracyM } = ShopsHereInput.parse(req.body);
    reply.header("Cache-Control", "private, no-store");
    const radius = 500;
    if (accuracyM !== undefined && accuracyM > radius) {
      return o.fail(400, "validation_failed", "Location is too broad. Type your shop name and area.");
    }
    // A shared result must never return another phone's precise origin or distances.
    const cell = { lat: Number(lat.toFixed(4)), lng: Number(lng.toFixed(4)) };
    const forCaller = (value: ShopsHere): ShopsHere => ({
      ...value, lat, lng,
      shops: value.shops
        .map(shop => ({ ...shop, distanceM: Math.round(metresBetween({ lat, lng }, shop)) }))
        .filter(shop => shop.distanceM <= radius)
        .sort((a, b) => a.distanceM - b.distanceM),
    });
    const tools = o.tools;
    if (!tools) return o.fail(503, "provider_unavailable", "Finding shops by location needs live research or the replay sample.");
    // about 11 m cells: two taps from the same counter share one answer and one paid call
    const key = `${tools.mode}:${cell.lat},${cell.lng}`;
    const hit = hereCache.get(key);
    if (hit && now() - hit.at < cacheMs) return reply.header("x-scout-cache", "hit").send(forCaller(hit.value));
    await o.enterRun(req);
    try {
      // At four decimal places the farthest cell corner is under 8 m from its center.
      const value = ShopsHere.parse(await shopsHere({ ...cell, maxM: radius + 8, tools, open: tools.mode === "live", fetchImpl: o.fetchImpl }));
      if (hereCache.size >= 500) hereCache.delete(hereCache.keys().next().value!);
      hereCache.set(key, { at: now(), value });
      return reply.send(forCaller(value));
    } catch (e) {
      if (e instanceof ToolError && e.status === 429) return o.fail(429, "budget_exceeded", e.message);
      app.log.error(e);
      return o.fail(502, "provider_unavailable", "Could not read the shops here right now. Type the shop's name instead.");
    }
  });

  app.post("/v1/street-report", async (req, reply) => {
    const { query } = StreetReportInput.parse(req.body);
    const { report, cached } = await getReport(req, query);
    return cached ? reply.header("x-scout-cache", "hit").send(report) : reply.status(201).send(report);
  });

  /** The rules' move for this report, or the owner's own pick when they answered Scout's question. */
  const moveFor = (report: Parameters<typeof buildWeeklyMove>[0]["report"], today?: string, ownerSays?: string) => {
    const move = buildWeeklyMove({ report, today: today ?? todayInIndia() });
    return ownerSays ? withOwnerAnswer(move, ownerSays) : move;
  };

  /** "Iss hafte kya promote karu?": the street report plus the decision drawn from it. No extra provider calls. */
  app.post("/v1/weekly-move", async (req, reply) => {
    const { query, today, ownerSays } = WeeklyMoveInput.parse(req.body);
    const { report, cached } = await getReport(req, query);
    const move = WeeklyMove.parse(moveFor(report, today, ownerSays));
    return reply.status(cached ? 200 : 201).send({ report, move });
  });

  /**
   * The same answer, with live progress: one JSON object per line (NDJSON) as each step starts and ends, then the result.
   * A report takes 20 to 40 seconds of real calls; the owner sees the shop, the street and the reviews arrive as they do.
   */
  app.post("/v1/weekly-move/stream", async (req, reply) => {
    const { query, today, ownerSays } = WeeklyMoveInput.parse(req.body);
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, {
      // Server-sent events, not NDJSON: Vercel's edge Brotli-compresses other types, which holds every line until the end
      // (prod 11 Dec: content-encoding br, no steps). Event streams pass through uncompressed and unbuffered.
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "private, no-store, no-transform",
      "x-accel-buffering": "no",
      ...(o.corsHeader?.(req.headers.origin) ?? {}),
    });
    // The screen closing is the *response* closing before it ended. The request's own "close" fires as soon as its body
    // has been read, which is normal for a POST and must not stop the stream (it made this route send nothing at all).
    let open = true;
    res.on("close", () => { if (!res.writableEnded) open = false; });
    const write = (e: StreetProgress) => { if (open) res.write(`data: ${JSON.stringify(e)}\n\n`); };
    write({ type: "step", step: "locate", state: "start", detail: "Finding the shop on Google Maps", at: 0 });
    try {
      const { report } = await getReport(req, query, write);
      const move = WeeklyMove.parse(moveFor(report, today, ownerSays));
      write({ type: "result", report, move });
    } catch (e) {
      const err = e as { statusCode?: number; code?: string; message?: string; error?: { code?: string; message?: string } };
      write({ type: "error", code: err.error?.code ?? err.code ?? "provider_unavailable", message: err.error?.message ?? err.message ?? "Could not read that street right now." });
    } finally {
      if (!res.writableEnded) res.end();
    }
  });
}
