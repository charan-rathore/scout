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

## AI

Scout is AI-native and still starts with no keys. Each AI feature is served from the first tier that works:

| Tier | When | Serves |
|---|---|---|
| **Own key** | `SARVAM_API_KEY` is set | Saaras v4 speech to text, Bulbul v3 speech, Sarvam-105B understanding, called directly |
| **Scout cloud** | no key, `SCOUT_AI_GATEWAY_URL` set | the same calls, forwarded to a hosted Scout API that holds the keys (rate-limited, audio not stored) |
| **Offline** | neither, or both unreachable | browser speech, the rule compiler, recorded replay data |

A badge next to the mic shows the live tier (*AI · Sarvam*, *AI · Scout cloud*, *Offline mode*). A failing tier is skipped for 30 seconds and the next one takes over, so nothing breaks mid-demo. Server speech works in any browser, including phones; browser speech needs Chrome or Edge.

Try it with a key: `SARVAM_API_KEY=… docker compose up --build`.

## Phone

Scout can take a phone call: a Bolna voice agent (Sarvam speech, Sarvam-105B) talks to the caller and calls `POST /v1/phone/ask` mid-call. Sessions are signed per call, there is no public "create session" endpoint, and the call script is a dry run that refuses to dial between 22:00 and 08:00 IST. Setup and safety: [docs/phone.md](docs/phone.md).

## Voice

| | |
|---|---|
| **Speech in** | With AI available: Sarvam Saaras v4 on a recorded clip (stops when you stop speaking, live level meter; works on any browser). Otherwise the browser's SpeechRecognition (Chrome/Edge) with live transcript. Hindi (`hi-IN`) or Indian English (`en-IN`) switch; optional *send when I stop*. |
| **Hindi understanding** | Devanagari is normalised before parsing: Hindi digits and number words (*पाँच सौ* = 500, *डेढ़ हज़ार* = 1500), *से कम* (under) vs *कम से कम* (at least), and the verb *दो* (give) is never read as the number two. Known gap: brand names in Devanagari are not transliterated yet. |
| **Speech out** | Bulbul v3 (Sarvam) audio when AI is available, otherwise the device voice via speechSynthesis. It reads a short summary (counts, what was reused), speaks clarifying questions and options, and says out loud when data is recorded replay. Toggle off any time. |
| **When voice fails** | Blocked mic, nothing heard, offline, or an unsupported browser each show a plain message; typing and Wispr Flow still work. |
| **Privacy** | Scout stores no audio. With server speech the clip goes to Sarvam (directly, or through the Scout cloud, which does not keep it); with browser speech, Chrome streams audio to the browser vendor's speech service. |

## How it works

| Piece | What it does |
|---|---|
| **AI understanding** | A language model (Sarvam-105B) turns what you said into a typed operation: create, revise, restore, export or *ask you a question* (in your language). **The model proposes; the rules verify**: every price, brand, exclusion, "keep" and revision number you said out loud is put back if the model drops it, and restore/export/conflicts are decided by the rules. With no AI available the rule compiler (English, Hindi, Hinglish) runs alone. |
## How it works

| Piece | What it does |
|---|---|
| **Rewind** | Every instruction becomes an immutable revision. A dependency table decides which research a change invalidates; everything else is reused. Restoring creates a new revision with no new searches. Duplicate submissions, concurrent edits, cancelled runs and late results are all handled and tested. |
| **Research executor** | Bounded provider calls (count, cost, timeout, retries), deduped and cached, through [Treg](https://treg.to)'s catalogue: Meta ad library search, Reddit search and marketplace prices. |
| **Evidence** | Every finding keeps its URL, provider, call id, retrieval time and whether it came from a live call or replay. Four kinds that are never blurred: observation, customer said, inferred, hypothesis. |
| **Media Fingerprint** | Python worker: FFmpeg → WhisperX word alignment → labelled segments (hook, product, demo, offer) with exact seconds. Index once, query many times. |
| **Exports** | Source-linked creative brief (Markdown, or Google Docs via Composio) and an Obsidian vault with a JSON Canvas research map. |

Architecture and trust boundaries: [docs/architecture.md](docs/architecture.md) · Design system: [docs/design-system.md](docs/design-system.md) · Providers and licences: [docs/providers-and-licensing.md](docs/providers-and-licensing.md) · Demo script: [docs/demo.md](docs/demo.md)

## Numbers we can stand behind (so far)

From `pnpm demo:replay` on the **synthetic** fixture: a spoken revision made **2** provider calls where starting over with the same scope makes **3**. Restoring the first revision made **0**. These are recorded-data results that the test suite checks on every change. Also measured: one live Reddit search through Treg cost $0.0019; 80 automated tests pass; a 22-check Chrome test with scripted Hindi and English speech passes against the Docker stack. Not measured yet: speech-recognition accuracy on real Hinglish, live latency for all three providers, user-study results. The Round 1 impact targets are hypotheses, not results.

## Working on Scout

Humans and coding agents share one plan: read [plan.md](plan.md) and [AGENTS.md](AGENTS.md) before starting. Claim a backlog item, branch, test, update the run log.

## Licence

MIT. Third-party licences: [docs/providers-and-licensing.md](docs/providers-and-licensing.md).
