// Builds Scout for Vercel with the Build Output API (v3): the web app as static files and the
// Fastify API as one Node function at /v1/*. Run by Vercel (vercel.json buildCommand); runs locally too.
// Docs: https://vercel.com/docs/build-output-api/v3
import { execSync } from "node:child_process";
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { build } from "esbuild";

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
writeFileSync(
  `${fn}/.vc-config.json`,
  JSON.stringify({ runtime: "nodejs22.x", handler: "index.mjs", launcherType: "Nodejs", shouldAddHelpers: false, supportsResponseStreaming: true, maxDuration: 60 }, null, 2),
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
      ],
    },
    null,
    2,
  ),
);
console.log("vercel build output ready:", out);
