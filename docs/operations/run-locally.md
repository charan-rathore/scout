# Run Scout yourself

Everything you need to run Scout on your own machine: Docker with no keys, optional provider keys, development, and how the code is laid out. For what Scout is and why, start with the [README](../../README.md).

## Run it with Docker

You need Docker with Compose v2. No API keys and no `.env` file.

```bash
git clone https://github.com/charan-rathore/scout.git
cd scout
docker compose up --build
```

Open [localhost:8080](http://localhost:8080) in Chrome or Edge once the API reports healthy (the first build takes a few minutes). A Docker run has no accounts, so **Sign in** and **Research it** go straight into the app. Stop with `docker compose down`; your data stays in the `scout-data` volume unless you add `-v`.

Then try the journey with sample data:

1. **Business profile** → **Use sample business** → confirm it.
2. **Research** → pick the sample, then **Investigate** (or tap the mic and say what caught your eye).
3. Say *"Actually, only under ₹500, keep the customer research."* Only the changed search runs again.
4. Say *"Go back to the original"*, open a source card, then **Make the brief** for Markdown or an Obsidian vault.
5. **Open storyboard** from your research.

### What works with no keys

| Feature | In a keyless Docker run |
| --- | --- |
| Research (ads, customer posts, prices) | Recorded sample data, labelled **Replay** on every card |
| Voice and understanding | Sarvam through the team's hosted Scout server, with per-visitor and daily caps. If it is unreachable, the app says **Offline mode** and uses browser speech and built-in rules |
| Business profile and storyboard | A labelled sample business; the hosted server's AI fills the profile and writes the storyboard |
| Onboarding interview | A labelled sample interview. No calls are placed |
| Brief export | Markdown and Obsidian vault |
| Storyboard images, real calls, Google sign-in | Off; their buttons don't appear |
| Video | Off (needs FFmpeg and R2, which the image doesn't include). Try it on the [hosted site](https://scout-cloud.vercel.app) |

Fully offline, without the hosted server: `SCOUT_AI_GATEWAY_URL= docker compose up --build`.

### Adding your own keys

Create `.env` next to `docker-compose.yml` (git-ignored; never commit it), add only what you want, and restart with `docker compose up -d`.

| Feature | Put in `.env` | Where to get it |
| --- | --- | --- |
| Your own speech and understanding | `SARVAM_API_KEY=` | [Sarvam](https://dashboard.sarvam.ai/) |
| Live research | `SCOUT_MODE=live`<br>`TREG_TOKEN=` | [Treg](https://treg.to/) |
| Storyboard images | `SCOUT_STORYBOARD_IMAGES=on`<br>`GEMINI_API_KEY=` | [Google AI Studio](https://aistudio.google.com/apikey) |
| Brief to Google Docs | `COMPOSIO_API_KEY=`<br>`COMPOSIO_USER_ID=` | [Composio](https://composio.dev/) (only while Google sign-in is off) |
| Google sign-in | `SCOUT_AUTH_ORIGIN=http://localhost:8080`<br>`SUPABASE_AUTH_URL=`<br>`SUPABASE_AUTH_PUBLISHABLE_KEY=` | Your own [Supabase](https://supabase.com/) project ([accounts](accounts.md)) |
| Real 3-minute interview | `BOLNA_API_KEY=`<br>`BOLNA_ONBOARDING_AGENT_ID=` | [Bolna](https://platform.bolna.ai/); needs Google sign-in ([phone](../voice/phone.md)) |

Check what is on:

```bash
curl -fsS http://localhost:8080/v1/health            # "mode": "live" or "replay"
curl -fsS http://localhost:8080/v1/ai/capabilities   # which tier serves speech and understanding
```

A wrong key doesn't stop the app; the feature that uses it reports an error. A half-finished setting (for example `SCOUT_MODE=live` without `TREG_TOKEN`) stops the API at startup on purpose, with a message: read it with `docker compose logs api`.

<details>
<summary>Every environment variable</summary>

| Feature | Variables | Needed for the replay demo? |
| --- | --- | --- |
| Research / Treg | `SCOUT_MODE`, `TREG_TOKEN`, `TREG_BASE_URL` | No |
| Sarvam speech and intent | `SARVAM_API_KEY`, `SARVAM_STT_MODE` | No |
| Hosted speech gateway | `SCOUT_AI_GATEWAY_URL` | No; empty disables it |
| Wispr Flow | none: dictate into the focused input | No |
| Database | `DATABASE_URL`, `DATABASE_POOL_MAX`, `DATABASE_SSL`, `DATABASE_CA_CERT`, `PGLITE_DIR` | No; Compose uses PGlite |
| Google sign-in | `SCOUT_AUTH_ORIGIN`, `SUPABASE_AUTH_URL`, `SUPABASE_AUTH_PUBLISHABLE_KEY` | No |
| Google Docs | `COMPOSIO_API_KEY`, `COMPOSIO_USER_ID`, `COMPOSIO_BASE_URL` | No |
| Bolna phone and interview | `PHONE_SESSION_SECRET`, `BOLNA_API_KEY`, `BOLNA_AGENT_ID`, `BOLNA_ONBOARDING_AGENT_ID`, `BOLNA_WEBHOOK_SECRET`, `BOLNA_FROM_NUMBER` | No |
| Storyboard images | `SCOUT_STORYBOARD_IMAGES`, `GEMINI_API_KEY`, `GEMINI_IMAGE_DAILY_CAP_MICRO_USD` | No |
| Private storage (R2) | `CLOUDFLARE_S3_ENDPOINT`, `CLOUDFLARE_ACCESS_KEY`, `CLOUDFLARE_SECRET_ACCESS_KEY`, `CLOUDFLARE_R2_BUCKET` | No |
| Reels | `RENDER_PER_PROJECT_PER_DAY`, `RENDER_PER_DAY`, `SCOUT_BUNDLE_FFMPEG`, `FFMPEG_BIN`, `SCOUT_VIDEO_CLIPS`, `SCOUT_REEL_MUSIC` | No |
| Public-site safety | `SCOUT_API_KEY`, `ALLOWED_ORIGINS`, `AI_GATEWAY_LIMITS`, `RUN_LIMITS`, `LIVE_DAILY_COST_MICRO_USD`, `TRUST_PROXY` | No |

Compose forwards research, speech, database, Docs, image, sign-in and interview settings. Video, phone research calls and public-site limits apply to a directly started API or the hosted deployment. See [`.env.example`](../../.env.example), [provider and licence notes](providers-and-licensing.md) and [SECURITY.md](../../.github/SECURITY.md).

</details>

## Development

Node.js 20+ (CI uses 22), pnpm 10, and Python 3.10+ for the optional media worker.

```bash
pnpm install --frozen-lockfile
pnpm dev          # web on localhost:5173/app, API on 8787
pnpm check        # typecheck, tests, production build
```

Media worker tests: `cd workers/media && python -m pip install -e ".[dev]" && python -m pytest`.

## Repository map

| Path | What lives there |
| :--- | :--- |
| [apps/web](../../apps/web) | Vite/React: landing, onboarding, research workspace, storyboards |
| [apps/api](../../apps/api) | Fastify: routes, auth, integrations (Treg, Sarvam, Bolna, Gemini, Composio), rendering |
| [packages/contracts](../../packages/contracts) | Zod contracts shared by web and API |
| [packages/compiler](../../packages/compiler) | Speech normalisation, intent rules, model guard |
| [packages/rewind](../../packages/rewind) | Revisions, dependency planning, applicability, storage |
| [packages/research](../../packages/research) | Provider adapters, cache, executor, synthesis |
| [packages/onboarding](../../packages/onboarding) | Business profile from a link, quote verification |
| [packages/creative](../../packages/creative) | Grounded storyboard, media and reel planning |
| [packages/exports](../../packages/exports) | Briefs, spoken summaries, Obsidian |
| [workers/media](../../workers/media) | Offline FFmpeg/WhisperX processing |
| [supabase/migrations](../../supabase/migrations) | Schema and access policies |
| [evals](../../evals), [scripts](../../scripts) | Fixtures, replay evals, render and deck tooling |
| [docs](../README.md), [plan.md](../../plan.md) | Runbooks and the living plan |


## Tests and evals

Internal regression and replay results, not market or customer benchmarks.

| Scenario (recorded replay fixture) | Provider calls |
| :
