// Build a Vercel Build Output (v3) containing only the probe function, in a temp project dir (NOT the repo's .vercel/output).
//   node scripts/render-probe/build.mjs <outDir> <path-to-linux-x64-ffmpeg> [maxDurationSeconds]
import { copyFileSync, cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
const [outDir, ffmpeg, maxDuration = "300"] = process.argv.slice(2);
if (!outDir || !ffmpeg) throw new Error("usage: build.mjs <outDir> <linux-ffmpeg> [maxDurationSeconds]");
const out = path.join(outDir, ".vercel/output");
rmSync(out, { recursive: true, force: true });
const fn = path.join(out, "functions/render.func");
mkdirSync(fn, { recursive: true });
copyFileSync(new URL("./handler.mjs", import.meta.url), path.join(fn, "index.mjs"));
copyFileSync(ffmpeg, path.join(fn, "ffmpeg"));
writeFileSync(path.join(fn, "package.json"), JSON.stringify({ type: "module" }));
writeFileSync(path.join(fn, ".vc-config.json"), JSON.stringify({ runtime: "nodejs22.x", handler: "index.mjs", launcherType: "Nodejs", shouldAddHelpers: false, maxDuration: Number(maxDuration) }, null, 2));
mkdirSync(path.join(out, "static"), { recursive: true });
writeFileSync(path.join(out, "static/index.html"), "render probe");
writeFileSync(path.join(out, "config.json"), JSON.stringify({ version: 3, routes: [{ src: "^/render$", dest: "/render" }, { handle: "filesystem" }] }, null, 2));
console.log("built", out, "maxDuration", maxDuration);
