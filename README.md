# Scout

**Turn what you notice into what you know.**

A voice-first creative intelligence workspace for Indian small businesses and independent marketers. Notice an ad, speak your curiosity, find the evidence, change your mind and turn what you learned into a creative brief.

**Live: [scout-cloud.vercel.app](https://scout-cloud.vercel.app/)** (the hosted app and its backend API, on Vercel)

**Pitch deck: [PDF](Scout-Pitch-Deck.pdf) · [PowerPoint](docs/deck/Scout-Round2-Deck.pptx)** · Technical deck: [PDF](docs/deck/Scout-Technical-Deck.pdf) · [PowerPoint](docs/deck/Scout-Technical-Deck.pptx) · [Try Scout](https://scout-cloud.vercel.app/) · [Workspace](https://scout-cloud.vercel.app/app) · [Architecture](docs/architecture.md) · [Evals](#evals) · [Run with Docker](#run-with-docker)

[![CI](https://github.com/charan-rathore/scout/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/charan-rathore/scout/actions/workflows/ci.yml)

Built for **Scaler × Wispr Flow — Build for Bharat**, Livelihoods and Small Business.

> **Prototype:** the local keyless demo uses labelled synthetic evidence; the hosted app can replay real recorded Treg responses (30 November 2026) or run live when configured. The mode badge is authoritative. Full media indexing and real-microphone accuracy remain open. [Current status](plan.md) · [Engineering handoff](docs/handoff.md).

![How Scout works: you notice an ad and say why; Scout understands, two research agents search the public market within a budget, every finding lands on an evidence board with its source, and the creative studio turns it into a sourced reel. Posting to Instagram and learning from replies is being built now.](docs/diagram/scout.png)

<sub>Source: [docs/diagram/scout.html](docs/diagram/scout.html). Re-render with `python scripts/render-diagram.py` (add `--shots http://localhost:5173` to re-capture the app screens).</sub>

## The problem

Quick commerce moved the neighbourhood shelf onto the phone. People who used to walk to the kirana, the mithai shop or the boutique down the road now order from Blinkit, Zepto or Instamart in ten minutes, and the old shops are losing their customers:

- **About 2 lakh kirana stores closed in a year**, which the distributors' federation AICPDF blames mainly on quick commerce; 45% of the closures were in metros ([Business Standard, Oct 2024](https://business-standard.com/industry/news/quick-commerce-led-to-closure-of-200-000-kirana-stores-retailers-body-124103000841_1.html)).
- **Quick-commerce orders doubled to about ₹64,000 crore in FY25** and are projected to reach about ₹2 lakh crore by FY28 ([CareEdge, via Outlook Business](https://www.outlookbusiness.com/corporate/q-comm-orders-double-to-64000-cr-in-fy25-to-touch-2-lakh-cr-by-fy28-report)).
- **The new buyer is Gen Z, and Gen Z finds brands on Reels.** Gen Z is 40–45% of India's online shoppers ([Bain, via Outlook Business](https://www.outlookbusiness.com/corporate/ditching-old-funnel-how-gen-z-is-rewriting-indias-retail-rules)); 87% of Gen Z respondents discovered new brands on Meta's apps ([Meta × GWI, via exchange4media](https://www.exchange4media.com/digital-news/genz-leading-adoption-of-quick-commerce-meta-study-139041.html)); and 58.8 crore Indians watched short video in 2025 ([IAMAI × Kantar, via Free Press Journal](https://www.freepressjournal.in/tech/indias-internet-user-base-crosses-950-million-in-2025-rural-growth-ai-adoption-and-short-videos-drive-surge)).

The shop down the road often still has the better product: the hand-block print, the family recipe, the owner who knows you. What it doesn't have is a way to be seen where young buyers now look, because a good Reel needs research, a script, a shoot and an edit that a small shop has no time or agency for. These figures come from industry bodies and reports and describe the market, not Scout's demand.

Here is what that research looks like by hand. A skincare business owner in Jaipur sees an ad about sunscreen white cast. To work out whether the idea is worth trying, she needs to save the ad, search competing creatives, read customer conversations, check prices and assemble a brief. A change in direction can mean doing much of that again.

**Scout does that work from one sentence, then makes the ad.** The owner says what caught her eye, in Hindi, English or Hinglish. Scout finds comparable ads, what real customers complain about and current prices, each with a source. It turns that into a storyboard, product stills and a captioned 9:16 Reel with a voice-over in the buyer's language, written for the Gen Z buyer scrolling Instagram, so a neighbourhood shop can post an ad that earns a second look without hiring an agency.

Scout is for people who conduct this kind of research themselves, without a dedicated intelligence team. India's [MSME digitalisation study](https://indiasmeforum.org/digishaastra/assets/docs/Final-META-Report-Card-2025.pdf) and [Internet in India 2024](https://www.iamai.in/research/internet-india-2024-kantariamai-report) provide context for the digital-tool and language-access opportunity; neither is a measure of Scout's demand.

## How it feels

| Say it | See it | Change it |
| :--- | :--- | :--- |
| “Yeh opening interesting hai. Find similar Indian sunscreen ads and see what customers say about white cast.” | Evidence cards with source links, a research receipt and proposed creative direction. | “Actually, under ₹500, but keep the customer research.” Scout retains the applicable work and refreshes the affected searches. |

Use Wispr Flow on a supported device: focus Scout's input, activate Flow, dictate and submit the resulting text. Or use Scout's own microphone and spoken responses, with Hindi and Indian English controls. [Voice and integrations](docs/voice-and-integrations.md). Real-device Wispr verification is a separate acceptance gate.

Try the [workspace](https://scout-cloud.vercel.app/app) or follow the [walkthrough script](docs/demo.md). Inspect actual desktop and mobile captures in the [verified Docker CI artifact](https://github.com/charan-rathore/scout/actions/runs/46417301189/artifacts/15376428248) (GitHub may require sign-in; artifacts expire).

## Screens

<table>
<tr>
<td width="50%"><a href="docs/screens/landing.jpg"><img src="docs/screens/landing.jpg" alt="Scout landing page: say what you saw, know what works, with the live demo window at revision 2" /></a><br /><b>Landing.</b> The demo window plays the whole loop: say it, Scout searches, change your mind, take the brief.</td>
<td width="50%"><a href="docs/screens/research.jpg"><img src="docs/screens/research.jpg" alt="Research workspace with the captured sunscreen ad, what Scout heard, the receipt and sourced insights" /></a><br /><b>Research.</b> What Scout heard, a receipt for the run, and insights that link to every source.</td>
</tr>
<tr>
<td><a href="docs/screens/revision.jpg"><img src="docs/screens/revision.jpg" alt="Revision 2 after saying 'Actually, focus on products below ₹500': only the ads are refreshed, customer research is reused" /></a><br /><b>Change your mind.</b> "Actually, under ₹500": ads are refreshed, customer research is reused, and revision 1 stays in history.</td>
<td><a href="docs/screens/profile.jpg"><img src="docs/screens/profile.jpg" alt="Business profile built from one link, each field labelled with its source, plus customer voice from reviews" /></a><br /><b>Business profile.</b> Built from one website or Maps link; every field says where it came from.</td>
</tr>
<tr>
<td><a href="docs/screens/storyboard.jpg"><img src="docs/screens/storyboard.jpg" alt="Storyboard with the creative brief, verified claims and the first shot's visual direction and voice-over" /></a><br /><b>Storyboard.</b> Shots with visual direction, voice-over and on-screen text; claims are verified against the evidence.</td>
<td><a href="docs/diagram/scout.png"><img src="docs/diagram/scout.png" alt="How Scout works: architecture diagram" /></a><br /><b>How it fits together.</b> The full flow, from noticing an ad to a reel.</td>
</tr>
</table>

<sub>Captured from the app on 30 Nov 2026 in replay mode: the research is recorded live data (Meta Ad Library, Reddit, Amazon.in through Treg); the café is the labelled sample business. Try it live with "See the demo" on <a href="https://scout-cloud.vercel.app">scout-cloud.vercel.app</a>.</sub>

## How an investigation flows

```mermaid
flowchart LR
  A["1 · Wispr / mic / text"] --> B["2 · Context + intent compiler"]
  B --> C["3 · Rewind: scope and revision"]
  C --> D["4 · Research executor"]
  D --> E["5 · Treg / replay"]
  E --> C
  C <--> F[("Postgres / PGlite")]
  C --> G["6 · Evidence and receipts"]
  G --> H["7 · Brief / storyboard"]
  H --> I["8 · Export"]
  G -->|"Spoken correction"| B
  M["Offline media worker"] --> N["Fingerprint JSON"]
```

1. Capture context and express an observation.
2. The compiler proposes a typed operation; rules validate constraints.
3. Rewind commits an immutable scope and plans which tasks to run or reuse.
4. Research gathers ads, discussions and price listings within a call budget.
5. Evidence keeps its original URL, provider, retrieval time and live/replay label.
6. Inspect the findings, correct the scope, or restore a previous revision.
7. Generate a source-linked brief or storyboard; export Markdown, Obsidian or configured Google Docs.

Media Fingerprint is an offline WhisperX/FFmpeg worker, not yet a complete hosted indexing service. Phone onboarding, image generation and reel rendering have additional dependencies and independent live-verification gates. See [architecture](docs/architecture.md), [handoff](docs/handoff.md) and [render setup](docs/render.md).

## What makes Scout different

- **A correction is an operation, not another blank prompt.** Rewind preserves previous versions and uses explicit dependencies to plan the next run.
- **Sources are inspectable.** Observations, anecdotal customer discussions, inferred patterns and proposed experiments are different things. Public ad presence is not evidence of profitable performance.
- **Research remains portable.** Markdown, Obsidian vaults and optional Google Docs exports retain references to the investigation.
- **Voice is a workflow, not just a microphone.** Natural correction, clarification and restoration use the same structured backend whether the input is dictated or typed.

## Evals

These are internal regression and replay results, not independent market or customer benchmarks.

| Scenario (recorded replay fixture) | Planned provider calls |
| :--- | ---: |
| Full rerun with price constraint | 3 |
| Incremental price revision | 2 |
| Restore previous revision | 0 |

Run the same workload:

```bash
pnpm demo:replay evals/fixtures/captured-sunscreen.json
```

The fixture contains trimmed recorded Meta, Reddit and Amazon.in responses, not new live calls. The reduction is for this scenario; the initial run, voice, cache freshness and other operating costs still matter.

[Round 2 CI baseline](https://github.com/charan-rathore/scout/actions/runs/46412525914) at `7bbe000` passed 402 Vitest tests across 41 files, five Python tests, typecheck, production build and packaged browser smoke. [Judge Compose CI](https://github.com/charan-rathore/scout/actions/runs/46417301189) on the SUB-02 branch passed the keyless Docker and desktop/mobile smoke path. For the latest results, read [Actions](https://github.com/charan-rathore/scout/actions).

The evaluation approach draws on precise dependency caching, incremental build systems, provenance and WhisperX alignment research. See [research foundations](docs/research.md), [verification guide](docs/verification.md) and [intent cases](evals/intent/cases.json). Real microphone accuracy, independently labelled real-media alignment, customer time savings and paid adoption are not established by these tests.

## Run with Docker

You need Docker with Docker Compose v2. No API keys and no `.env` file are needed.

```bash
git clone https://github.com/charan-rathore/scout.git
cd scout
docker compose up --build
```

Open [localhost:8080](http://localhost:8080) in Chrome or Edge once the API reports healthy (the first build takes a few minutes). **Sign in** and **Research it** on the landing page take you straight into the app: a Docker run has no accounts, so nothing asks you to log in. Stop with `docker compose down`. Your data stays in the `scout-data` volume unless you add `-v`. To use another port, change the left number in `ports:` in [docker-compose.yml](docker-compose.yml).

Then try it:

1. On the workspace, choose **The sample sunscreen ad**, then **Investigate** (or tap the mic and say it).
2. Change your mind: "Actually, focus on products below ₹500, but keep the earlier customer research." Only the changed search runs again.
3. Say "Go back to the original", open a source card, and export a brief or an Obsidian vault.
4. Open **Business profile**, choose **Use sample business**, confirm it, then open a storyboard from your research.

### What works with no keys

| Feature | In a keyless Docker run |
| --- | --- |
| Research (ads, customer posts, prices) | Recorded sample data, labelled **Replay** on every card. |
| Voice and understanding (Hindi, English, Hinglish) | Sarvam speech through the team's hosted Scout server, with per-visitor and daily caps. If it is unreachable or over its cap, the app says **Offline mode** and uses browser speech and the built-in rules. |
| Business profile and storyboard | A labelled sample business. The hosted Scout server's AI fills in the profile and writes the storyboard. If that server can't be reached, the profile still builds with fewer fields, and storyboard writing asks you to try again. For the scripted sample storyboard instead, run fully offline (below). |
| Onboarding interview | A labelled sample interview. No calls are placed. |
| Brief export | Markdown and Obsidian vault. |
| Storyboard images, real interview calls, Google sign-in | Off. Their buttons don't appear. |
| Video | Off. After approving a storyboard, the app says video rendering isn't set up on this server. |

To stay fully offline, without the hosted server: `SCOUT_AI_GATEWAY_URL= docker compose up --build`. Speech then uses the browser, understanding uses the built-in rules, and the profile, storyboard and interview use the labelled scripted samples.

### Adding your own API keys

Create a file named `.env` next to `docker-compose.yml`. Docker Compose reads it automatically, and it is git-ignored. Never commit it. Add only the features you want, then restart with `docker compose up -d`.

| Feature | Put in `.env` | Where to get it |
| --- | --- | --- |
| Your own speech and understanding | `SARVAM_API_KEY=` | [Sarvam dashboard](https://dashboard.sarvam.ai/) |
| Live research on real ads, posts and prices | `SCOUT_MODE=live`<br>`TREG_TOKEN=` | [Treg](https://treg.to/) |
| Storyboard images | `SCOUT_STORYBOARD_IMAGES=on`<br>`GEMINI_API_KEY=`<br>`GEMINI_IMAGE_DAILY_CAP_MICRO_USD=1000000` (optional; `0` = no cap) | [Google AI Studio](https://aistudio.google.com/apikey) |
| Send the brief to Google Docs | `COMPOSIO_API_KEY=`<br>`COMPOSIO_USER_ID=` | [Composio](https://composio.dev/). Works only while Google sign-in is off. |
| Google sign-in and workspaces | `SCOUT_AUTH_ORIGIN=http://localhost:8080`<br>`SUPABASE_AUTH_URL=https://<project>.supabase.co`<br>`SUPABASE_AUTH_PUBLISHABLE_KEY=sb_publishable_...` | Your own [Supabase](https://supabase.com/) project with the Google provider on. Add `http://localhost:8080/v1/auth/callback` to its redirect URLs. See [accounts](docs/accounts.md). |
| Real 3-minute onboarding interview | `BOLNA_API_KEY=`<br>`BOLNA_ONBOARDING_AGENT_ID=` | [Bolna](https://platform.bolna.ai/). Create the agent with `apps/api/scripts/bolna-onboarding-agent.ts`. It places paid calls, so it also needs Google sign-in. See [phone](docs/phone.md). |
| Video (reels) | Not available in Docker | It needs FFmpeg and Cloudflare R2 storage, which the Docker image does not include. Try it on the [hosted site](https://scout-cloud.vercel.app). |

Example `.env` for live research with images:

```bash
SCOUT_MODE=live
TREG_TOKEN=your-treg-token
SARVAM_API_KEY=your-sarvam-key
SCOUT_STORYBOARD_IMAGES=on
GEMINI_API_KEY=your-gemini-key
```

Check what is switched on:

```bash
curl -fsS http://localhost:8080/v1/health            # "mode": "live" or "replay", and the store
curl -fsS http://localhost:8080/v1/ai/capabilities   # which tier serves speech and understanding
```

A wrong key doesn't stop the app. The feature that uses it reports an error, and everything else keeps working. A half-finished setting does stop the API at startup, on purpose, with a message saying what is missing. Read it with `docker compose logs api`. Examples:

- `SCOUT_MODE=live` without `TREG_TOKEN`
- `SCOUT_STORYBOARD_IMAGES=on` without `GEMINI_API_KEY`
- only some of the three sign-in settings
- the Bolna interview without Google sign-in

## Development

Node.js 20+ (CI uses 22), pnpm 10 (pinned in package.json), and Python 3.10+ for the optional media worker.

```bash
pnpm install --frozen-lockfile
pnpm dev
```

Open [localhost:5173](http://localhost:5173/app). The API runs at port 8787.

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

The [Docker Compose file](docker-compose.yml) forwards research, speech, database, Docs export, storyboard image, Google sign-in and onboarding interview settings from `.env` (see [Run with Docker](#run-with-docker)). Video rendering, phone research calls and the public-site limits are for the directly started API or the hosted deployment; adding them to a Compose `.env` does not reach the API container. For direct development, export the required variables in the shell before starting the server. For Vercel use project environment settings; use the transaction pooler for runtime and the session pooler for migrations.

The hosted public demo is not a proof of production tenant isolation. Keep paid services bounded and private data out of anonymous demonstrations. See [provider and licence notes](docs/providers-and-licensing.md) and [security guidance](SECURITY.md).


## Repository map

| Path | What lives there |
| :--- | :--- |
| [apps/web](apps/web) | Vite/React: landing, onboarding, research workspace, storyboards |
| [apps/api](apps/api) | Fastify: routes, authentication, integrations, background execution |
| [packages/contracts](packages/contracts) | Zod contracts shared across applications |
| [packages/compiler](packages/compiler) | Speech normalisation, intent rules and model guard |
| [packages/rewind](packages/rewind) | Revisions, dependency planning, applicability and storage |
| [packages/research](packages/research) | Provider adapters, response cache, executor and synthesis |
| [packages/onboarding](packages/onboarding) | Business-profile extraction and evidence verification |
| [packages/creative](packages/creative) | Grounded storyboard, media and reel planning |
| [packages/exports](packages/exports) | Briefs, spoken summaries and portable knowledge |
| [workers/media](workers/media) | Offline Python/WhisperX processing |
| [supabase/migrations](supabase/migrations) | SQL schema, migrations and access policies |
| [evals](evals), [scripts](scripts) | Fixtures, evaluation and reproducible tooling |
| [deploy](deploy), [.github](.github) | Container routing, CI and PR governance |
| [docs](docs/README.md), [plan.md](plan.md) | Documentation index and authoritative living plan |

## Built with

[Wispr Flow](https://wisprflow.ai/) for dictation · [Sarvam](https://docs.sarvam.ai/) for native voice and understanding · [Treg](https://treg.to/) for external research · [Supabase](https://supabase.com/) for persistent storage · [Vercel](https://vercel.com/) for hosting · [Composio](https://composio.dev/) and [Obsidian](https://obsidian.md/) for delivery · optional [Bolna](https://www.bolna.ai/) phone channel and Gemini media generation. See [provider and licensing notes](docs/providers-and-licensing.md).

## Contributing

Start with [AGENTS.md](AGENTS.md), [CONTRIBUTING.md](CONTRIBUTING.md) and [plan.md](plan.md). Claim an item, create a separate branch, verify the behaviour and open a focused PR. Never merge around failed checks or independent review. Use the [documentation index](docs/README.md) to find the relevant subsystem runbook.

[MIT licence](LICENSE). Third-party code, models and media have separate terms.
