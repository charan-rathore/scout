import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(join(root, "index.html"), "utf8");
const png = readFileSync(join(root, "public/og.png"));

describe("Open Graph", () => {
  it("points a shared link at the public site and its card", () => {
    expect(html).toContain('rel="canonical" href="https://scout-cloud.vercel.app/"');
    expect(html).toContain('property="og:title" content="Scout · Turn what you notice into what you know"');
    expect(html).toContain('property="og:url" content="https://scout-cloud.vercel.app/"');
    expect(html).toContain('property="og:image" content="https://scout-cloud.vercel.app/og.png"');
    expect(html).toContain('property="og:image:width" content="1200"');
    expect(html).toContain('property="og:image:height" content="630"');
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
    expect(html).toContain('name="twitter:image" content="https://scout-cloud.vercel.app/og.png"');
  });

  it("ships a 1200 by 630 PNG", () => {
    expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
  });
});
