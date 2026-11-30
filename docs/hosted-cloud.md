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
| `AI_PER_IP_PER_MINUTE` | `12` |
| `AI_DAILY_CALLS` | `400` (all visitors together) |
| `TRUST_PROXY` | `on` (take the client IP from `X-Forwarded-For`) |
| `SCOUT_REPLAY_LATENCY_MS` | `300` |

## Going live (not done; spends the Treg balance)

The code is ready: `SCOUT_MODE=live` runs real Treg research, guarded by a per-visitor limit and a daily spend cap shared across
instances. Flip it only when you are happy to let strangers spend up to the cap, because the repo and the site are public.

```bash
# values are read from stdin, so they never land in shell history
printf '%s' "live"     | npx vercel@latest env add SCOUT_MODE production --force
printf '%s' "$TREG_TOKEN" | npx vercel@latest env add TREG_TOKEN production --force --sensitive
printf '%s' "500000"   | npx vercel@latest env add LIVE_DAILY_COST_MICRO_USD production --force   # $0.50/day: about 30 full runs
printf '%s' "on"       | npx vercel@latest env add RUN_LIMITS production --force
npx vercel@latest deploy --prod --yes
```

A full journey (ads, discussions, prices) costs about $0.0165. When the daily cap is reached, new research tasks fail with a plain
reason ("Today's live research budget for this site is used up") and the rest of the app keeps working; nothing silently falls back
to recorded data. To go back: set `SCOUT_MODE` to `replay` and redeploy. Google Docs export stays off on the public site (it would
let any visitor create documents in the owner's Drive).

## Caps

Counters live in Postgres (`ai_usage`), so they hold across Vercel's many short-lived instances: one atomic upsert per counter,
a hashed IP (no raw addresses stored), row level security on with no policies (Supabase's public API cannot read it). If the
database is unreachable the limiter falls back to an in-memory cap (per instance) rather than going open. Over a cap the API
answers `429 budget_exceeded` and the app falls back to browser speech and the rule compiler.

Other limits: audio up to 1.5 MB, spoken replies up to 400 characters, understanding requests up to 600 characters, repeated
sentences are cached. Only `/v1/ai/transcribe`, `/speak`, `/understand` and `/capabilities` expose AI; there is no raw proxy.

## Privacy

Audio is sent to Sarvam for recognition and is not stored by Scout. Each browser gets a private random project id, so visitors
cannot see each other's investigations (there is no login yet; the id is the only boundary).

## Run it

Production builds from **https://github.com/harshsinha-12/scout** `main` (the GitHub account connected to this Vercel project). Canonical history stays on https://github.com/charan-rathore/scout. After a merge to canonical `main`, fast-forward the fork's `main` to that same commit. The steps and the no-force-push rule are in [AGENTS.md](../AGENTS.md).

The CLI deploy below is the fallback when a Git push cannot run, or when only an environment variable changed:

```bash
# redeploy (from the repo root, linked to the project)
npx vercel@latest deploy --prod --yes

# change a value (the value is read from stdin, so it never lands in shell history)
printf '%s' "200" | npx vercel@latest env add AI_DAILY_CALLS production --force
```

**Kill switch:** to stop AI spend immediately, remove `SARVAM_API_KEY` (`npx vercel@latest env rm SARVAM_API_KEY production`) and
redeploy; clients fall back to offline mode. Setting `AI_DAILY_CALLS=1` also works. Check credits in the Sarvam dashboard.

## Known limits

- Hobby plan: non-commercial use, and Vercel limits on function time and concurrency apply.
- The default `*.vercel.app` production URL is public; Vercel's deployment protection covers preview URLs.
- `SCOUT_MODE=replay` means no live research on the public link. Setting `SCOUT_MODE=live` and `TREG_TOKEN` enables it and spends Treg credits.
- Rotate the Sarvam and database credentials after the hackathon.
