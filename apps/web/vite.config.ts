import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

const p = (rel: string) => fileURLToPath(new URL(rel, import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@scout/contracts": p("../../packages/contracts/src/index.ts"),
      "@scout/compiler": p("../../packages/compiler/src/index.ts"),
      "@scout/creative/checks": p("../../packages/creative/src/checks.ts"),
      "@scout/creative/language": p("../../packages/creative/src/language.ts"),
      "@scout/exports": p("../../packages/exports/src/index.ts"),
    },
  },
  server: {
    port: 5173,
    proxy: { "/v1": { target: process.env.SCOUT_API_URL ?? "http://localhost:8787", changeOrigin: true } },
  },
  build: { target: "es2022", sourcemap: true },
});
