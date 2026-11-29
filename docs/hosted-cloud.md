# The hosted Scout cloud

A public Scout deployment that holds the Sarvam key server-side, so a keyless `docker compose up` (or any client) still gets
Sarvam speech and understanding. It is also a live link to try the product.

- **URL:** https://scout-cloud.vercel.app (Vercel project `scout-cloud`, account `harshsinha-12`, Hobby plan).
- **What runs:** Charan's Vercel Build Output (`scripts/vercel-build.mjs`): the web app as static files and the Fastify API as one
  Node function at `/v1/*`. `GET /v1/health` says `store: postgres`; `GET /v1/ai/capabilities` says which AI tier is live.
- **Research is replay:** `SCOUT_MODE=replay`, so the public link shows clearly labelled recorded sample data and cannot spend
  the Treg balance. Only the AI calls cost money.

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
