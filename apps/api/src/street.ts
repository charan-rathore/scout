import type { FastifyInstance, FastifyRequest } from "fastify";
import { StreetReport, StreetReportInput, WeeklyMove, WeeklyMoveInput, type ApiError } from "@scout/contracts";
import { LinkError, ToolError, buildStreetReport, buildWeeklyMove, todayInIndia, type OnboardingTools } from "@scout/onboarding";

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
}

/**
 * The Gali Report, open without signing in: the landing page's free tool and the finale's live moment. It holds no personal
 * data (see the contract), so nothing is stored beyond a short in-process cache.
 */
export async function registerStreetRoutes(app: FastifyInstance, o: Opts) {
  const cacheMs = o.cacheMs ?? 30 * 60_000;
  const now = o.now ?? Date.now;
  const cache = new Map<string, { at: number; report: StreetReport }>();
  const keyOf = (q: string) => q.toLowerCase().replace(/\s+/g, " ").trim();

  /** The report for these words: from the cache when fresh (no spend, no rate-limit slot), otherwise built and cached. */
  const getReport = async (req: FastifyRequest, query: string): Promise<{ report: StreetReport; cached: boolean }> => {
    if (!o.tools) return o.fail(503, "provider_unavailable", "The street report needs live research (TREG_TOKEN) or the replay sample.");
    const key = `${o.tools.mode}:${keyOf(query)}`;
    const hit = cache.get(key);
    if (hit && now() - hit.at < cacheMs) return { report: hit.report, cached: true };
    await o.enterRun(req);
    try {
      const report = StreetReport.parse(await buildStreetReport({ query, tools: o.tools, fetchImpl: o.fetchImpl }));
      if (cache.size > 500) cache.clear(); // a bounded cache: a visitor cannot grow memory without limit
      cache.set(key, { at: now(), report });
      return { report, cached: false };
    } catch (e) {
      if (e instanceof LinkError) return o.fail(400, "validation_failed", e.message);
      if (e instanceof ToolError && e.status === 429) return o.fail(429, "budget_exceeded", e.message);
      app.log.error(e);
      return o.fail(502, "provider_unavailable", "Could not read that street right now. Try again in a moment.");
    }
  };

  app.post("/v1/street-report", async (req, reply) => {
    const { query } = StreetReportInput.parse(req.body);
    const { report, cached } = await getReport(req, query);
    return cached ? reply.header("x-scout-cache", "hit").send(report) : reply.status(201).send(report);
  });

  /** "Iss hafte kya promote karu?": the street report plus the decision drawn from it. No extra provider calls. */
  app.post("/v1/weekly-move", async (req, reply) => {
    const { query, today } = WeeklyMoveInput.parse(req.body);
    const { report, cached } = await getReport(req, query);
    const move = WeeklyMove.parse(buildWeeklyMove({ report, today: today ?? todayInIndia() }));
    return reply.status(cached ? 200 : 201).send({ report, move });
  });
}
