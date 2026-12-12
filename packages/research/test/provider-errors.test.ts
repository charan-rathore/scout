import { describe, expect, it } from "vitest";
import { MemoryStore, Rewind } from "@scout/rewind";
import { TregProvider, executePlan } from "@scout/research";
import { compileRules } from "@scout/compiler";
import type { CreateInvestigationOp } from "@scout/contracts";

const DEMO = "Find similar Indian sunscreen ads and check whether customers actually complain about white cast.";
const P = "proj_errors";

/** A Treg that answers 200 with a body that is not JSON (a CDN interstitial, an HTML error page, a truncated body). */
const junk = (contentType: string, body: string) =>
  (async () => new Response(body, { status: 200, headers: { "content-type": contentType } })) as unknown as typeof fetch;

async function fail(fetchImpl: typeof fetch) {
  const provider = new TregProvider({ token: "t", fetchImpl });
  const rw = new Rewind(new MemoryStore());
  const c = await rw.create(P, compileRules(DEMO) as CreateInvestigationOp);
  const run = await rw.startRun(c.investigation.id, 1, "live");
  return executePlan({ rewind: rw, provider, projectId: P, run, scope: c.revision.scope, plan: c.revision.plan });
}

describe("a provider answer Scout cannot read is explained in words the owner can act on", () => {
  it("does not show a JavaScript parse error when Treg returns an HTML page with status 200", async () => {
    const done = await fail(junk("text/html", "<!DOCTYPE html><html><body>Bad gateway</body></html>"));
    expect(done.status).toBe("failed");
    for (const e of done.errors) {
      expect(e.message).toBe("Treg sent a response Scout could not read. Try again in a moment.");
      expect(e.message).not.toMatch(/Unexpected token|JSON/);
    }
  });

  it("says the same for a 200 with an empty body", async () => {
    const done = await fail(junk("application/json", ""));
    expect(done.status).toBe("failed");
    for (const e of done.errors) expect(e.message).toBe("Treg sent a response Scout could not read. Try again in a moment.");
  });

  it("still reports a real HTTP failure as the HTTP failure", async () => {
    const provider = new TregProvider({ token: "t", fetchImpl: (async () => new Response("nope", { status: 503 })) as unknown as typeof fetch });
    const rw = new Rewind(new MemoryStore());
    const c = await rw.create(P, compileRules(DEMO) as CreateInvestigationOp);
    const run = await rw.startRun(c.investigation.id, 1, "live");
    const done = await executePlan({ rewind: rw, provider, projectId: P, run, scope: c.revision.scope, plan: c.revision.plan });
    for (const e of done.errors) expect(e.message).toMatch(/Treg .* → 503/);
  });
});
