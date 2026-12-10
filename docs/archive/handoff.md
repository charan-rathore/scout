# Handoff: where Scout stands and what is left (2026-11-30, end of day)

> For a new session or another agent. Read `AGENTS.md`, then this file, then `plan.md` §1 and the newest run-log entries, then `docs/architecture/backend-plan.md`.
> Everything here says whether it was **verified** (run, with the result), only **built** (tests pass, not run against the real thing), or **carried over** from an earlier note and not re-checked. Do not turn an assumption into a claim.

> **Update 2026-12-01:** onboarding redesign (Scout on stage, role by voice, website + Google Maps link, `ScoutLoader`) and landing case cards are on branch `claude/ONB-08-onboarding-stage` (plan.md ONB-07…09, WEB-18). Next big items and their design: [voice-memory-and-agency.md](../architecture/voice-memory-and-agency.md) (VMEM-*, AGENT-*, PHONE-04, REEL-02/03). Remember the live site builds from the fork `harshsinha-12/scout`, so a merge to canonical `main` reaches production only after the fork syncs.

## 1. What is live

Live site: https://scout-cloud.vercel.app (Vercel project `scout-cloud`, builds from the **fork** `harshsinha-12/scout` `main`; the canonical repo is `charan-rathore/scout`). At the time of writing the fork was one docs-only PR (#90) behind canonical `main`.

Checked against production at the end of the day (`/v1/health`, `/v1/auth/session`, `/v1/ai/capabilities`): `mode: live`, `provider: treg`, `store: postgres`, `media: r2`, contracts `0.5.1`; Google sign-in on; the demo workspace advertised; the AI gateway answers signed-out callers (Sarvam, for keyless Docker installs).

| Area | State |
|---|---|
| Research (Rewind, compiler, executor, exports, voice via Sarvam, replay and live Treg) | **Verified live.** Treg on with a shared daily spend cap and per-visitor run limits. Google Docs via Composio is off on the public site on purpose. |
| Google sign-in, accounts and workspaces (owner, marketer, agency) | **Verified live**: the owner signed in with Google and worked in their own workspace. |
| Business profile from a website or Maps link, plus the 3-minute Bolna interview | **Verified live**: a browser interview completed (77 s) and filled five profile fields; Scout now waits for Bolna's transcript after a disconnect and can recover a falsely failed call. The Bolna onboarding agent exists and has a calling number. A **phone** call (not browser) with the latest agent settings (700 ms pause, 180 s limit) is not yet confirmed. |
| Storyboard, Gemini stills, approval, video render | **Verified live**: the owner's Ajanta Sweets storyboard has six Gemini stills and a rendered, playable 31 s 9:16 video. Gemini has credit. AI motion clips (Gemini Omni) and Lyria music are built and opt-in; a full multi-shot 720p motion render on Vercel is **not verified** (the 300 s function limit is the risk). |
| Read-only demo workspace | **Live**: "See the demo" (landing nav) and "See a demo workspace" (sign-in page) open the `ajantasweets.com` workspace read-only, on its latest research. Signed-out writes return 403. Set by `SCOUT_DEMO_PROJECT`. |
| Keyless Docker | **Verified in CI on every PR** (`compose-smoke`): `docker compose up --build` serves the app on port 8080 with no `.env`, in replay mode on PGlite. Optional keys go in `.env` (README, "Run with Docker"). Video is not available in Docker (no FFmpeg or R2 in the image). |
| Landing and app UI | Landing (hero demo, story, roadmap) and app pages share one motion and sound layer (`lib/feel.ts`, `styles/feel.css`); the bird is the loading indicator. Screenshots at 1440 and 390 px were reviewed for each change. A full design pass over every screen was **not** done. |
| Daily caps | All generation caps accept `0` = off. The owner set the interview call caps to `0` (unlimited). |
| Docs for judges | README: problem (quick commerce, Gen Z), screens, architecture diagram, Docker and keys, links to both decks. `Scout-Pitch-Deck.pdf` is at the repo root (the Round 2 deck); the technical deck is `docs/deck/Scout-Technical-Deck.*`. |

Tests: about 450 Vitest tests plus the Python media tests. CI checks on every PR: `node`, `python`, `dependencies`, `rules`, `review`, `vercel-smoke`, `compose-smoke`.

## 2. Waiting on the owner

1. **Langfuse is not added** (no keys, no code). OBS-01 below.
2. **The owner's phone number is in git history** (carried over). It was removed from current files and a test blocks it; removing it from history needs a force-push of `main` on both repos. Owner decides.
3. **Rotate the Upstash Redis tokens** that were pasted into a chat (carried over; not confirmed done). Redis is not used by the app yet.
4. **Bucket-scoped R2 keys** (carried over): the keys used so far can reach every bucket in the Cloudflare account. Create a key limited to `scout-media` and replace the Vercel variables.
5. **Demo video on YouTube** and the hackathon submission form are the owner's.
6. Owner-only actions stay owner-only: real phone calls to people, publishing videos, large spends.

## 3. What is left, in priority order

**P0, product:**
1. **Similar means similar (SIM-01) and reading the capture (CAP-01).** A pasted screenshot is not read by the server (no vision model yet), and results are not re-ranked by similarity to the captured ad.
2. **Brand kit from the business (BRAND-01)**, promised on the landing roadmap: gather context, logo and product photos from the website, Google Maps and Instagram, and use them as references in every still and reel.
3. **Instagram post and replies (IG-01)**, "building now" on the landing and in the deck: connect once, post the reel, read comments and DMs back into research.
4. **Long renders off the request (JOBS-01).** Motion clips plus voice-over can exceed Vercel's 300 s. Move rendering to a worker with a `jobs` table (status, attempts, heartbeat, progress) and a reaper; Redis and BullMQ only when concurrency needs it (`drainDelay: 30`, `stalledInterval: 120000`).

