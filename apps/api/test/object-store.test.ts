import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { MemoryObjectStore, r2ObjectStore } from "../src/object-store.js";

describe("object stores", () => {
  it("keeps copies in memory and reports a missing key as null", async () => {
    const store = new MemoryObjectStore();
    const bytes = Buffer.from([1, 2, 3]);
    await store.put("a/b.png", bytes, "image/png");
    bytes[0] = 9;
    expect(await store.get("a/b.png")).toEqual(Buffer.from([1, 2, 3]));
    await store.delete("a/b.png");
    expect(await store.get("a/b.png")).toBeNull();
  });

  it("sends signed path-style requests to an S3-compatible endpoint, with 404 as null", async () => {
    const stored = new Map<string, { body: Buffer; type?: string }>();
    const seen: string[] = [];
    const server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => {
        const signed = String(req.headers.authorization).includes("Credential=test-key/");
        seen.push(`${req.method} ${req.url} ${signed ? "signed" : "unsigned"}`);
        const key = req.url!.split("?")[0]!;
        if (req.method === "PUT") {
          stored.set(key, { body: Buffer.concat(chunks), type: req.headers["content-type"] });
          res.end();
        } else if (req.method === "GET" && stored.has(key)) {
          res.setHeader("content-type", stored.get(key)!.type ?? "application/octet-stream");
          res.end(stored.get(key)!.body);
        } else if (req.method === "GET") {
          res.statusCode = 404;
          res.setHeader("content-type", "application/xml");
          res.end("<?xml version=\"1.0\"?><Error><Code>NoSuchKey</Code><Message>The specified key does not exist.</Message></Error>");
        } else {
          stored.delete(key);
          res.statusCode = 204;
          res.end();
        }
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const store = await r2ObjectStore({
        endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
        accessKeyId: "test-key", secretAccessKey: "test-secret", bucket: "scout-media",
      });
      const bytes = Buffer.from(Array.from({ length: 300 }, (_, i) => i % 256));
      await store.put("stills/p/s/1-x.png", bytes, "image/png");
      expect(stored.get("/scout-media/stills/p/s/1-x.png")?.type).toBe("image/png");
      expect(await store.get("stills/p/s/1-x.png")).toEqual(bytes);
      await store.delete("stills/p/s/1-x.png");
      expect(await store.get("stills/p/s/1-x.png")).toBeNull();
      expect(seen.every((line) => line.endsWith(" signed"))).toBe(true);
      const link = new URL(await store.signedUrl!("reels/p/s/reel.mp4", 600, { contentType: "video/mp4", downloadAs: "reel.mp4" }));
      expect(link.pathname).toBe("/scout-media/reels/p/s/reel.mp4");
      expect(link.searchParams.get("X-Amz-Expires")).toBe("600");
      expect(link.searchParams.get("X-Amz-Signature")).toMatch(/^[a-f0-9]{64}$/);
      expect(link.searchParams.get("response-content-type")).toBe("video/mp4");
      expect(link.searchParams.get("response-content-disposition")).toBe('attachment; filename="reel.mp4"');
      expect(seen).toHaveLength(4);
      expect(seen.map((line) => line.split(" ")[0])).toEqual(["PUT", "GET", "DELETE", "GET"]);
    } finally {
      server.close();
    }
  });
});
