import { describe, expect, it } from "vitest";
import { linkSnapshot } from "../src/app/capture";

describe("linkSnapshot", () => {
  it("names the platform, the kind of page and the moment", () => {
    const s = linkSnapshot("https://www.instagram.com/reel/DAbc123/?t=3");
    expect(s?.title).toBe("Instagram reel");
    expect(s?.playbackSeconds).toBe(3);
    expect(s?.interval).toEqual([1, 4]);
  });
  it("reads a product slug from an Amazon link without fetching it", () => {
    const s = linkSnapshot("amazon.in/Haldirams-Kaju-Katli-400g/dp/B07XYZ1234");
    expect(s?.title).toBe("Amazon product page: Haldirams Kaju Katli 400g");
    expect(s?.url).toMatch(/^https:\/\/amazon\.in\//);
  });
  it("rejects text that is not a link", () => {
    expect(linkSnapshot("kaju katli")).toBeNull();
  });
});

describe("capture URL robustness", () => {
  it.each(["?t=3", "#details"])("accepts a bare host and port before %s", (suffix) => {
    expect(linkSnapshot(`example.com:8443${suffix}`)?.url).toBe(`https://example.com:8443/${suffix}`);
  });

  it("does not throw on malformed percent-encoded slugs", () => {
    const capture = linkSnapshot("https://example.com/summer-sale%ZZ");
    expect(capture?.url).toBe("https://example.com/summer-sale%ZZ");
  });
  it.each(["https://alice:secret@example.com/ad", "ftp://example.com/ad", "javascript:alert(1)", "https://example.com:443@other.example/ad"])("rejects unsafe or ambiguous URL %s", (raw) => {
    expect(linkSnapshot(raw)).toBeNull();
  });
  it.each([
    ["https://youtu.be/abc?t=1m30s", 90],
    ["https://www.youtube.com/watch?v=abc&t=1h2m3s", 3723],
    ["https://www.youtube.com/watch?v=abc&start=45", 45],
  ] as const)("captures the explicit playback position in %s", (raw, seconds) => {
    expect(linkSnapshot(raw)?.playbackSeconds).toBe(seconds);
    expect(linkSnapshot(raw)?.interval).toEqual([seconds - 2, seconds + 1]);
  });
});
