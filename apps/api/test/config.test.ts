import { describe, expect, it } from "vitest";
import { loadConfig, r2Config } from "../src/config.js";

describe("loadConfig", () => {
  it("starts with an empty environment (replay, local database, no keys)", () => {
    const c = loadConfig({});
    expect(c.SCOUT_MODE).toBe("replay");
    expect(c.DATABASE_URL).toBeUndefined();
    expect(c.TREG_TOKEN).toBeUndefined();
  });

  it("treats the blank placeholders from .env.example as unset", () => {
    const c = loadConfig({ SCOUT_MODE: "replay", TREG_TOKEN: "", DATABASE_URL: "", SCOUT_API_KEY: "  ", SCOUT_REPLAY_FIXTURE: "", TREG_BASE_URL: "", COMPOSIO_API_KEY: "" });
    expect(c.DATABASE_URL).toBeUndefined();
    expect(c.SCOUT_REPLAY_FIXTURE).toBeUndefined();
    expect(c.SCOUT_API_KEY).toBeUndefined();
    expect(c.TREG_BASE_URL).toBe("https://treg.to");
  });

  it("live mode without a token fails loudly instead of silently falling back to replay", () => {
    expect(() => loadConfig({ SCOUT_MODE: "live", TREG_TOKEN: "" })).toThrow(/TREG_TOKEN/);
    expect(loadConfig({ SCOUT_MODE: "live", TREG_TOKEN: "t" }).SCOUT_MODE).toBe("live");
  });

  it("needs the Bolna key whenever the onboarding agent is set, and defaults to a site-wide call cap", () => {
    expect(() => loadConfig({ BOLNA_ONBOARDING_AGENT_ID: "agent" })).toThrow(/BOLNA_API_KEY/);
    expect(loadConfig({ BOLNA_API_KEY: "bn-x", BOLNA_ONBOARDING_AGENT_ID: "agent" })).toMatchObject({ ONBOARDING_CALLS_PER_PROJECT_PER_DAY: 0, ONBOARDING_CALLS_PER_DAY: 20 });
    expect(loadConfig({ ONBOARDING_CALLS_PER_PROJECT_PER_DAY: "0" }).ONBOARDING_CALLS_PER_PROJECT_PER_DAY).toBe(0);
    expect(() => loadConfig({ BOLNA_WEBHOOK_SECRET: "short" })).toThrow();
  });

  it("turns R2 media storage on with the endpoint and both keys, defaulting the bucket to scout-media", () => {
    const r2 = { CLOUDFLARE_S3_ENDPOINT: "https://abc123.r2.cloudflarestorage.com", CLOUDFLARE_ACCESS_KEY: "k", CLOUDFLARE_SECRET_ACCESS_KEY: "s" };
    expect(r2Config(loadConfig({}))).toBeUndefined();
    expect(r2Config(loadConfig({ ...r2, CLOUDFLARE_TOKEN: "unused", CLOUDFLARE_ACCOUNT_ID: "unused" }))).toEqual({
      endpoint: r2.CLOUDFLARE_S3_ENDPOINT, accessKeyId: "k", secretAccessKey: "s", bucket: "scout-media",
    });
    expect(r2Config(loadConfig({ ...r2, CLOUDFLARE_R2_BUCKET: "other-bucket" }))?.bucket).toBe("other-bucket");
    expect(() => loadConfig({ ...r2, CLOUDFLARE_SECRET_ACCESS_KEY: "" })).toThrow(/R2 media storage needs/);
    expect(r2Config(loadConfig({ CLOUDFLARE_R2_BUCKET: "scout-media" }))).toBeUndefined();
    expect(() => loadConfig({ ...r2, CLOUDFLARE_S3_ENDPOINT: "https://abc123.r2.cloudflarestorage.com/scout-media" })).toThrow(/bare https/);
    expect(() => loadConfig({ ...r2, CLOUDFLARE_S3_ENDPOINT: "http://abc123.r2.cloudflarestorage.com" })).toThrow(/bare https/);
    expect(() => loadConfig({ ...r2, CLOUDFLARE_R2_BUCKET: "Scout Media" })).toThrow(/valid bucket name/);
  });
});
