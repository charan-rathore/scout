# The hosted Scout cloud

A public Scout deployment that holds the Sarvam key server-side, so a keyless `docker compose up` (or any client) still gets
Sarvam speech and understanding. It is also a live link to try the product.

- **URL:** https://scout-cloud.vercel.app (Vercel project `scout-cloud`, account `harshsinha-12`, Hobby plan).
- **What runs:** Charan's Vercel Build Output (`scripts/vercel-build.mjs`): the web app as static files and the Fastify API as one
  Node function at `/v1/*`. `GET /v1/health` says `store: postgres`; `GET /v1/ai/capabilities` says which AI tier is live.
- **Research is replay, on real recorded data:** `SCOUT_MODE=replay` replays `evals/fixtures/captured-sunscreen.json`, three real
  Treg responses recorded on 2026-11-30 (Meta ads, Reddit posts, Amazon.in prices), trimmed to the fields Scout reads. Every card
  and the badge say "Replay: recorded live data", and it cannot spend the Treg balance. Only the AI calls cost money.
  (Keyless local runs and the tests still use the invented sample, and say so.)

## Server-side configuration (names only; values live in Vercel and are marked sensitive)

| Variable | Value / purpose |
|---|---|
| `SARVAM_API_KEY` | the Sarvam key (sensitive) |
| `DATABASE_URL` | Supabase Session pooler URL (sensitive): investigations and the shared counters |
| `SCOUT_MODE` | `replay` |
| `AI_GATEWAY_LIMITS` | `on` |
| `AI_GATEWAY_PUBLIC` | `on`: signed-out callers may use `/v1/ai/*` only, which is how a keyless `docker compose up` borrows this server's speech and understanding now that Google sign-in is on. The API refuses to start with this on and `AI_GATEWAY_LIMITS` off |
| `AI_PER_IP_PER_MINUTE` | `12` |
| `AI_DAILY_CALLS` | `400` (all visitors together) |
| `TRUST_PROXY` | `on` (take the client IP from `X-Forwarded-For`) |
| `SCOUT_PASSWORD_RESET` | unset until [password reset](accounts.md#forgot-password) is set up, then `on` |
| `SCOUT_REPLAY_LATENCY_MS` | `300` |
| `CLOUDFLARE_S3_ENDPOINT`, `CLOUDFLARE_ACCESS_KEY`, `CLOUDFLARE_SECRET_ACCESS_KEY` (sensitive) | Private R2 bucket `scout-media` (override with `CLOUDFLARE_R2_BUCKET`) for generated stills. Set all three or none. `/v1/health` then says `media: r2` |

## Live research (on since 2026-11-30)

`SCOUT_MODE=live` runs real Treg research, guarded by a per-visitor limit (`RUN_LIMITS=on`) and a daily spend cap
(`LIVE_DAILY_COST_MICRO_USD=500000`, $0.50 per UTC day, all visitors together) shared across instances through Postgres. Strangers
spend up to the cap, because the repo and the site are public. The commands below are what turned it on, kept so it can be repeated or
undone.

**How the cap counts.** Each provider call reserves a price for its kind before it is made (ads 2,000, discussions 3,000, Amazon.in
prices 15,000 micro-USD), then settles to the cost Treg reports (verified 2026-11-30: 1,100 / 1,880 / 13,500). So the cap tracks real
spend: $0.50 buys about 30 full journeys (ads + discussions + a price check, about $0.0165 each) or about 160 first searches
(ads + discussions only, about $0.003 each). A failed call keeps its reservation, because it may still have been charged.

```bash
# values are read from stdin, so they never land in shell history
printf '%s' "live"     | npx vercel@latest env add SCOUT_MODE production --force
printf '%s' "$TREG_TOKEN" | npx vercel@latest env add TREG_TOKEN production --force --sensitive
printf '%s' "500000"   | npx vercel@latest env add LIVE_DAILY_COST_MICRO_USD production --force   # $0.50/day
printf '%s' "on"       | npx vercel@latest env add RUN_LIMITS production --force
npx vercel@latest deploy --prod --yes
```

When the daily cap is reached, new research tasks fail with a plain
reason ("Today's live research budget for this site is used up") and the rest of the app keeps working; nothing silently falls back
to recorded data. To go back: set `SCOUT_MODE` to `replay` and redeploy. Google Docs export stays off on the public site (it would
let any visitor create documents in the owner's Drive).

## Caps

Counters live in Postgres (`ai_usage`), so they hold across Vercel's many short-lived instances: one atomic upsert per counter,
a hashed IP (no raw addresses stored), row level security on with no policies (Supabase's public API cannot read it). If the
database is unreachable the limiter falls back to an in-memory cap (per instance) rather than going open. Over a cap the API
answers `429 budget_exceeded` and the app falls back to browser speech and the rule compiler.

To run with no daily caps, set these to `0` (or unset the first): `LIVE_DAILY_COST_MICRO_USD` (Treg research), `GEMINI_IMAGE_DAILY_CAP_MICRO_USD`, `GEMINI_VIDEO_DAILY_CAP_MICRO_USD`, `RENDER_PER_PROJECT_PER_DAY` and `RENDER_PER_DAY`; and set `RUN_LIMITS` and `AI_GATEWAY_LIMITS` to `off`. Anyone who finds a public, signed-out site can then spend the provider balances, so keep a high number instead of `0` if that matters.

Other limits: audio up to 1.5 MB, spoken replies up to 400 characters, understanding requests up to 600 characters, repeated
sentences are cached. Only `/v1/ai/transcribe`, `/speak`, `/understand`, `/structure` and `/capabilities` expose AI; there is no raw proxy. `/structure` runs only named tasks (today: `business_profile`) whose prompt, size limit and output budget live on the server; a caller cannot send its own prompt.

## Keyless Docker installs

The compose file points `SCOUT_AI_GATEWAY_URL` at this site, and the local API calls `/v1/ai/*` here with no credentials. With Google sign-in on, those routes answer `401 Sign in to continue` unless `AI_GATEWAY_PUBLIC=on`. With it on, only the five `/v1/ai/*` routes are open; every other `/v1` route still needs sign-in, and the per-IP and daily caps above still apply (Docker clients share their caller's IP). Check from outside with `curl https://scout-cloud.vercel.app/v1/ai/capabilities`: it should return JSON, not 401. Image generation, video, phone and the interview are not exposed to Docker installs; they need their own keys and sign-in.

## Privacy

Audio is sent to Sarvam for recognition and is not stored by Scout. Each browser gets a private random project id, so visitors
cannot see each other's investigations (there is no login yet; the id is the only boundary).

## Sync the deploy fork

Production builds from `main` in [the deploy fork](https://github.com/harshsinha-12/scout). Branches and PRs land in [the canonical repository](https://github.com/charan-rathore/scout). When a canonical merge is approved for deployment, confirm the resulting `main` commit and push its full SHA to the fork's explicit URL.

```bash
git push https://github.com/harshsinha-12/scout.git <canonical-main-sha>:main
```

Stop on a non-fast-forward rejection and investigate the fork history. Use a normal fast-forward push and keep the shared remote configuration intact. Feature branches leave production unchanged.

## Run it

The CLI deploy below is the fallback when a Git push cannot run, or when only an environment variable changed:

```bash
# redeploy (from the repo root, linked to the project)
npx vercel@latest deploy --prod --yes

# change a value (the value is read from stdin, so it never lands in shell history)
printf '%s' "200" | npx vercel@latest env add AI_DAILY_CALLS production --force
```

**Kill switch:** to stop AI spend immediately, remove `SARVAM_API_KEY` (`npx vercel@latest env rm SARVAM_API_KEY production`) and
redeploy; clients fall back to offline mode. Setting `AI_DAILY_CALLS=1` also works. Check credits in the Sarvam dashboard.

## Database connections (operations)

The hosted API talks to Supabase through its **session pooler**, which allows only **15 client connections in total** (`EMAXCONNSESSION: max clients reached in session mode`). Every serverless instance keeps its own pool, so a handful of instances can use them all and the next request gets a 500. On 2026-11-30 this made `/v1/stats` and `/v1/business/profile` fail intermittently. What is done in code: the pool size is `DATABASE_POOL_MAX` (the Vercel entry defaults to 3), idle connections are dropped after 10 s, a connection attempt fails after 8 s, and the Vercel entry calls `attachDatabasePool` so idle connections are closed before an instance is frozen. **The lasting fix, done 2026-11-30:** `DATABASE_URL` on Vercel production is Supabase's **transaction pooler** string (same host, user and password, **port 6543**), which allows far more clients and is what serverless expects. Verified on the deployed site: 30 and 60 concurrent requests all returned 200 (before: 17 of 30 failed), and a real create, revise (compare-and-set), restore and stale-base flow passed (201, 201, 201, 409). **Keep the session-pooler string (port 5432) for `pnpm db:migrate` and any tool that needs session features** (advisory locks, `SET`, listen/notify); it is what `.env.local` holds, and it is the rollback value (set it back on Vercel and redeploy).

## Known limits

- Hobby plan: non-commercial use, and Vercel limits on function time and concurrency apply.
- The default `*.vercel.app` production URL is public; Vercel's deployment protection covers preview URLs.
- `SCOUT_MODE=replay` means no live research on the public link. Setting `SCOUT_MODE=live` and `TREG_TOKEN` enables it and spends Treg credits.
- Rotate the Sarvam and database credentials after the hackathon.
