# Scout

**Turn what you notice into what you know.** Browse like a human. Research like an entire marketing team.

Scout is a voice-first research workspace for Indian small-business owners, creators and freelance marketers. You're watching a competitor's ad and something catches your eye. **Tap the mic and say what you noticed, in Hindi, English or Hinglish.** Scout binds that to the moment you were watching, finds comparable ads and what customers actually say, shows a source behind every finding, and **reads the result back to you**. When you change your mind (*"Actually, only under ₹500, keep the customer research"*) it reuses what still holds and refreshes only what changed. *"Go back to the original"* restores an earlier version with no new searches. You can speak every step; typing and Wispr Flow dictation also work.

Built for **Build for Bharat**, the Scaler × Wispr Flow hackathon. Round 2 theme: **Livelihoods and small business**.

> **Status:** a working prototype of one flow, in replay mode by default (recorded, clearly labelled sample data). Voice input, Hindi understanding and spoken replies are verified with scripted speech in Chrome; they have not yet been tested with a human voice on a real microphone. Live research through Treg is verified for one endpoint (Reddit). See [plan.md](plan.md) for exactly what is and isn't verified.

## Run it (judges: this is the path)

```bash
docker compose up --build      # no .env, no keys needed
open http://localhost:8080/app?demo=sunscreen
```

