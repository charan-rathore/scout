# Scout

**Turn what you notice into what you know.**

A voice-first creative research workspace for Indian small businesses, independent creators and marketers. Notice an interesting advertisement, speak about it, investigate the evidence and change direction without restarting the research.

Built for **Scaler × Wispr Flow — Build for Bharat** (Livelihoods and small business).

[![CI](https://github.com/charan-rathore/scout/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/charan-rathore/scout/actions/workflows/ci.yml)

[Quick start](#quick-start) · [Demo](#try-the-voice-workflow) · [Architecture](#architecture) · [Verification](#verification) · [Contributing](CONTRIBUTING.md)

> Prototype status: the default is **replay mode with synthetic, labelled evidence**. The core workflow is implemented; real microphone accuracy, full live-provider coverage and end-to-end media alignment are not yet established. The public site and `evals/fixtures/captured-sunscreen.json` replay **real Treg responses recorded on 2026-11-30** (Meta ads, Reddit posts, Amazon.in prices), still labelled as replay; a keyless local run uses the invented sample. See [current status and backlog](plan.md).

## Start here

| I want to… | Where to go |
|---|---|
| Try Scout | [Current demo](https://scout-cloud.vercel.app/) or the local quick start below |
| Understand the architecture | [Architecture](docs/architecture.md) and [engineering decisions](docs/decisions.md) |
| Contribute a change | [AGENTS.md](AGENTS.md), [CONTRIBUTING.md](CONTRIBUTING.md), [living plan](plan.md) |
| Run or migrate hosting | [Hosted cloud](docs/hosted-cloud.md), [shared deployment migration](docs/shared-deployment.md) |
| Evaluate voice and research | [Verification](docs/verification.md), [voice research and adoption](docs/voice-research.md) |
| Record a demo | [Demo script](docs/demo.md) and [handoff](docs/handoff.md) |

## Why Scout

A small business owner notices a competitor's creative, speaks an observation, and gets source-linked research. When the owner changes the price limit or market, Rewind preserves compatible evidence instead of starting over. A creative brief or storyboard turns that research into a concrete next step. The paid-value hypothesis is recurring research effort saved, not guaranteed advertising performance.

## Quick start

Requires Docker with Docker Compose v2. No API keys or environment file are needed for the default replay demo. The default compose configuration can use the hosted AI gateway; for a local replay run without that gateway, use `SCOUT_AI_GATEWAY_URL= docker compose up --build`. Browser speech may still use the browser vendor's online service.

```bash
git clone https://github.com/charan-rathore/scout.git
cd scout
docker compose up --build
```

Open [the sunscreen demo](http://localhost:8080/app?demo=sunscreen) in Chrome or Edge. Wait for the API to become healthy. The database persists in a Docker volume. Stop the stack with `docker compose down`; do not add `-v` unless you intentionally want to delete its stored data.

## Try the voice workflow

1. Open the demo and allow microphone access. The sample advertisement context is preselected.
2. Tap **Tap and speak**: “Yeh opening interesting hai. Find similar Indian sunscreen ads and check whether customers actually complain about white cast.”
3. Inspect the evidence cards and listen to Scout's summary. Replay evidence is explicitly labelled and synthetic links are not real sources.
4. Say “Actually, focus on products below ₹500, but keep the earlier customer research.” Or, in Hindi: “असल में पाँच सौ रुपये से कम वाले प्रोडक्ट दिखाओ, कस्टमर रिसर्च रहने दो”.
5. Inspect the changes, then say “Go back to the original” to restore an earlier revision. Make a brief or export the knowledge as an Obsidian vault.

Voice runs through the AI ladder described under [AI](#ai): with a Sarvam key or the Scout cloud the browser records a clip and Sarvam transcribes it (any browser, including phones); otherwise it uses the browser's own speech recognition and synthesis (Hindi or Indian English). Typing and dictating into the focused text field with Wispr Flow are alternatives. No Wispr developer API is required. Browser speech recognition may send audio to the browser vendor; Scout does not store that audio. Microphone access, network and installed speech voices vary by device.

[Full demo script and fallbacks](docs/demo.md).

## AI

Scout is AI-native and still starts with no keys. Each AI feature is served from the first tier that works:

| Tier | When | Serves |
|---|---|---|
| **Own key** | `SARVAM_API_KEY` is set | Saaras v4 speech to text, Bulbul v3 speech, Sarvam-105B understanding, called directly |
| **Scout cloud** | no key, `SCOUT_AI_GATEWAY_URL` set | the same calls, forwarded to a hosted Scout API that holds the keys (rate-limited, audio not stored) |
| **Offline** | neither, or both unreachable | browser speech, the rule compiler, recorded replay data |

A badge next to the mic shows the live tier (*AI · Sarvam*, *AI · Scout cloud*, *Offline mode*). A failing tier is skipped for 30 seconds and the next one takes over, so nothing breaks mid-demo. Server speech works in any browser, including phones; browser speech needs Chrome or Edge.

`docker compose up` points a keyless install at the hosted Scout cloud by default (the badge reads *AI · Scout cloud*; audio is sent there, rate-limited and not stored). To disable the hosted AI gateway, run `SCOUT_AI_GATEWAY_URL= docker compose up`; browser speech may still use its vendor's online service. Or use your own key: `SARVAM_API_KEY=… docker compose up --build`. How the cloud is run: [docs/hosted-cloud.md](docs/hosted-cloud.md).

## Voice

| | |
|---|---|
| **Speech in** | With AI available: Sarvam Saaras v4 on a recorded clip (stops when you stop speaking, live level meter; works on any browser). Otherwise the browser's SpeechRecognition (Chrome/Edge) with live transcript. Hindi (`hi-IN`) or Indian English (`en-IN`) switch; optional *send when I stop*. |
| **Hindi understanding** | Devanagari is normalised before parsing: Hindi digits and number words (*पाँच सौ* = 500, *डेढ़ हज़ार* = 1500), *से कम* (under) vs *कम से कम* (at least), and the verb *दो* (give) is never read as the number two. Known gap: brand names in Devanagari are not transliterated yet. |
| **Speech out** | Bulbul v3 (Sarvam) audio when AI is available, otherwise the device voice via speechSynthesis. It reads a short summary (counts, what was reused), speaks clarifying questions and options, and says out loud when data is recorded replay. Toggle off any time. |
| **When voice fails** | Blocked mic, nothing heard, offline, or an unsupported browser each show a plain message; typing and Wispr Flow still work. |
| **Privacy** | Scout stores no audio. With server speech the clip goes to Sarvam (directly, or through the Scout cloud, which does not keep it); with browser speech, Chrome streams audio to the browser vendor's speech service. |

## Phone

Scout can take a phone call: a Bolna voice agent (Sarvam speech, Sarvam-105B) talks to the caller and calls `POST /v1/phone/ask` mid-call. Sessions are signed per call, there is no public "create session" endpoint, and the call script is a dry run that refuses to dial between 22:00 and 08:00 IST. Setup and safety: [docs/phone.md](docs/phone.md).

## Architecture

```mermaid
flowchart LR
    UI["Web workspace / voice input"] --> API["Fastify API"]
    API --> C["Intent compiler"]
    C --> R["Rewind"]
    R <--> DB[("Postgres / PGlite")]
    R --> E["Research executor"]
    E --> P["Replay fixtures / Treg"]
    E --> R
    R --> UI
    R --> X["Brief / Obsidian / Google Docs"]
    M["Offline media worker"] --> F["Fingerprint JSON"]
```

| Component | Responsibility |
| --- | --- |
| Intent compiler | Convert spoken or typed instructions into validated create, revise, restore or export operations; ask for clarification when needed. |
| Rewind | Immutable revision history, scope-dependent research reuse and stale-result protection. |
| Research executor | Bounded provider calls, deduplication, cache and provenance. |
| Media Fingerprint | Offline FFmpeg / WhisperX pipeline and timestamped segmentation; the API integration is not yet implemented. |
| Exports | Source-linked Markdown and Obsidian vault; optional Google Docs integration. |

The compiler proposes operations; deterministic code owns state. See [architecture and trust boundaries](docs/architecture.md).

## Repository map

| Path | Purpose |
| --- | --- |
| [apps/web](apps/web) | Vite / React interface, browser voice, research canvas |
| [apps/api](apps/api) | Fastify routes, database bootstrap and exports |
| [packages/contracts](packages/contracts) | Shared Zod schemas and types |
| [packages/compiler](packages/compiler) | Intent rules, speech normalisation and model guard |
| [packages/rewind](packages/rewind) | Revision state, dependency planning and SQL store |
| [packages/research](packages/research) | Provider adapters, executor, evidence and synthesis |
| [packages/exports](packages/exports) | Brief and portable vault formats |
| [workers/media](workers/media) | Offline Python media processing and segmentation tests |
| [supabase/migrations](supabase/migrations) | Database schema and RLS migrations |
| [evals](evals), [scripts](scripts) | Intent cases, replay benchmark and browser smoke test |
| [docs](docs), [plan.md](plan.md) | Architecture, decisions, status, ownership and run log |

## Development

Node.js 20+ (CI uses 22), pnpm 10 (pinned in package.json), and Python 3.10+ for the optional media worker.

```bash
pnpm install --frozen-lockfile
pnpm dev
```

Open [localhost:5173](http://localhost:5173/app?demo=sunscreen). The API runs at port 8787.

```bash
pnpm check
pnpm demo:replay                                          # invented sample
pnpm demo:replay evals/fixtures/captured-sunscreen.json   # real recorded data: revision 2 calls vs 3 from scratch, restore 0
```

For the media segmentation tests, in a Python virtual environment:

```bash
cd workers/media
python -m pip install -e ".[dev]"
python -m pytest
```

Full ASR additionally needs FFmpeg and the optional `[asr]` dependencies; model downloads and hardware requirements are separate.

### Environment variables and API keys

**No API key is required to run the core replay demo.** The Docker Compose file defaults to the team's hosted AI gateway; to run without relying on that gateway, use:

```bash
SCOUT_AI_GATEWAY_URL= docker compose up --build
curl -fsS http://localhost:8080/v1/health
```

Browser speech recognition may still depend on the browser's online speech service. Copy [`.env.example`](.env.example) to a private `.env` only if enabling integrations. Do not commit actual keys. The following table lists the feature-level credentials and runtime settings; the linked example documents individual tuning knobs.

| Feature | Environment variables | Required for core replay? |
| --- | --- | --- |
| Research mode / [Treg](https://treg.to/) | `SCOUT_MODE`, `TREG_TOKEN`, `TREG_BASE_URL` | No; live mode requires a token |
| [Sarvam](https://docs.sarvam.ai/) speech and intent | `SARVAM_API_KEY`, `SARVAM_STT_MODE` | No; browser speech and rules are available |
| Shared speech gateway | `SCOUT_AI_GATEWAY_URL` | No; explicitly empty disables the gateway in Compose |
| [Wispr Flow](https://wisprflow.ai/) | No server key; dictate into the focused Scout input with the installed Flow client | No; supported voice input path |
| Persistence / [Supabase](https://supabase.com/) | `DATABASE_URL`, `DATABASE_POOL_MAX`, `DATABASE_SSL`, `DATABASE_CA_CERT`, `PGLITE_DIR` | No; local Compose uses PGlite |
| Google sign-in | `SCOUT_AUTH_ORIGIN`, `SUPABASE_AUTH_URL`, `SUPABASE_AUTH_PUBLISHABLE_KEY` | No; configure together; see [accounts](docs/accounts.md) |
| [Composio](https://composio.dev/) Google Docs | `COMPOSIO_API_KEY`, `COMPOSIO_USER_ID`, `COMPOSIO_BASE_URL` | No; Markdown/Obsidian export works without it |
| [Bolna](https://www.bolna.ai/) phone / onboarding | `PHONE_SESSION_SECRET`, `BOLNA_API_KEY`, `BOLNA_AGENT_ID` (setup script), `BOLNA_ONBOARDING_AGENT_ID`, `BOLNA_WEBHOOK_SECRET` | No; phone demo requires separate setup; see [phone](docs/phone.md) |
| Storyboard images | `SCOUT_STORYBOARD_IMAGES`, `GEMINI_API_KEY`, `GEMINI_IMAGE_DAILY_CAP_MICRO_USD` | No; opt-in paid generation |
| Private R2 storage | `CLOUDFLARE_S3_ENDPOINT`, `CLOUDFLARE_ACCESS_KEY`, `CLOUDFLARE_SECRET_ACCESS_KEY`, `CLOUDFLARE_R2_BUCKET` | No; see [render setup](docs/render.md) |
| Reel generation | `RENDER_PER_PROJECT_PER_DAY`, `RENDER_PER_DAY`, `SCOUT_BUNDLE_FFMPEG` (Vercel build), `FFMPEG_BIN` (local) | No; requires appropriate media, storage and FFmpeg |
| Public runtime safety | `SCOUT_API_KEY`, `ALLOWED_ORIGINS`, `AI_GATEWAY_LIMITS`, `RUN_LIMITS`, `LIVE_DAILY_COST_MICRO_USD`, `TRUST_PROXY` and per-run/rate limits in `.env.example` | No for private replay; configure before exposing paid APIs |

The default [Docker Compose file](docker-compose.yml) forwards the core research, speech, database and Docs settings. Advanced auth, image, phone and render settings are for the directly started API or hosted deployment; merely adding them to a Compose `.env` does not forward them into the API container. For those optional features follow their respective runbooks. For direct development, export the required variables in the shell before starting the server. For Vercel use project environment settings; use the transaction pooler for runtime and the session pooler for migrations.

The hosted public demo is not a proof of production tenant isolation. Keep paid services bounded and private data out of anonymous demonstrations. See [provider and licence notes](docs/providers-and-licensing.md) and [security guidance](SECURITY.md).

## Verification

Read the [current Actions runs](https://github.com/charan-rathore/scout/actions) and [living plan](plan.md) before quoting test counts. Historical results below are scoped to their original commits; they are not claims about the current deployment.

| Evidence | Scope |
| --- | --- |
| [Round 2 baseline CI](https://github.com/charan-rathore/scout/actions/runs/46412525914) | 402 Vitest tests across 41 files, Python, typecheck/build and packaged Chromium smoke passed at `7bbe000`; not a real-microphone or live-provider test. |
| [Baseline CI run](https://github.com/charan-rathore/scout/actions/runs/46293550222) | Typecheck, Vitest, production web build, replay benchmark and Python segmentation tests on commit `331e4e0`. |
| Replay benchmark | 2 simulated provider calls for the price revision versus 3 for a full rerun; restore plans 0. This is synthetic, not measured live savings. |
| Scripted browser speech | Team run log reports 22 checks; tests replace recognition and synthesis, so they verify wiring, not real speech accuracy. |
| Live Treg | The team recorded real Meta, Reddit and Amazon.in responses on 30 November; see PROV-01/03 in [plan.md](plan.md). Browser live journey remains a separate check. |
| Media Fingerprint | Segmentation / CLI implemented; WhisperX on authorised real media and API indexing remain unverified. |

The Round 1 impact targets are hypotheses, not achieved results. For the commands, regression scenarios and remaining release gates, see [verification guide](docs/verification.md). The [Actions page](https://github.com/charan-rathore/scout/actions) is the source for current CI status.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md), [AGENTS.md](AGENTS.md) and [plan.md](plan.md). Claim one backlog item, work on a separate branch, attach reproducible verification and update the run log. Do not merge before the required checks and independent review pass.

Design and architecture: [design system](docs/design-system.md) · [decisions](docs/decisions.md) · [architecture](docs/architecture.md).

## Licence

[MIT](LICENSE). Third-party code, model weights and source media have separate terms; see [providers and licensing](docs/providers-and-licensing.md).
