# Scout

**Turn what you notice into what you know.**

A voice-first creative research workspace for Indian small businesses, independent creators and marketers. Notice an interesting advertisement, speak about it, investigate the evidence and change direction without restarting the research.

Built for **Scaler × Wispr Flow — Build for Bharat** (Livelihoods and small business).

[![CI](https://github.com/charan-rathore/scout/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/charan-rathore/scout/actions/workflows/ci.yml)

[Quick start](#quick-start) · [Demo](#try-the-voice-workflow) · [Architecture](#architecture) · [Verification](#verification) · [Contributing](CONTRIBUTING.md)

> Prototype status: the default is **replay mode with synthetic, labelled evidence**. The core workflow is implemented; real microphone accuracy, full live-provider coverage and end-to-end media alignment are not yet established. See [current status and backlog](plan.md).

## Quick start

Requires Docker with Docker Compose v2. No API keys or environment file are needed for the default replay demo.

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

Voice uses the browser's speech recognition and speech synthesis (Hindi or Indian English). Typing and dictating into the focused text field with Wispr Flow are alternatives. No Wispr developer API is required. Browser speech recognition may send audio to the browser vendor; Scout does not store that audio. Microphone access, network and installed speech voices vary by device.

[Full demo script and fallbacks](docs/demo.md).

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
pnpm demo:replay
```

For the media segmentation tests, in a Python virtual environment:

```bash
cd workers/media
python -m pip install -e ".[dev]"
python -m pytest
```

Full ASR additionally needs FFmpeg and the optional `[asr]` dependencies; model downloads and hardware requirements are separate.

### Optional integrations

Copy [.env.example](.env.example) to a private `.env` file only if you need integrations. Docker Compose reads it automatically; the API started directly does not, so export variables in your shell first.

| Configuration | Effect |
| --- | --- |
| `SCOUT_MODE=live` + `TREG_TOKEN` | Live research; charges and provider failures are possible. |
| `DATABASE_URL` | External Postgres; run the documented migration against a test database first. |
| `COMPOSIO_API_KEY` + `COMPOSIO_USER_ID` | Optional Google Docs delivery; Markdown fallback if unavailable. |

Never commit credentials. The default demo is not a production multi-tenant deployment: the API currently uses a project header and optional shared key, not verified per-user authentication. Do not expose it with private data or unrestricted paid credentials. See [provider and licence notes](docs/providers-and-licensing.md) and [security guidance](SECURITY.md).

## Verification

| Evidence | Scope |
| --- | --- |
| [Baseline CI run](https://github.com/charan-rathore/scout/actions/runs/46293550222) | Typecheck, Vitest, production web build, replay benchmark and Python segmentation tests on commit `331e4e0`. |
| Replay benchmark | 2 simulated provider calls for the price revision versus 3 for a full rerun; restore plans 0. This is synthetic, not measured live savings. |
| Scripted browser speech | Team run log reports 22 checks; tests replace recognition and synthesis, so they verify wiring, not real speech accuracy. |
| Live Treg | Team run log reports one Reddit call; live ads and marketplace-price coverage still need verification. |
| Media Fingerprint | Segmentation / CLI implemented; WhisperX on authorised real media and API indexing remain unverified. |

The Round 1 impact targets are hypotheses, not achieved results. For the commands, regression scenarios and remaining release gates, see [verification guide](docs/verification.md). The [Actions page](https://github.com/charan-rathore/scout/actions) is the source for current CI status.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md), [AGENTS.md](AGENTS.md) and [plan.md](plan.md). Claim one backlog item, work on a separate branch, attach reproducible verification and update the run log. Do not merge before the required checks and independent review pass.

Design and architecture: [design system](docs/design-system.md) · [decisions](docs/decisions.md) · [architecture](docs/architecture.md).

## Licence

[MIT](LICENSE). Third-party code, model weights and source media have separate terms; see [providers and licensing](docs/providers-and-licensing.md).
