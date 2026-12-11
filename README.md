# Scout

**Bolo. Scout banayega.**

A voice marketing agent for the shop down the road. The owner says what they want in Hindi, English or both. Scout learns the shop, calls the owner for three minutes, studies what customers are watching and saying, and hands back a reel that is ready to post. The owner never opens a menu.

[Live site](https://scout-cloud.vercel.app) · [Demo workspace](https://scout-cloud.vercel.app) ("See the demo") · [Pitch deck](Scout-Pitch-Deck.pdf) · [Architecture](docs/architecture/architecture.md) · [Run it yourself](docs/operations/run-locally.md)

![How Scout works: 1 you say it, 2 Scout understands, 3 learns your shop from your website, Google Maps and a three-minute Bolna call, 4 studies the market through Treg (Meta Ad Library, Reddit, Amazon.in), 5 shows the evidence, 6 writes the storyboard, 7 makes the reel, 8 replies become research](docs/assets/diagram/scout.png)

Follow the numbers. **1** you say it. **2–7** Scout does the work. **8** what customers say back becomes the next round of research.

## Why Scout exists

The shop down the road is losing its customers to a phone screen. About **2 lakh kirana stores closed in a year**, which the distributors' federation AICPDF blames mainly on quick commerce ([Business Standard, Oct 2024](https://business-standard.com/industry/news/quick-commerce-led-to-closure-of-200-000-kirana-stores-retailers-body-124103000841_1.html)). The people who used to walk in now find brands on Reels: 87% of Gen Z respondents discovered new brands on Meta's apps ([Meta × GWI, via exchange4media](https://www.exchange4media.com/digital-news/genz-leading-adoption-of-quick-commerce-meta-study-139041.html)).

The shop often still has the better product: the family recipe, the owner who knows your name. What it doesn't have is a marketing team. A good reel needs someone to study what's working, write a script, shoot, and edit. A freelance editor alone charges ₹400 to ₹800 a reel, and that's after the shop has done the shooting and the thinking ([Freelancer.com listings](https://www.freelancer.com/projects/adobe-premiere-pro/reels-editing-for-social-media)). Most owners don't have the time, the money or the words for a brief, so they post nothing, or they post a blurry photo of the counter.

Scout is that marketing team, and you talk to it the way you'd talk to a nephew who's good with phones.

## How it feels

<img src="docs/assets/media/reel.gif" width="240" align="right" alt="Diwali-trend reel for Ajanta Sweets: POV the Diwali box came home and everyone has to rate it, rating cards for motichoor laddoo and kaju katli, the family verdict, price, and DM or WhatsApp to order">

It's Diwali week at **Ajanta Sweets & Bakes** in Bareilly. The owner holds the Wispr Flow key and says:

> *"Cadbury jaisa Diwali ad banao, Ajanta Sweets ke liye."*

Scout answers out loud: *"Pehle aapki dukaan samajh loon? Main aapko teen minute ke liye call karta hoon."* His phone rings. A friendly voice asks four things: what he sells and for how much, who buys, who he gets compared with, and which languages his customers speak. He answers while packing boxes.

While he works, Scout reads his website and his Google Maps listing, then studies the market: Diwali gifting ads running on Meta, what people are posting about their Diwali boxes, and what similar boxes cost on Amazon.in. It notices something customers already do: they post videos **rating every sweet in the Diwali box**.

So that becomes the reel. A diya lights up: *POV: Diwali box ghar aaya, aur sab ko rate karna hai.* Motichoor laddoo, 9.5. Kaju katli, 10. Nani approves. The price. *Comment your 10/10, DM or WhatsApp to order.* *शुभ दीपावली* from Ajanta. Marigold toran, diya glow, Hindi and English type, every cut on the beat.

He says *"thoda sasta dikhao, ₹500 se kam"* and only the price search runs again; nothing he already approved is thrown away. He says *"theek hai, bhej do"* and the reel is his.

## What Scout does, step by step

| | Scout | What happens | Built with |
| :---: | :--- | :--- | :--- |
| **1** | **Hears you** | Hindi, English or Hinglish, by Wispr Flow, the mic or a phone call. It shows what it understood before it spends anything. | Wispr Flow · Sarvam Saaras |
| **2** | **Plans** | Your words become a plan: what to research, in which market, within what budget. A model proposes and fixed rules check it, so "maybe" never becomes a fact. | Sarvam-105B · rules |
| **3** | **Learns your shop** | Reads your website and Maps listing, then calls you for three minutes and fills your profile. Every field says where it came from. | Google Maps · Bolna |
| **4** | **Studies the market** | Ads like the one you liked, what customers say, and current prices, each search priced before it runs. | Treg → Meta Ad Library, Reddit, Amazon.in |
| **5** | **Shows the evidence** | Every finding links to its source. An observation, a pattern and a hunch to test look different on purpose. | |
| **6** | **Writes the storyboard** | Picks a format customers already use, writes six shots with a Hindi voice-over and on-screen text, and drops any claim it can't back. | Sarvam-105B |
| **7** | **Makes the reel** | Paints each shot, records the voice-over, burns in captions and cuts a 9:16 reel. | Gemini · Sarvam Bulbul · FFmpeg |
| **8** | **Learns from replies** | Comments and DMs on the posted reel become the next round of research. | Instagram (building now) |

Change your mind at any point by saying so. Scout keeps every version, re-runs only what your change affects, and can go back to an earlier version for free.

## What it costs a shop

| | Provider cost |
| :--- | ---: |
| Shop profile from the website and Maps (once) | about ₹0.20 |
| Three-minute onboarding call (once) | about ₹22, plus telephony |
| A full market research run | about ₹1.50 |
| Storyboard, six stills, Hindi voice-over and the cut | about ₹26 |
| **First reel, call included** | **about ₹50** |
| **Every reel after** | **about ₹28** |

Provider list prices in December 2026 at $1 = ₹92: Treg costs as measured in Scout's own runs, [Bolna](https://bolna.ai/pricing) at $0.06 a minute plus a $0.02 platform fee, [Sarvam](https://docs.sarvam.ai/api/getting-started/pricing) Bulbul v3 at ₹30 per 10,000 characters, and about $0.045 per Gemini 3.1 Flash Image still. Daily caps per provider keep a bad day from becoming an expensive one.

## Why a shop owner loves it

- **It only asks him to talk.** No dashboard to learn, no form to fill, no storyboard to open. Scout asks when it needs something and does the rest.
- **It sounds like his customers.** Research comes from what real people post, and the reel speaks Hindi and English the way they do.
- **It shows its work.** Every claim in the reel traces back to a source he can open. If Scout can't back a claim, the claim doesn't go in.
- **Changing his mind is free.** *"Actually, under ₹500"* doesn't start over; it fixes only what changed.
- **It costs less than a box of mithai.** About ₹28 a reel, against ₹400 to ₹800 for editing alone.

## How it fits together

![Scout's architecture: the owner speaks through Wispr Flow or the mic into the Scout app (React, on Vercel); the Scout API on Vercel Functions understands the request with Sarvam, learns the shop from a link and a Bolna call, researches through Treg (Meta Ad Library, Reddit, Amazon.in, Google Maps) within one budget, writes the storyboard, paints shots with Gemini and renders the reel with a Bulbul voice-over into Cloudflare R2; revisions and evidence live in Supabase](docs/assets/diagram/architecture.png)

- **The app** (React, on Vercel) is one voice surface: what Scout heard, the evidence board and the finished reel.
- **The API** (Fastify on Vercel Functions) does the work in order. *Understand* turns your words into a plan that fixed rules check. *Learn the shop* builds the profile and places the Bolna call. *Rewind* keeps every revision and plans only what changed. The *executor* runs priced calls within one budget. The *creative studio* writes the storyboard and checks its claims, and *render* makes the reel.
- **Providers:** Sarvam hears, understands and speaks; Bolna makes the call; Treg reaches Meta Ad Library, Reddit, Amazon.in and Google Maps; Gemini paints the shots; Supabase keeps revisions, evidence and accounts; Cloudflare R2 stores finished reels.

The full design, trust boundaries and trade-offs are in [docs/architecture/architecture.md](docs/architecture/architecture.md).

## What makes Scout different

Other tools keep the books or explain a document. Scout is the one that brings customers in. It is built around three ideas:

- **Voice is the whole interface.** Scout is the agent that acts: it schedules the call, runs the searches and makes the reel, while the owner just talks.
- **Evidence before creativity.** The reel's format, words and claims come from what customers actually post, not from a template.
- **A correction is an edit, not a restart.** Every version is kept, and only the affected work runs again, so changing your mind is cheap.


## Where it stands

**Live today** at [scout-cloud.vercel.app](https://scout-cloud.vercel.app): Google sign-in, the shop profile from a link, the three-minute Bolna interview in the browser, spoken research with sourced evidence and revisions, the storyboard with Gemini stills, and a rendered 9:16 reel with a Sarvam Bulbul voice-over. On 30 November 2026 it made a 31-second reel for Ajanta Sweets end to end.

**Building now:** Scout starting the call and every later step from your voice alone, trend-led formats like the Diwali box rating, sending the reel to WhatsApp, posting to Instagram, and reading the replies back. See [plan.md](plan.md).

## Run it yourself

```bash
git clone https://github.com/charan-rathore/scout.git
cd scout
docker compose up --build
```

Open [http://localhost:8080](http://localhost:8080) once the API is healthy. No API keys or `.env` file are required. Research runs on labelled replay data, and the local PGlite database persists in a Docker volume.

### Docker feature compatibility

| Feature | Default Docker run | With optional configuration |
| --- | --- | --- |
| React app and Fastify API | Included | Included |
| Research: ads, customer discussions and prices | Recorded, labelled replay data | Live Treg research with `SCOUT_MODE=live` and `TREG_TOKEN` |
| Voice input and intent understanding | Hosted Scout AI gateway (subject to availability and limits); browser speech and rules as fallback | Own `SARVAM_API_KEY` |
| Business profile and storyboard | Sample business and storyboard flow; hosted AI when available | Own Sarvam key and live research tools |
| Onboarding interview | Labelled sample interview; no real calls | Bolna keys and Google sign-in |
| Revisions, evidence and database | Local persistent PGlite | Existing, migrated Postgres/Supabase via `DATABASE_URL` |
| Markdown and Obsidian brief exports | Included | Google Docs export via Composio (when Google sign-in is off) |
| Storyboard image generation | Off | `SCOUT_STORYBOARD_IMAGES=on` and `GEMINI_API_KEY` |
| Google sign-in | Off; local app has no accounts | Supabase Auth and `SCOUT_AUTH_ORIGIN` |
| Reel/video rendering (FFmpeg, R2 storage) | Not included | Not supported by the supplied Compose setup; use the [hosted Scout](https://scout-cloud.vercel.app) |
| Posting to Instagram/WhatsApp and learning from replies | Not included | Under development |

**Keyless is not the same as offline:** by default, voice and AI may use the hosted Scout gateway. To disable that gateway and use recorded data and local rules instead, run:

```bash
SCOUT_AI_GATEWAY_URL= docker compose up --build
```

Browser speech availability depends on the browser and may still require connectivity. The Compose smoke test in [CI](.github/workflows/ci.yml) checks keyless startup, replay mode, PGlite initialization, offline AI capabilities and a desktop/mobile research flow; optional paid integrations are not covered by that smoke test.

This setup is intended for local evaluation, not public production hosting. By default the web port is published on all host interfaces, so restrict access to trusted networks (or bind it to `127.0.0.1`).

Setup, optional keys and development are in **[docs/operations/run-locally.md](docs/operations/run-locally.md)**.

## Repository structure

```
apps/
  api/            Fastify API: one app for local, Docker and Vercel (/v1/*)
  web/            React + Vite: landing (/), workspace (/app), public feed
packages/
  contracts/      Zod schemas shared by every boundary (versioned)
  rewind/         Revisions, restore, idempotency; memory and Postgres stores
  compiler/       What the owner says → typed operations (EN, HI, Hinglish)
  research/       Providers, budgets, cache, sourced synthesis
  onboarding/     Business profile, street report, weekly move
  creative/       Storyboards, reel plans, image and video prompts
  exports/        Brief, Obsidian vault, JSON Canvas, spoken summary
workers/media/    Python: decode, align speech, segment the owner's clips
supabase/         Database migrations
evals/            Intent benchmark, voice, agent-context and agnost datasets
scripts/          Build, demo, verification and film tools
deploy/           Container build and reverse proxy
docs/             Direction, product, architecture, voice, operations, design, research
```

Each app and package has a short README. Start with the [documentation index](docs/README.md); settings are in [.env.example](.env.example).

### Why these files stay at the root

Everything else that used to sit loose at the top has a home: product and technical docs in `docs/`, and the community files in `.github/`, where GitHub looks for them. What is left at the root is there because a tool resolves it by path, so moving it would break a build, a check or a link:

| Path | What reads it there |
| --- | --- |
| `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml` | pnpm resolves the workspace, the lockfile and every script from the root |
| `tsconfig.json`, `tsconfig.base.json` | every app and package extends them by relative path |
| `vitest.config.ts` | the test runner, whose aliases resolve `packages/*` by relative path |
| `vercel.json` | Vercel reads it from the repository root |
| `docker-compose.yml` | `docker compose up`, run from the root as this README says |
| `AGENTS.md` | `evals/agent-context/run.py` places it in each trial; `.github/workflows/claude-review.yml` tells the reviewer to read it |
| `CLAUDE.md` | Claude Code loads it from the root |
| `plan.md` | `scripts/check-pr-policy.mjs` reads `plan.md` from the commit to enforce the run-log rule, and the PR review reads it first |
| `DESIGN.md` | `scripts/taste-hook.mjs` reads it from the root; `scripts/taste-lint.mjs` and `scripts/css-audit.py` point at it |
| `README.md`, `LICENSE` | the entry point GitHub renders, and the licence it detects |
| `Scout-Pitch-Deck.pdf` | the hackathon submission links to this exact path, so it stays until judging ends |
| `.env.example`, `.gitignore`, `.dockerignore`, `.editorconfig`, `.prettierrc.json`, `.prettierignore`, `.nvmrc`, `.gitattributes`, `.taste.json`, `.vscode/` | each tool looks for its own config at the root |

Community files are in [`.github/`](.github/): [CONTRIBUTING.md](.github/CONTRIBUTING.md) (the PR rules the hygiene check enforces), [SECURITY.md](.github/SECURITY.md) and [CODE_OF_CONDUCT.md](.github/CODE_OF_CONDUCT.md). The change log is [docs/CHANGELOG.md](docs/CHANGELOG.md).

## Team

Charan Rathore, Harsh Sinha and Dhruv, for **Scaler × Wispr Flow: Build for Bharat** (Livelihoods and Small Business). Contributions: start with [AGENTS.md](AGENTS.md) and [CONTRIBUTING.md](.github/CONTRIBUTING.md). [MIT licence](LICENSE).