**P1, operations:**
5. **Usage ledger and per-provider caps (COST-01)**: one `usage_events` table (provider, units, micro-USD, project, job) and a kill switch per provider. `ai_usage` and `apps/api/src/live-guard.ts` are the pattern.
6. **Langfuse (OBS-01)** around every model call. Never send audio, phone numbers or reviewer identities.
7. **MCP server (MCP-01)** over the existing API.
8. **Editable PowerPoint.** Both decks' `.pptx` files are one image per slide (text in the speaker notes) because LibreOffice could not be installed for visual checks. The sources are HTML (`docs/deck/src/deck.base.html` for the Round 2 deck, `docs/deck/src/pitch.html` for the technical one).
9. **Design pass over every screen**, keeping the shared feel layer.

**Known gaps** (carried over from the earlier handoff, not re-checked today):
- A profile can show `priceRange: {min: 0}` with no maximum (`packages/onboarding/src/proposal.ts`).
- Storyboard lines drawn from the business's own website are not covered by the claim check.
- A competitor's brand name in a script is only discouraged by the prompt; nothing checks it against `evidence.attributes.brand`.
- Brand-origin tables are beauty-only.
- Google Maps scraping may be against Google's terms; prefer an official Places API.

## 4. How this repository works (read before changing anything)

- **PR flow:** a branch under `orchestrator/supabase-check/` (or `claude/…`), a PR to `charan-rathore/scout` `main`, all checks green on the head commit, merge (a merge commit), then **fast-forward the fork** so Vercel deploys: `git push https://github.com/harshsinha-12/scout.git <canonical-main-sha>:main` (never force; stop if it is not a fast-forward).
- **Rules enforced by CI:** `plan.md` changes in every PR (run-log entry, newest first); contract changes need a `CONTRACTS_VERSION` bump; a PR over 1,500 changed lines fails unless an owner applies `large-pr`; new dependencies get a licence and vulnerability review. Parallel PRs all add run-log entries at the top of `plan.md` and conflict: merge `main` into the branch and keep every entry (no rebase, no force-push).
- **Never** commit secrets, `.env`, user audio or video, or private data; no real phone numbers in any `.md` (a test fails). Keys live in the owner's `.env.local`; read them inside a command, never print them. Production variables: `vercel env add NAME production --force --sensitive`, value on stdin.
- **Local checks:** `pnpm check` (typecheck, tests, web build). After switching branches run `pnpm install --frozen-lockfile`.
- **Render the docs assets:** the README diagram with `python scripts/render-diagram.py` (add `--shots http://localhost:5173` to re-capture app screens); the technical deck with `python scripts/render-deck.py`; the Round 2 deck with `python docs/deck/src/deck_ribbon.py` then `python docs/deck/src/deck_render.py`, then copy `docs/deck/Scout-Round2-Deck.pdf` to `Scout-Pitch-Deck.pdf` at the root. Skater poses for the deck come from `apps/web/lab/deck-skater.html` (served by `pnpm dev:web`).
- **Honesty rules** (`AGENTS.md`): never fabricate evidence, numbers, benchmark results, provider capabilities or user validation; label replay data as replay; unverified claims go in "Not verified".

## 5. Production settings that matter (names only)

`SCOUT_MODE=live`, `TREG_TOKEN`, `LIVE_DAILY_COST_MICRO_USD`, `RUN_LIMITS`, `SARVAM_API_KEY`, `AI_GATEWAY_LIMITS=on`, `AI_GATEWAY_PUBLIC=on`, `TRUST_PROXY=on`, `DATABASE_URL` (transaction pooler), `SCOUT_AUTH_ORIGIN`, `SUPABASE_AUTH_URL`, `SUPABASE_AUTH_PUBLISHABLE_KEY`, `SCOUT_DEMO_PROJECT`, `BOLNA_API_KEY`, `BOLNA_ONBOARDING_AGENT_ID`, `BOLNA_FROM_NUMBER`, `ONBOARDING_CALLS_PER_PROJECT_PER_DAY=0`, `ONBOARDING_CALLS_PER_DAY=0`, `GEMINI_API_KEY`, `SCOUT_STORYBOARD_IMAGES=on`, the Gemini image and video caps, `SCOUT_VIDEO_CLIPS`, `CLOUDFLARE_S3_ENDPOINT`, `CLOUDFLARE_ACCESS_KEY`, `CLOUDFLARE_SECRET_ACCESS_KEY`. See `docs/operations/hosted-cloud.md`, `docs/architecture/render.md`, `docs/voice/phone.md` and `docs/operations/accounts.md`.

## 6. Measured facts worth keeping

- Treg prices: ads $0.0011, discussions $0.00188, Amazon.in prices $0.0135 per call; a full live research journey about $0.0165; a Maps profile about 2,400 micro-USD.
- Rewind (recorded data): a spoken revision made 2 provider calls where the same scope from scratch makes 3; restoring an earlier revision makes 0.
- Render probe (1 vCPU, synthetic inputs): 30 s / 720p about 21 s; 44 s about 29 s; 44 s at 1080p about 58 s; ffmpeg peak memory 134 to 221 MB. Real photos are slower. One Gemini Omni clip (3 s, 360p) cost about $0.07.
- Redis (Upstash) works for BullMQ (about 22 ms from India); the database is in Tokyo and functions run in `iad1`, so keep extra round trips off the hot path.
