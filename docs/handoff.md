# Handoff: where Scout stands and what is left (2026-11-30)

> For a new session or another agent. Read `AGENTS.md`, then this file, then `plan.md` §1 and the newest run-log entries, then `docs/backend-plan.md`.
> Everything here says whether it was **verified** (run, with the result) or only **built** or **assumed**. Do not turn an assumption into a claim.

## 1. What is live (verified on the deployed site)

Live site: https://scout-cloud.vercel.app (Vercel project `scout-cloud`, builds from the **fork** `harshsinha-12/scout` `main`; canonical repo is `charan-rathore/scout`).

| Area | State |
|---|---|
| Research (Rewind, compiler, executor, exports, Google Docs via Composio, voice via Sarvam, replay and live Treg) | Done and live. Live Treg is on with a $0.50 per day shared spend cap and per-visitor run limits. Composio is deliberately off on the public site. |
| Open subject (any product, service or topic) | Done. The user's words name the subject; an attached capture only answers "this". |
| **Onboarding:** a Business Profile from a website or Google Maps link (`POST/GET/PUT /v1/business/profile`) | Done, verified with the real model on live data (Toit, Bengaluru): facts from the listing, soft fields from the model, customer quotes verified verbatim against real reviews. No screens yet. |
| **Storyboard** (`POST/GET /v1/investigations/:id/storyboard`) | Done, verified live: 6 shots, 20 s, 4 claims verified and 0 dropped, no competitor name in the script. A repair pass fixes dropped claims. No images, voice-over or screens yet. |
| Database | Supabase, **transaction pooler** (port 6543) on Vercel; verified with 30 and 60 concurrent requests (all 200) and a real create / revise / restore / stale-base flow. The session-pooler string (port 5432) is kept in the owner's `.env.local` for `pnpm db:migrate`. |
| Observability | Request and error logs on Vercel (read with `vercel logs`). Model failures are logged (`app.log.warn`). No Langfuse yet. |
| Security | zod 4.6.7 (advisory fixed), SSRF-safe links, a privacy test that blocks phone numbers in tracked markdown. |

Contracts are at **0.5.1** (`BusinessProfile`, `Storyboard`). Tests: 355. CI checks: `node`, `python`, `dependencies`, `rules`, `review`, `vercel-smoke`.

## 2. Blockers and decisions that wait on the owner

1. **Gemini has no credit.** The key can list models (65, including image, Omni video and TTS) but every generation call returns HTTP 402 "Your prepayment credits are depleted". Top up in AI Studio (the project is in `.env.local`: `GEMINI_API_KEY`, `PROJECT_NAME`, `PROJECT_NUMBER`) before any Gemini image or video work can be verified. Until then use the provider-neutral fallback in §3.
2. **PR #42 (landing polish, the other contributor)** fails the `rules` size check (about 1,800 lines against a 1,500 limit). The bypass is the `large-pr` label ("Approved large change; reason in PR description"), which is an owner decision and was **not** applied by an agent. Three of its four review findings are fixed on its branch (unsupported FAQ claim removed, collapsed answers hidden from assistive technology, sound silenced in a hidden tab). **Still open:** the revision tape's playhead restarts on every stats poll (`RevisionLoom` effect depends on the totals object identity; keep the animation epoch across polls).
3. **The owner's phone number is in git history** (removed from current files in #45; a guard test now blocks it). Removing it from history needs a force-push of `main` on both repos: not done, owner decides.
4. **Rotate the Upstash Redis tokens** (they were pasted into a chat). The owner said they will.
5. **Bolna:** no calling number needs to be bought (Bolna calls from its default number when `from_phone_number` is omitted). The onboarding agent does not exist yet. The owner runs the final real call himself.
6. **Not provided yet:** Langfuse keys; a host for the worker (a small VM with Docker: 2 vCPU / 4 GB is plenty).
7. **The final end-to-end run is the owner's**, by his instruction. Agents prepare everything; do not publish video, call a phone or spend large sums on his behalf.

## 2b. Known: the CDN does not cache `/v1/stats`
Two attempts (`s-maxage`, then `Vercel-CDN-Cache-Control` with `Vary` removed) both still report `x-vercel-cache: MISS`, `age: 0`. It no longer matters much since the transaction pooler removed the database saturation. Cheapest remaining fix: have the web app poll less often and pause in a hidden tab. Other ideas are in the newest `plan.md` run-log entries.

## 3. What is left, in priority order

