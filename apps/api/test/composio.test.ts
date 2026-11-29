import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { MemoryStore, Rewind } from "@scout/rewind";
import { ReplayProvider, type ReplayFixture } from "@scout/research";
import { buildApp, MemoryCaptures } from "../src/app.js";
import { ComposioNotConnectedError, CREATE_DOC_TOOL, createGoogleDoc, findDocumentUrl, type ComposioConfig, type ComposioSessionLike } from "../src/composio.js";

const fixture: ReplayFixture = JSON.parse(readFileSync(new URL("../../../packages/research/fixtures/synthetic-sunscreen.json", import.meta.url), "utf8"));

function fake(result: { data?: Record<string, unknown>; error?: string | null; logId?: string }, link: string | null = "https://connect.example/link/abc") {
  const calls: Array<{ tool: string; args: Record<string, unknown> | undefined }> = [];
  const authorized: string[] = [];
  const session: ComposioSessionLike = {
    async execute(tool, args) {
      calls.push({ tool, args });
      return { data: result.data ?? {}, error: result.error ?? null, logId: result.logId ?? "log_1" };
    },
    async authorize(toolkit) {
      authorized.push(toolkit);
      return { redirectUrl: link };
    },
  };
  const cfg: ComposioConfig = { apiKey: "k", userId: "scout-demo", baseUrl: "https://backend.composio.dev", createSession: async () => session };
  return { cfg, calls, authorized };
}

describe("createGoogleDoc (Composio session)", () => {
  it("creates the document with the documented tool and arguments, and returns its URL and the Composio log id", async () => {
    const { cfg, calls } = fake({ data: { documentId: "1AbCdEfGhIjKlMnOp" }, logId: "log_42" });
    const r = await createGoogleDoc(cfg, "Scout brief: x", "# Hello");
    expect(calls).toEqual([{ tool: CREATE_DOC_TOOL, args: { title: "Scout brief: x", markdown_text: "# Hello" } }]);
    expect(r.url).toBe("https://docs.google.com/document/d/1AbCdEfGhIjKlMnOp/edit");
    expect(r.logId).toBe("log_42");
  });

  it("finds the document whichever shape the tool answers in", () => {
    expect(findDocumentUrl({ response_data: { document_id: "1AbCdEfGhIjKlMnOp" } })).toContain("/d/1AbCdEfGhIjKlMnOp/");
    expect(findDocumentUrl({ webViewLink: "https://docs.google.com/document/d/1ZzYyXxWwVvUu/edit?usp=drivesdk" })).toBe("https://docs.google.com/document/d/1ZzYyXxWwVvUu/edit");
    expect(findDocumentUrl({ nothing: "here", id: 7 })).toBeUndefined();
  });

  it("when Google isn't connected, asks Composio for a Connect Link and puts it in the error", async () => {
    const { cfg, authorized } = fake({ error: "No connected account found for user scout-demo and toolkit googledocs" });
    const err = await createGoogleDoc(cfg, "t", "m").catch((e) => e);
    expect(err).toBeInstanceOf(ComposioNotConnectedError);
    expect(err.message).toContain("https://connect.example/link/abc");
    expect(authorized).toEqual(["googledocs"]);
  });

  it("still gives a useful message when no link can be made", async () => {
    const { cfg } = fake({ error: "not authorized" }, null);
    const err = await createGoogleDoc(cfg, "t", "m").catch((e) => e);
    expect(err.message).toMatch(/isn't connected/);
  });

  it("other failures keep the Composio log id so they can be diagnosed, and do not ask for a link", async () => {
    const { cfg, authorized } = fake({ error: "Request body too large", logId: "log_99" });
    const err = await createGoogleDoc(cfg, "t", "m").catch((e) => e);
    expect(err.message).toMatch(/log_99/);
    expect(authorized).toEqual([]);
  });

  it("a throwing session is treated the same as an error result", async () => {
    const cfg: ComposioConfig = { apiKey: "k", userId: "u", baseUrl: "https://x", createSession: async () => ({ execute: async () => { throw new Error("socket hang up"); }, authorize: async () => ({ redirectUrl: null }) }) };
    await expect(createGoogleDoc(cfg, "t", "m")).rejects.toThrow(/socket hang up/);
  });
});

describe("the export route with Google Docs", () => {
  const post = async (composio?: ComposioConfig) => {
    const app = await buildApp({ rewind: new Rewind(new MemoryStore()), provider: new ReplayProvider(fixture), captures: new MemoryCaptures(), storeKind: "memory", composio });
    const H = { "x-scout-project": "demo" };
    const c = (await app.inject({ method: "POST", url: "/v1/investigations", headers: H, payload: { text: "Find sunscreen ads for white cast", idempotencyKey: "k_export_test_1" } })).json();
    await new Promise((r) => setTimeout(r, 400));
    return (await app.inject({ method: "POST", url: `/v1/investigations/${c.investigation.id}/export`, headers: H, payload: { revision: 1, format: "google_docs" } })).json();
  };

  it("returns the Docs URL on success", async () => {
    const { cfg } = fake({ data: { documentId: "1AbCdEfGhIjKlMnOp" } });
    const r = await post(cfg);
    expect(r.export.format).toBe("google_docs");
    expect(r.export.url).toContain("1AbCdEfGhIjKlMnOp");
  });

  it("falls back to a Markdown brief that explains how to connect Google Docs", async () => {
    const { cfg } = fake({ error: "No connected account" });
    const r = await post(cfg);
    expect(r.export.format).toBe("markdown");
    expect(r.export.fallbackFrom).toBe("google_docs");
    expect(r.export.reason).toContain("https://connect.example/link/abc");
    expect(r.export.files[0].content.length).toBeGreaterThan(50);
  });

  it("falls back cleanly when Composio is not configured at all", async () => {
    const r = await post(undefined);
    expect(r.export.fallbackFrom).toBe("google_docs");
    expect(r.export.reason).toMatch(/isn't connected/i);
  });
});
