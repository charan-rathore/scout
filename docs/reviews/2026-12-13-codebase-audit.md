# Codebase audit, 13 Dec 2026

A principal-engineer pass over the whole repository at `ae3cedc` (after PR #322). It asks two questions: where is the code patchy, and what should change so the codebase stays clean as it grows? Each finding has evidence you can rerun. Each fix is ranked by leverage and by how many open branches it would disturb.

**Method.** A whole-repo import graph built with the TypeScript parser (unreachable files, files reached only from tests, exports nothing imports). A selector-level scan of every stylesheet against web sources, browser checks and evals. File-size and hook counts. CI and script inventory. A reading of the composition roots (`apps/api/src/app.ts`, `apps/web/src/main.tsx`, `Workspace.tsx`). Package installs are blocked in the audit workspace, so types, tests and builds are left to CI. Each claim below says how it was checked.

**Compared against:** [bulletproof-react](https://github.com/alan2207/bulletproof-react), a feature-first React layout with a one-way import rule. [Fastify's plugin guide](https://fastify.dev/docs/latest/Guides/Plugins-Guide/), which uses encapsulated plugins per domain. [Knip](https://knip.dev), which finds unused files, exports and dependencies across a whole monorepo as a CI gate.

## Scorecard

| Area | State | Evidence |
| --- | --- | --- |
| Domain packages (`rewind`, `research`, `compiler`, `onboarding`, `creative`) | **Strong.** Keep. | Small pure modules with dependency injection for `fetch` and stores. Deterministic planners. 164 test files. No unreachable modules found. |
| Contracts | **Good idea, one file too many.** | Every boundary is Zod. But `packages/contracts/src/index.ts` is 1,037 lines and every feature edits it (0.26 and 0.27 landed on the same day). |
| API app | **Mixed.** | 45 files flat in `apps/api/src`, mixing routes, provider adapters, stores and media. `app.ts` is 938 lines: about 20 routes inline beside 15 `register*Routes` plugins. |
| Web app | **Weakest.** | `Workspace.tsx` is 1,644 lines with 56 hooks in one component. 13.4k lines of CSS across 35 files, including `landing.css` (4.4k), `landing-v4.css` and `landing-v5.css` layered on top of each other. 210+ dead selectors (removed in this PR). |
| Tooling | **Partial.** | Strict TS with `noUncheckedIndexedAccess`, a design linter and an import-boundary linter. No ESLint/Biome. Prettier is configured but not installed or enforced. `noUnusedLocals` only runs in `check:health`, which CI doesn't call. |
| Repo hygiene | **Heavy.** | `plan.md` is 480 KB. `docs/finale` holds 13 MB of before/after PNGs. `docs/deck` is 19 MB. The root `Scout-Pitch-Deck.pdf` is byte-identical to `docs/deck/Scout-Round2-Deck.pdf`. There are 302 remote branches. |

## What to preserve

These are the parts a rewrite would lose. They are why Scout is more than a set of API calls.

1. **Rewind's derived applicability.** Revisions are immutable. Task cache keys hash only the scope fields a task reads (`TASK_DEPENDENCIES`), and evidence status is computed, not stored. This is the product's core engineering idea.
2. **"Models propose, rules decide."** The compiler, the Gali Report, the weekly move and outreach all keep model output behind typed validation.
3. **Fail-closed spend guards** (`live-guard.ts`, call admission) and per-workspace isolation (Composio user per workspace, RLS).
4. **Injected dependencies everywhere** (`AppDeps`, `fetchImpl`, stores). This is what makes 164 test files possible without live providers.

## Findings, ranked

### F1. Dead UI code had no gate (fixed in this PR)

- **Evidence.** `scripts/check-unused-css.mjs` fails on `ae3cedc`, listing 82 dead classes across `app.css`, `hero-ask.css`, `feel.css` and others. A full selector pass found 210+ selectors and 8 keyframes for screens that were rewritten (the old ask box, the old storyboard columns, the voice "ways" picker, the old orb).
- **Fix.** Deleted them: −608 lines of CSS. esbuild parses every stylesheet, and the taste-lint ratchet reports 0 new findings. `pnpm lint` now runs the unused-CSS check and the existing unused-web-export check, so CI blocks regrowth.
- **Also removed.** `apps/web/vercel.json` (no Vercel project builds from `apps/web`, and its route list had already drifted: `/outreach` was missing). `landing/reuse-trend.ts` and its test (imported by nothing else). `scripts/render-probe` (a one-off timing harness whose numbers are in the run log).

### F2. `Workspace.tsx` is a god component

- **Evidence.** One function body runs about 1,500 lines, with 56 `useState`/`useEffect`/`useRef` calls. It covers health, investigations, revisions, capture, export, voice language, auto-send, read-aloud, the move card, notices and drag-and-drop. Every workspace bug fix touches it, which is why owner-correction and handoff regressions keep coming back (see [the 10 Dec review](2026-12-10-adversarial-review.md)).
- **Fix.** Extract hooks by concern, with no behaviour change: `useInvestigation(id)` (view, revisions, restore, SSE events), `useVoiceTurn()` (language, auto-send, read-aloud, heard), `useCapture()`, `useExport()`. Then split the JSX into `ResearchPanel`, `RevisionRail` and `Composer`. This follows bulletproof-react's feature folders: `src/features/research/{hooks,components}`.
- **Check.** The existing replay e2e (`e2e-vercel.py`, `e2e-voice.py`) and screenshots at 1440/390 px before and after.

### F3. Layered landing stylesheets

- **Evidence.** `main.tsx` loads `landing.css` globally. `Landing.tsx` and `How.tsx` then load `landing-hero.css`, `landing-v4.css`, `landing-v5.css` and `voice-first.css`, which override it in that order. The file names record history, not purpose. Five unused `hero-secondary` and `move-entry` rules lived across three of those files.
- **Fix.** Fold each `-vN` file into the component stylesheet it styles (`HeroAsk`, `Sections`, `Faq`). Load `landing.css` from `Landing.tsx` instead of `main.tsx`, so the workspace bundle stops shipping 4.4k lines of landing CSS. Verify with the screenshot pass, since cascade order changes are visual.

### F4. The API's flat `src` and inline routes in `app.ts`

- **Evidence.** 45 top-level files. Provider adapters (`omni.ts`, `voyager.ts`, `bolna.ts`, `composio.ts`, `instagram.ts`) sit beside route plugins (`feed.ts`, `photo-routes.ts`) and stores (`renders.ts`, `memory-log.ts`). The investigation routes, Instagram routes and account guide are written inline in `buildApp`.
- **Fix.** Fastify's plugin model already fits: one folder per domain, each exporting a plugin. For example `src/investigations/routes.ts`, `src/creative/{routes,images,render}.ts`, `src/memory/`, `src/providers/{sarvam,openai,gemini,voyager,bolna,composio}.ts`. `app.ts` then shrinks to dependency wiring plus `register` calls. Moving the inline investigation routes into `investigations/routes.ts` is the first, smallest step.

### F5. One 1,037-line contracts file

- **Evidence.** Every feature PR edits `packages/contracts/src/index.ts`, and the PR policy forces a version bump each time. The file is a merge-conflict hotspot.
- **Fix.** Split by domain (`research.ts`, `onboarding.ts`, `creative.ts`, `memory.ts`, `events.ts`) and keep `index.ts` as `export *` plus `CONTRACTS_VERSION`. The public API doesn't change, so it's a patch-level bump. Land it alone, as `AGENTS.md` requires.

### F6. No general-purpose linter or formatter in CI

- **Evidence.** `pnpm lint` checked workspace imports only (until this PR). Prettier is configured but not a dependency (`.prettierignore` says "no repo-wide reformat until after the finale"). `noUnusedLocals` and `noUnusedParameters` run only in `check:health`. 41 `catch {}` blocks (some holding only a comment) and 51 `.catch(() => {}/undefined/null)` calls swallow errors. Some are deliberate (storage that can throw), but no rule makes the intent explicit.
- **Fix.** Add Biome (one fast dependency for lint and format), or ESLint with `typescript-eslint` and `react-hooks`. Start in `--changed` mode so existing code isn't reformatted in one go. Turn on `react-hooks/exhaustive-deps` first, since stale closures are the likeliest cause of the voice and handoff bugs. Move `noUnusedLocals` into `config/tsconfig.base.json` once it passes. Replace the custom unused-export scripts with Knip when convenient: it covers files, exports and dependencies across the workspace in one config.

### F7. Route lists duplicated between client and deploy

- **Evidence.** SPA paths are listed in `apps/web/src/main.tsx` (page selection) and `scripts/vercel-build.mjs` (rewrites). A third copy, `apps/web/vercel.json`, had already drifted and is removed here.
- **Fix.** Add a `apps/web/routes.json` that both read, with a test asserting that every path `main.tsx` handles has a rewrite.

### F8. Repo weight and the process documents

- **Evidence.** Agents are told to read `plan.md` §1, §8 and the run log first. That file is 480 KB, and `direction.md` is 45 KB. Screenshots and decks make up 32 MB of tracked binaries.
- **Fix.** Roll run-log entries older than a week into `docs/archive/run-log/YYYY-MM.md`, keeping §1 and §8 short. After judging, delete the root PDF duplicate and keep decks in `docs/deck` (or a release asset). Store future before/after screenshots as CI artifacts (the smoke jobs already upload them), not commits. Rewriting history to shrink `.git` is not recommended with 300 live branches.

## Sequencing with 300 live branches

Large moves (F2, F4, F5) are mechanical but touch files that almost every open branch edits. Do them one per PR, in a short announced window after the current wave of PRs merges, with no logic changes inside the move. Git's rename detection will then carry most in-flight edits across. Gates (F1, F6, F7) can land any time because they only add checks.

| Order | Change | Size | Conflict risk |
| --- | --- | --- | --- |
| 1 | F1 dead CSS and files, plus lint gates | done in this PR | low |
| 2 | F6 Biome or ESLint in changed-files mode; `noUnusedLocals` in CI | small | low |
| 3 | F7 single route table | small | low |
| 4 | F5 split contracts | medium, mechanical | high: announce |
| 5 | F4 API domain folders, starting with investigation routes | medium, mechanical | high: announce |
| 6 | F2 Workspace hooks, then F3 CSS folding | medium, needs screenshots | medium |
| 7 | F8 run-log rollover, deck dedupe after judging | small | low |

## Not changed, on purpose

- **Unused named exports in the API** (about 45, almost all types or constants also used in their own file). They're harmless, and trimming them is churn. Knip (F6) will handle them under one rule.
- **`apps/api/scripts/*`** (Bolna agent setup, Composio connect). These are operator scripts that run by hand and are documented in `docs/voice/`. They aren't dead.
- **`scripts/maritime`** is an owner-requested capability that hasn't run yet (the network was blocked), so it isn't dead either.
- **`scripts/render-diagram.py`** still targets `.creative-shot` and `.creative-form`, which no longer exist in the app. Its storyboard capture needs updating before its next use.
