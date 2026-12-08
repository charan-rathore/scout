// Builds Scout for Vercel with the Build Output API (v3): the web app as static files and the
// Fastify API as one Node function at /v1/*. Run by Vercel (vercel.json buildCommand); runs locally too.
// Docs: https://vercel.com/docs/build-output-api/v3
import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { build } from "esbuild";

// ffmpeg for rendering reels: a pinned static Linux x64 build (ffmpeg 6.1.1, GPL, with libass, fontconfig and x264), fetched only when
// SCOUT_BUNDLE_FFMPEG=1 so ordinary builds and CI stay fast. The download is checked against this hash before it is used.
const FFMPEG = {
  url: "https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/ffmpeg-linux-x64.gz",
  sha256: "bfe8a8fc511530457b528c48d77b5737527b504a3797a9bc4866aeca69c2dffa",
};

const out = ".vercel/output";
rmSync(out, { recursive: true, force: true });

execSync("pnpm --filter @scout/web build", { stdio: "inherit" });
cpSync("apps/web/dist", `${out}/static`, { recursive: true });

const fn = `${out}/functions/v1.func`;
mkdirSync(fn, { recursive: true });
await build({
  entryPoints: ["apps/api/src/vercel.ts"],
  outfile: `${fn}/index.mjs`,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  // pg and friends are CommonJS and call require(); give the ESM bundle one.
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  external: ["pg-native", "@electric-sql/pglite"],
  logLevel: "info",
});
// The caption font (OFL) is small and always shipped. The renderer reads it from `fonts/` next to the function.
cpSync("apps/api/assets/fonts", `${fn}/fonts`, { recursive: true });
if (process.env.SCOUT_BUNDLE_FFMPEG === "1") {
  const response = await fetch(FFMPEG.url, { redirect: "follow", signal: AbortSignal.timeout(120_000) });
  if (!response.ok) throw new Error(`Could not download ffmpeg (HTTP ${response.status}).`);
  const archive = Buffer.from(await response.arrayBuffer());
  const actual = createHash("sha256").update(archive).digest("hex");
  if (actual !== FFMPEG.sha256) throw new Error(`The ffmpeg download does not match the pinned hash (got ${actual}). Refusing to bundle it.`);
  writeFileSync(`${fn}/ffmpeg`, gunzipSync(archive));
  chmodSync(`${fn}/ffmpeg`, 0o755);
  console.log("bundled ffmpeg 6.1.1 (linux x64) into the function");
} else {
  console.log("ffmpeg not bundled (set SCOUT_BUNDLE_FFMPEG=1 on Vercel to enable video rendering)");
}
writeFileSync(
  `${fn}/.vc-config.json`,
  JSON.stringify({ runtime: "nodejs22.x", handler: "index.mjs", launcherType: "Nodejs", shouldAddHelpers: false, supportsResponseStreaming: true, maxDuration: 300 }, null, 2),
);

writeFileSync(
  `${out}/config.json`,
  JSON.stringify(
    {
      version: 3,
      routes: [
        // Every /v1/* request goes to the one function; the path rides along as __p in case the
        // platform hands the function the rewritten URL instead of the original (vercel.ts restores it).
        { src: "^/v1/(.*)$", dest: "/v1?__p=$1" },
        { handle: "filesystem" },
        { src: "^/app(/.*)?$", dest: "/index.html" },
        { src: "^/outreach/?$", dest: "/index.html" },
        { src: "^/how/?$", dest: "/index.html" },
        { src: "^/doubts/?$", dest: "/index.html" },
        { src: "^/feed/?$", dest: "/index.html" },
        { src: "^/b/[a-z0-9-]+/?$", dest: "/index.html" },
      ],
    },
    null,
    2,
  ),
);
console.log("vercel build output ready:", out);
