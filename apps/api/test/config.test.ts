import { describe, expect, it } from "vitest";
import { integrationsFrom, loadConfig } from "../src/config.js";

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
});

describe("integrationsFrom", () => {
  it("reports booleans only and never leaks a key value", () => {
    const secret = "sk-test-DO-NOT-LEAK-123";
    const i = integrationsFrom(loadConfig({ OPENAI_API_KEY: secret, SARVAM_API_KEY: "  ", COMPOSIO_API_KEY: "x" }));
    expect(i).toEqual({ database: false, treg: false, composio: false, sarvam: false, openai: true, bolna: false });
    expect(JSON.stringify(i)).not.toContain(secret);
    expect(Object.values(i).every((v) => typeof v === "boolean")).toBe(true);
  });
});
