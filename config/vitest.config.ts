import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const p = (rel: string) => fileURLToPath(new URL(`../${rel}`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@scout/contracts": p("packages/contracts/src/index.ts"),
      "@scout/rewind": p("packages/rewind/src/index.ts"),
      "@scout/compiler": p("packages/compiler/src/index.ts"),
      "@scout/research": p("packages/research/src/index.ts"),
      "@scout/exports": p("packages/exports/src/index.ts"),
      "@scout/onboarding/owner-answer": p("packages/onboarding/src/owner-answer.ts"),
      "@scout/onboarding/setup-form": p("packages/onboarding/src/setup-form.ts"),
      "@scout/onboarding": p("packages/onboarding/src/index.ts"),
      "@scout/creative/checks": p("packages/creative/src/checks.ts"),
      "@scout/creative/language": p("packages/creative/src/language.ts"),
      "@scout/creative": p("packages/creative/src/index.ts"),
    },
  },
  root: p("."),
  test: {
    include: ["packages/*/test/**/*.test.ts", "apps/api/test/**/*.test.ts", "apps/web/test/**/*.test.ts", "apps/web/src/**/*.test.ts", "evals/**/*.test.{ts,mjs}"],
    environment: "node",
    testTimeout: 20000,
  },
});
