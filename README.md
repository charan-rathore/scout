# Scout

**Turn what you notice into what you know.** Browse like a human. Research like an entire marketing team.

Scout is a voice-first research workspace for Indian small-business owners, creators and freelance marketers. You're watching a competitor's ad and something catches your eye. You say what you noticed, in English, Hindi or Hinglish, with Wispr Flow or the keyboard. Scout binds that to the moment you were watching, finds comparable ads and what customers actually say, and shows a source behind every finding. When you change your mind (*"Actually, only under ₹500, keep the customer research"*) it reuses what still holds and refreshes only what changed. Earlier versions stay one tap away.

Built for **Build for Bharat**, the Scaler × Wispr Flow hackathon.

> **Status:** working vertical slice in replay mode (recorded, clearly labelled data). Live research through Treg is implemented but not yet run with a real token. See [plan.md](plan.md) for exactly what is and isn't verified.

## Run it

```bash
pnpm install
pnpm dev                 # API :8787 (replay mode, local Postgres via PGlite) + web :5173
open http://localhost:5173            # landing page
open http://localhost:5173/app?demo=sunscreen   # the workspace with the sample ad
```

Requirements: Node 20+, pnpm 10. Optional: Python 3.10+ and FFmpeg for the media worker.

```bash
pnpm check               # typecheck + 49 tests + production build
pnpm demo:replay         # the demo journey in-process, with Benchmark D numbers
cd workers/media && python -m pytest
```

Live research: put a Treg token in `.env` (`SCOUT_MODE=live`, `TREG_TOKEN=…`). See [.env.example](.env.example).

## How it works

| Piece | What it does |
|---|---|
| **Intent compiler** | Turns what you said into a typed operation: create, revise, restore, export or *ask you a question*. Rules handle the demo grammar in English, Hindi and Hinglish; an optional model is held to every constraint you said out loud. |
| **Rewind** | Every instruction becomes an immutable revision. A dependency table decides which research a change invalidates; everything else is reused. Restoring creates a new revision with no new searches. Duplicate submissions, concurrent edits, cancelled runs and late results are all handled and tested. |
| **Research executor** | Bounded provider calls (count, cost, timeout, retries), deduped and cached, through [Treg](https://treg.to)'s catalogue: Meta ad library search, Reddit search and marketplace prices. |
| **Evidence** | Every finding keeps its URL, provider, call id, retrieval time and whether it came from a live call or replay. Four kinds that are never blurred: observation, customer said, inferred, hypothesis. |
| **Media Fingerprint** | Python worker: FFmpeg → WhisperX word alignment → labelled segments (hook, product, demo, offer) with exact seconds. Index once, query many times. |
| **Exports** | Source-linked creative brief (Markdown, or Google Docs via Composio) and an Obsidian vault with a JSON Canvas research map. |

Architecture and trust boundaries: [docs/architecture.md](docs/architecture.md) · Design system: [docs/design-system.md](docs/design-system.md) · Providers and licences: [docs/providers-and-licensing.md](docs/providers-and-licensing.md) · Demo script: [docs/demo.md](docs/demo.md)

## Numbers we can stand behind (so far)

From `pnpm demo:replay` on the **synthetic** fixture: a spoken revision made **2** provider calls where starting over with the same scope makes **3**. Restoring the first revision made **0**. These are recorded-data results that the test suite checks on every change. Live numbers and user-study results will be added when they exist. The Round 1 impact targets are hypotheses, not results.

## Working on Scout

Humans and coding agents share one plan: read [plan.md](plan.md) and [AGENTS.md](AGENTS.md) before starting. Claim a backlog item, branch, test, update the run log.

## Licence

MIT. Third-party licences: [docs/providers-and-licensing.md](docs/providers-and-licensing.md).