Use **Chrome or Edge** (the microphone needs the browser's speech recognition; `localhost` counts as a secure origin). Allow the microphone, tap **Tap and speak**, and say, for example:

> *"Yeh opening interesting hai. Find similar Indian sunscreen ads and check whether customers actually complain about white cast."*

Then tap the mic again and say *"Actually, focus on products below ₹500, but keep the earlier customer research."* In Hindi: *"असल में पाँच सौ रुपये से कम वाले प्रोडक्ट दिखाओ, कस्टमर रिसर्च रहने दो"*. No microphone? Type the same sentences into the box.

It starts in **replay mode** on a local database kept in a Docker volume, and says so on screen and out loud. A feature that needs a key (live research, Google Docs) shows that it is not configured instead of failing. [.env.example](.env.example) lists every variable. The app is on port **8080** (`ports: - "8080:80"` in [docker-compose.yml](docker-compose.yml)); change the left number to use another port.

### Develop without Docker

```bash
pnpm install
pnpm dev                 # API :8787 (replay mode, local Postgres via PGlite) + web :5173
open http://localhost:5173/app?demo=sunscreen
```

Requirements: Node 20+, pnpm 10. Optional: Python 3.10+ and FFmpeg for the media worker.

```bash
pnpm check               # typecheck + 80 tests + production build
pnpm demo:replay         # the demo journey in-process, with Benchmark D numbers
cd workers/media && python -m pytest
python3 scripts/e2e-voice.py    # Chrome check of the voice journey with scripted speech (needs `pip install playwright`; stack on :8080)
```

Live research: put a Treg token in `.env` (`SCOUT_MODE=live`, `TREG_TOKEN=…`). The API does not read `.env` files by itself; export the variables (`set -a; . ./.env; set +a`) or pass them through Docker Compose, which reads `.env` automatically.

## Hosted on Vercel, and where the keys go

One Vercel project serves both halves: the web app as static files and the API as one Node function at `/v1/*` ([scripts/vercel-build.mjs](scripts/vercel-build.mjs), Build Output API v3). Every push to a branch gets a preview URL; `main` is production.

**The vault is Vercel's encrypted environment variables.** Keys never go in git, chat, issues or PR text. To add or rotate one:

1. Open the project on Vercel → **Settings → Environment Variables**.
2. Add the key by its exact name below, choose **Sensitive**, tick Production and Preview.
3. Redeploy (Deployments → ⋯ → Redeploy). Check `GET /v1/health`: `integrations` shows `true` for each key it can see. It never shows a value.

| Name | What it turns on | Without it |
|---|---|---|
| `DATABASE_URL` | Supabase Postgres (Session pooler URI, port 5432). Investigations survive restarts and are shared across function instances. Run `pnpm db:migrate` once against it. | In-memory store, labelled *ephemeral* in health. Fine for a quick look, not for a demo. |
| `TREG_TOKEN` + `SCOUT_MODE=live` | Real searches through Treg. | Recorded replay data, labelled on every screen. |
| `COMPOSIO_API_KEY` + `COMPOSIO_USER_ID` | Brief goes straight to Google Docs. | Markdown download. |
| `SARVAM_API_KEY` | Reserved: server-side Hindi/Hinglish speech (backlog). | Browser speech recognition. |
| `OPENAI_API_KEY` | Reserved: model intent compiler behind the rule guard (backlog). | Rules-only compiler. |
| `BOLNA_API_KEY` | Reserved: voice-agent follow-up calls (backlog). | Feature hidden. |
| `SCOUT_API_KEY` | Optional shared secret on every `/v1` call. | Open demo API, scoped by project header. |
| `DATABASE_SSL`, `DATABASE_CA_CERT` | TLS mode and CA for Postgres. | `auto`: TLS for any non-local host. |

Build locally exactly as Vercel does: `node scripts/vercel-build.mjs` → `.vercel/output/`.

## Voice

| | |
|---|---|
| **Speech in** | The browser's SpeechRecognition (Chrome/Edge) with a Hindi (`hi-IN`) or Indian English (`en-IN`) switch. Live transcript while you speak; optional *send when I stop*. No API key. |
| **Hindi understanding** | Devanagari is normalised before parsing: Hindi digits and number words (*पाँच सौ* = 500, *डेढ़ हज़ार* = 1500), *से कम* (under) vs *कम से कम* (at least), and the verb *दो* (give) is never read as the number two. Known gap: brand names in Devanagari are not transliterated yet. |
| **Speech out** | speechSynthesis reads a short summary (counts, what was reused), speaks clarifying questions and options, and says out loud when data is recorded replay. Toggle off any time. |
| **When voice fails** | Blocked mic, nothing heard, offline, or an unsupported browser each show a plain message; typing and Wispr Flow still work. |
| **Privacy** | Scout stores no audio. Chrome's recogniser streams audio to the browser vendor's speech service; a server-side or on-device option is on the roadmap. |

## Understanding what you said

| Piece | What it does |
|---|---|
| **Intent compiler** | Turns what you said into a typed operation: create, revise, restore, export or *ask you a question*. Rules handle the demo grammar in English, Hindi (Devanagari) and Hinglish; an optional model is held to every constraint you said out loud. |
## How it works

| Piece | What it does |
|---|---|
| **Rewind** | Every instruction becomes an immutable revision. A dependency table decides which research a change invalidates; everything else is reused. Restoring creates a new revision with no new searches. Duplicate submissions, concurrent edits, cancelled runs and late results are all handled and tested. |
| **Research executor** | Bounded provider calls (count, cost, timeout, retries), deduped and cached, through [Treg](https://treg.to)'s catalogue: Meta ad library search, Reddit search and marketplace prices. |
| **Evidence** | Every finding keeps its URL, provider, call id, retrieval time and whether it came from a live call or replay. Four kinds that are never blurred: observation, customer said, inferred, hypothesis. |
| **Media Fingerprint** | Python worker: FFmpeg → WhisperX word alignment → labelled segments (hook, product, demo, offer) with exact seconds. Index once, query many times. |
| **Exports** | Source-linked creative brief (Markdown, or Google Docs via Composio) and an Obsidian vault with a JSON Canvas research map. |

Architecture and trust boundaries: [docs/architecture.md](docs/architecture.md) · Design system: [docs/design-system.md](docs/design-system.md) · Providers and licences: [docs/providers-and-licensing.md](docs/providers-and-licensing.md) · Demo script: [docs/demo.md](docs/demo.md) · Research behind it: [docs/research.md](docs/research.md)

## Numbers we can stand behind (so far)

From `pnpm demo:replay` on the **synthetic** fixture: a spoken revision made **2** provider calls where starting over with the same scope makes **3**. Restoring the first revision made **0**. These are recorded-data results that the test suite checks on every change. Also measured: one live Reddit search through Treg cost $0.0019; 93 automated tests pass; a 22-check Chrome test with scripted Hindi and English speech passes against the Docker stack. Not measured yet: speech-recognition accuracy on real Hinglish, live latency for all three providers, user-study results. The Round 1 impact targets are hypotheses, not results.

## Working on Scout

Humans and coding agents share one plan: read [plan.md](plan.md) and [AGENTS.md](AGENTS.md) before starting. Claim a backlog item, branch, test, update the run log.

## Licence

MIT. Third-party licences: [docs/providers-and-licensing.md](docs/providers-and-licensing.md).
