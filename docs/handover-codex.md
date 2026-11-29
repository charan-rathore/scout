# Handover prompt for Codex / ChatGPT (2026-11-30)

Paste everything below the line into Codex. It is self-contained.

---

You are working on **Scout** (github.com/charan-rathore/scout, MIT). Scout is a voice-first creative-research tool for Indian small businesses. You say what you noticed in an ad, and Scout finds comparable ads, customer discussions and prices, each with a source receipt. Follow-ups are compiled into **revisions** so that only the affected research reruns ("Rewind"). Every external call is bounded and cached.

## Before you touch code
1. Read `AGENTS.md`, then `plan.md` §1 (status), §4 (architecture), §5 (file ownership), §8 (backlog, especially "Now: the next ten") and the newest entries in §16 (run log).
2. Work from branch `claude/WEB-06-landing-v2` (PR #2) until it is merged into `main`. Then branch from `main`. Name branches `codex/<ID>-short-name`.
3. Setup: Node 22, `corepack enable`, `pnpm install`. Check with `pnpm check` (typecheck + 94 tests + build). Python worker: `pip install -r workers/media/requirements.txt`, `pytest workers/media`.
4. Local stack with no keys: `docker compose up` → http://localhost:8080 (replay mode, labelled sample data). Or `pnpm dev` (API :8787, web :5173).

## Rules that are not negotiable
- Never commit secrets, `.env`, audio or user data. Read keys only through `apps/api/src/config.ts`. Add every new key to `.env.example`, plan.md §13 and the README vault table.
- Replay data is always labelled as replay. Never present a fabricated number, integration or result as real.
- Don't weaken CI or the PR checks. Keep the dependency-review check blocking.
- One PR per backlog item. Write the test first. Update plan.md (§8 status, §16 run-log entry) in the same PR.
- Lean code. Use the existing helpers (`lib/motion.ts`, `lib/sound.ts`, `components/Skater.tsx`) instead of adding a library.

## Hosting (status)
- The Vercel build is in the repo: root `vercel.json` → `scripts/vercel-build.mjs` (Build Output API v3). It produces static web plus one Node function at `/v1/*` (`apps/api/src/vercel.ts`, which shares `bootstrap.ts` with `server.ts`).
- The Vercel project is **not created yet**. The Vercel connector returns 403 on project creation, and the Vercel GitHub app has restricted repo access. The owner imports the repo at vercel.com/new and adds keys under Settings → Environment Variables (type Sensitive): `DATABASE_URL`, `TREG_TOKEN` + `SCOUT_MODE=live`, `COMPOSIO_API_KEY`, `COMPOSIO_USER_ID`, `SARVAM_API_KEY`, `OPENAI_API_KEY`, `BOLNA_API_KEY`. `/v1/health.integrations` shows true/false for each key, never values.
- Test the Vercel build locally with `node scripts/vercel-build.mjs`, then import `.vercel/output/functions/v1.func/index.mjs` into a small `http` server (see the OPS-02 run-log entry).

## Your queue, in order
Each item has steps and acceptance criteria in plan.md §8.
1. **CI-01**: Playwright smoke test in CI against `.vercel/output`: landing renders, `/app` loads, one replay investigation completes, screenshots at 1440 and 390 px uploaded as artifacts.
2. **EV-04**: prompt-injection eval. Fixtures with planted instructions in ad copy and posts. The run fails if any instruction reaches the plan or the brief. This gates LLM-01.
3. **SARVAM-01**: `POST /v1/transcribe` using Sarvam speech-to-text. Audio stays in memory only and is never stored. The web voice code uses it when health shows `sarvam: true`. Browser speech stays the fallback. Test with a stub HTTP server.
4. **BOLNA-01**: opt-in "call me when the run is done". Never place a call without a confirmed number and an explicit consent flag. Test with a stubbed client.
5. **WEB-07**: sparkline of calls saved by reuse on the live board, from `/v1/stats` only, with no invented points.
6. **Docker and internals hardening**:
   - `docker compose up` must also work with `DATABASE_URL` set (Supabase Session pooler, `DATABASE_SSL=require`).
   - Add a compose healthcheck on `/v1/health`.
   - Make `pnpm db:migrate` idempotent in CI against PGlite.
7. Research follow-ups from `docs/research.md`, each as its own PR with tests:
   - **REW-EC**: early cutoff on identical evidence hashes.
   - **RES-TTL**: TTL per endpoint.
   - **RES-CANON**: canonicalise queries before computing the cache key.
   - **EVD-WHY**: list the evidence ids that support each sentence of the brief.

## Design system (if you touch UI)
- Read `docs/design-system.md`, especially the WEB-08 rules: sizes only from tokens, one content edge, AA contrast, numbers true at rest.
- The skater (`components/Skater.tsx`) is the rhythm element. It rides scroll progress on the landing page and run progress in the workspace, and ollies on each section or search. Sounds are synthesized in `lib/sound.ts`, off by default.
- Extend these patterns. Don't add new ad-hoc animation.
- Take screenshots at 1440 and 390 px before calling a visual change done.

## When you finish a session
Append a §16 run-log entry: date, who, what changed, how you verified it, what's next or blocked. Push. Open the PR with the template.

## WEB-10: replace the stick skater with a real character (owner priority)

The owner wants a **realistic cartoon skater**: clean outline, cel-shaded, proper proportions, real skate motion. It should lead the reader's eye through the page, not a stick figure on a progress bar. The Shopify BFCM clip is the reference for *feel* only. Its character is Shopify's artwork, so build an original one: don't trace it, and don't copy its outfit or colours.

**Approach (pick A; B is the fallback):**
- **A. Rive** (`@rive-app/react-canvas`, about 80 kB runtime). One original character file, `apps/web/public/skater.riv`, with a state machine:
  - States: `push` (loop), `cruise`, `ollie`, `kickflip`, `grind`, `land`, `idle-point`.
  - Inputs: `speed` (number, 0–1), plus triggers `ollie`, `kickflip`, `grind_start`, `grind_end`, `point`.
  - The art needs 2D bones and IK legs so motion blends between states, not just cuts. Commission or draw it in Rive's editor using the palette in `docs/design-system.md` (rani deck, haldi wheels, ink outline 2.5 px, cream highlights).
- **B. Frame sprite.** 12-frame push cycle plus an 8-frame ollie, exported as a single SVG sprite with outline strokes. Step through frames by distance travelled, not by time, so the feet never slide.

**Choreography: the character travels the page; the rail is gone.**
- Path: a centripetal Catmull-Rom spline (`lib/motion.ts` `catmullChain`) through anchor points taken from real DOM elements: hero ask box → metrics rule (grind along it) → story stage (drop in) → receipts card edge (ollie onto it) → FAQ rules (manual) → closing CTA (stop, `idle-point` at the button).
- Scroll drives the target position along the path. `Damped` gives the character weight. The board's angle follows the path tangent, and `speed` follows path velocity.
- The meaningful moments go to the product ideas:
  - an ollie over the "reused" chip, because Rewind skips work
  - a grind along the receipt line, because the evidence trail is followed
  - a kickflip when a revision swaps, because you changed your mind
- In the workspace, the same character rides the run: `push` while searching, `ollie` on each search, `grind` on each cache hit, `land` plus the `done` sound when the run finishes.
- Sound: keep `lib/sound.ts`, off by default. Trigger `pop` and `land` from the Rive events so audio matches the animation frame exactly.

**Quality bar:**
- 60 fps on a mid-range Android (Moto G class). One canvas, `devicePixelRatio` capped at 2, paused when off-screen (IntersectionObserver), no layout reads inside the animation frame (measure anchors on resize only).
- Reduced motion: the character stands at the CTA and nothing moves.
- Never covers text: hide it over prose, or check against bounding boxes.
- Screenshots and a 10-second screen recording at 1440 and 390 px in the PR.
- The current `components/Skater.tsx` stays as the fallback when Rive fails to load.
