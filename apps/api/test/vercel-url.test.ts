import { describe, expect, it } from "vitest";
import { originalUrl } from "../src/vercel-url.js";

describe("originalUrl", () => {
  it("restores the path carried in __p and keeps other params", () => {
    expect(originalUrl("/v1?__p=investigations/abc&revision=2")).toBe("/v1/investigations/abc?revision=2");
  });
  it("leaves an original URL untouched", () => {
    expect(originalUrl("/v1/health")).toBe("/v1/health");
  });
  it("handles a bare path with no extra params", () => {
    expect(originalUrl("/v1?__p=stats")).toBe("/v1/stats");
  });
});
