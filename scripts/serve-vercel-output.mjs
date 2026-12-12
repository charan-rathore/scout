import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";

const output = new URL("../.vercel/output/", import.meta.url);
const { default: handler } = await import(new URL("functions/v1.func/index.mjs", output));
const manifest = JSON.parse(await readFile(new URL("config.json", output), "utf8"));
const apiRoute = manifest.routes.find((route) => route.dest?.startsWith("/v1?"));
const apiPattern = new RegExp(apiRoute.src);
const appPatterns = manifest.routes.filter((route) => route.dest === "/index.html").map((route) => new RegExp(route.src));
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
};

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    if (apiPattern.test(url.pathname)) {
      const rewritten = new URL(url.pathname.replace(apiPattern, apiRoute.dest), url);
      for (const [key, value] of url.searchParams) rewritten.searchParams.append(key, value);
      req.url = rewritten.pathname + rewritten.search;
      await handler(req, res);
      return;
    }
    const path = url.pathname === "/" || appPatterns.some((pattern) => pattern.test(url.pathname)) ? "/index.html" : url.pathname;
    if (!/^\/[\w./-]+$/.test(path) || path.includes("..")) {
      res.writeHead(404).end();
      return;
    }
    const body = await readFile(new URL(`static${path}`, output));
    res.writeHead(200, { "Content-Type": types[extname(path)] ?? "application/octet-stream" }).end(body);
  } catch (error) {
    if (error.code !== "ENOENT") console.error(error);
    if (!res.headersSent) res.writeHead(error.code === "ENOENT" ? 404 : 500);
    res.end();
  }
}).listen(Number(process.env.SCOUT_SMOKE_PORT ?? 8080), "127.0.0.1");