**P0: what judges can see** (acceptance criteria are the definition of done; each needs tests and a `plan.md` run-log entry):

1. **Screens (UI-01).** `apps/web`. (a) **Onboarding**: paste a link, show the profile card (name, category, rating, offerings, tone, languages, customer-voice themes with their quotes and "from Google review, date, stars"), edit fields and confirm (`PUT /v1/business/profile`; edited fields become `manual`). (b) **Storyboard**: shots in order with voice-over, on-screen text and the image; a grounding badge ("4 claims checked against sources, 0 dropped") that opens the quotes behind each claim. (c) Make the **replay sample** clearly labelled when the API is keyless. AC: a judge can go link, profile, idea, research, storyboard without typing JSON; 1440 px and 390 px screenshots reviewed; no console errors. Follow `docs/design-system.md`. Use the existing API client in `apps/web/src/lib`.
2. **Images (IMG-01).** Design an `ImageProvider` interface in `packages/creative` (input: a shot's `visual`, style, optional reference photos; output: bytes and a mime type). Implementations: Gemini (`gemini-3.1-flash-image`, once credit exists), and a fallback through Treg (`replicate.image-gen.flux-schnell`, about $0.003 to $0.012 per image; check `treg catalog search "text to image"` and the balance with `treg balance`). One image per shot, generated in parallel with a per-run cap; every image labelled AI-generated; never imitate or name a competitor's creative. Store bytes outside the response (Postgres `bytea` for the demo, Supabase Storage later: STORE-01). All calls go through the spend guard and a usage ledger (COST-01). AC: a storyboard shows real generated stills; a unit test with a fake provider; a live check of one still.
3. **Voice-over first timeline and the reel (REEL-01, RENDER-01).** Synthesise each shot's line with `/v1/ai/speak` (Sarvam Bulbul), measure the real audio duration, set shot length to max(visual minimum, voice length plus a short pause), then assemble: normalise every clip (720x1280, 30 fps, 48 kHz stereo), join, loudness once at the end, bounded audio pad, captions, poster frame. Run it in a dedicated function with a raised `maxDuration` first (measured: a 30 s reel about 21 s, 44 s about 29 s, 44 s at 1080p about 58 s, 120 s about 79 s, on 1 vCPU with synthetic inputs). **Use `scripts/render-probe/` as the starting point and keep its two lessons:** never use `apad` + `-shortest` + `-c:v copy` (it never terminates on ffmpeg 7.0.2; pad to the known duration with `apad=whole_dur` and `-t`), and kill every ffmpeg process after a timeout. Pin one ffmpeg version and run the same binary in CI. AC: a real 30 to 44 s reel from real stills and voice-over, checked with `ffprobe` (size and duration), under 90 s.
4. **Real capture (CAP-01) and similar-means-similar (SIM-01).** Drop a screenshot or paste an ad link and read it with a vision model; seed the research from the captured ad and re-rank results by similarity, with a one-line "why similar". The demo currently pins a sample ad.
5. **Wispr Flow clip (WEB-03)** and the demo video: record the dictation into the ask box (a 20 s clip) and show it in the 3-minute video. `docs/demo.md` is the script; it still describes the older flow.

**P1:**
6. **Cost control without credits (COST-01):** daily spend caps per provider (Treg exists; add images, voice, video, call minutes), a `usage_events` ledger (provider, units, micro-USD, project, job), a per-provider kill switch. The shared counter in `ai_usage` and `apps/api/src/live-guard.ts` is the pattern.
7. **Durable jobs (JOBS-01)** (a `jobs` table with status, attempts, heartbeat, progress, result, error, plus a reaper) and **media storage (STORE-01)** (private Supabase Storage with signed URLs). Redis (Upstash, verified) is for the queue and progress pub/sub **later**; use BullMQ with `drainDelay: 30` and `stalledInterval: 120000` (an idle worker is then about 4 commands a minute; untuned about 22). One small worker container with three queues (`render`, `media`, `call`), not five lanes.
8. **Browser voice interview (ONB-03)**, then **the 3-minute Bolna onboarding agent (PHONE-02):** a new agent (not the research demo), `call_terminate: 180`, consent line first, a webhook (secret-authenticated) that turns the transcript into profile fields marked `interview`. Setting `PHONE_SESSION_SECRET` on Vercel and redeploying switches the `/v1/phone` routes on (docs/phone.md).
9. **MCP server (MCP-01)** over the existing API; **Langfuse (OBS-01)** around every model call (do not send audio, phone numbers or reviewer identities); **auth and roles (AUTH-01)** (Supabase Auth with phone OTP, user / business / membership tables, real RLS, the "user A cannot read user B" test; tenancy is still the `x-scout-project` header).

**Tidy and known gaps:**
- A profile can show `priceRange: {min: 0}` with no maximum: meaningless; drop a range with no maximum and a zero minimum (`packages/onboarding/src/proposal.ts`).
- Storyboard lines drawn from the **business's own website** (opening hours, "first microbrewery") are not covered by the claim check, which verifies customer quotes and research evidence only. Either check them against the profile's source text or label them.
- The storyboard came out at 20 to 22 s; the prompt asks 15 to 30 s. Decide the target (30 to 44 s needs 6 to 8 shots) before the reel work.
- A competitor's brand name in the script is only discouraged by the prompt; nothing checks it. A deterministic check against `evidence.attributes.brand` is a small addition.
- Brand-origin tables are beauty-only, so other subjects show "needs a check" for origin (never a guess).
- Google Maps scraping may be against Google's terms; use the free `atly.places.detail` or an official Places API when a key exists.

## 4. How this repository works (read before changing anything)

- **PR flow:** a branch under `orchestrator/supabase-check/`, a PR to `charan-rathore/scout` `main`, all six checks green on the head commit, merge (a merge commit), then **fast-forward the fork** so Vercel deploys: `git push https://github.com/harshsinha-12/scout.git <canonical-main-sha>:main` (never force; stop if it is not a fast-forward). Vercel deploys production from the fork's `main`.
- **Rules enforced by CI:** `plan.md` must change in every PR (a status row plus a run-log entry, newest first); contract changes (`packages/contracts`) need a `CONTRACTS_VERSION` bump and their own PR; a PR over 1,500 changed lines (excluding the lockfile and JSON) fails unless an owner applies `large-pr`; new dependencies get a licence and vulnerability review (this once caught a real zod advisory). Several PRs adding run-log entries at the top of `plan.md` conflict: merge `main` into the branch and keep every entry.
- **Never** commit secrets, `.env`, user audio or video, or private data; do not write real phone numbers into any `.md` file (a test fails). Do not paste keys into chat. The Treg token, Sarvam, Gemini, OpenAI, Bolna, Composio and database keys live in the owner's `.env.local`; read them inside a command, never print them. Production variables are set with `vercel env add NAME production --force --sensitive`, piping the value on stdin.
- **Checks to run locally:** `pnpm check` (typecheck, 355 tests, web build). After switching branches run `pnpm install --frozen-lockfile` (a different branch can have different dependencies). A flaky test existed (a limiter test on the real clock across a minute boundary) and is fixed; if a CI failure passes locally, suspect time.
- **Live checks used so far:** `curl` the routes with a throwaway `x-scout-project` header; a Python script that creates a profile, runs an investigation and writes a storyboard (about 2,400 micro-USD for a profile, about 3,000 for a research run); `vercel logs https://scout-cloud.vercel.app --no-follow --since 15m` to read errors. Treg tools: `treg catalog search "<job>"`, `treg balance`.
- **Honesty rules** (`AGENTS.md`): never fabricate evidence, numbers, benchmark results, provider capabilities or user validation; label replay data as replay. Unverified claims go in the "Not verified" part of the run log.

## 5. Open pull requests when this was written
- **#42** landing polish (see §2.2), mergeable, fails only `rules` (size).
- This handoff and the CDN cache change ship in one small PR (see the newest `plan.md` run-log entry).

## 6. Measured facts worth keeping
- Render probe (1 vCPU function, synthetic inputs, output checked with `ffprobe`): 30 s / 720p about 21 s; 44 s about 29 s; 44 s at 1080p about 58 s; 120 s about 79 s (so the raised limit is honored); ffmpeg peak memory 134 to 221 MB. Real photos will be slower (expect 1x to 2x).
- Redis (Upstash): TCP and REST work; Lua, blocking pops, streams, pub/sub work; BullMQ works (4 jobs in 1.7 s); about 22 ms round trip from India; the database is in Tokyo and functions run in `iad1`, so keep Redis calls off the hot path.
- Treg prices seen: ads 1,100, discussions 1,880, Amazon.in prices 13,500, a Maps profile about 2,400 micro-USD in total. Balance was about $0.91 in the morning of 2026-11-30; check it before any image run.
- Bolna: wallet about $3.27; concurrency limit 2.
