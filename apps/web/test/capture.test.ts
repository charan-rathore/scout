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
