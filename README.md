# Scout

**Bolo. Scout banayega.**

Everyone helps a kirana count money. Scout helps it **make** money.

Scout is a voice-first business and marketing companion for India's small shops: mithai shops, bakeries, boutiques, block-print sellers, cafés and kiranas. The owner talks in Hindi, Hinglish or English. Scout finds the shop, studies its street, decides **what to promote this week and why**, shows the evidence behind that decision, and helps turn it into a reel the shop can post.

[Live site](https://scout-cloud.vercel.app) · [Pitch deck](Scout-Pitch-Deck.pdf) · [Architecture](docs/architecture/architecture.md) · [Run locally](docs/operations/run-locally.md) · [Direction](docs/direction.md)

![Scout's voice-to-reel journey](docs/assets/diagram/scout.png)

## Why Scout exists

Billing apps record sales. Design apps make posters. Scheduling apps post them. They all assume the owner already knows what to promote, to whom, and when. Most owners don't have the time, the vocabulary or the dashboards to work that out.

Scout fills that gap:

| The owner says | Scout does |
| --- | --- |
| *"Meri mithai ki dukaan hai Jaipur mein. Iss hafte kya bechun?"* | Finds the shop and its nearby rivals, reads what customers praise and complain about, checks the occasion calendar, and suggests **one move** with its reasons and sources. |
| *"Actually, only under ₹500. Keep the customer research."* | Re-runs only the research that depends on price and keeps the rest, at no extra cost. |
| *"Isse reel bana do."* | Writes a storyboard from that evidence and the shop's own photos, drops any claim it can't back, and renders a captioned 9:16 reel with a Hindi voice-over. |

Three principles shape the product:

- **One useful decision, not a dashboard.** Charts are supporting evidence, not the product.
- **Every claim shows where it came from.** Each card links its source. A hunch is labelled as a hunch. Replay data is never shown as live.
- **The owner stays in charge.** Nothing is published, sent or charged without an explicit yes. Typing works everywhere voice does.

## The problem, with evidence

Small shops aren't losing because they lack software. They lose because nobody tells them **what to promote, to whom, this week**, and their real strengths never reach customers.

- **Owners don't market because deciding is the hard part.** In a Navi Mumbai study of 60 micro firms, 70% rarely or never post, and the barriers were time (42%) and know-how (30%), not budget (5%). Only 3.3% said Google search brought customers ([IRE Journals](https://www.irejournals.com/paperhtml/1725506/1725506.html)).
- **Their advantages stay invisible.** A kirana owner shows his oil and rice priced below Blinkit and Zepto, then says *"these things never reach the customer"* ([Ravi Kirana Business, YouTube](https://www.youtube.com/watch?v=zZ2U9bWHcaU)). In a Delhi ground report, owners describe losing about 30% of sales to delivery apps ([TV9 Bharatvarsh](https://www.youtube.com/watch?v=Oxy0pmadPFU)).
- **But trust and quality still win.** In Diwali 2026, 71% of quick-commerce users wanted better value and 65% wanted product quality, while only 22% cared about fast delivery ([Business Today](https://www.businesstoday.in/india/story/the-10-minute-delivery-promise-is-losing-its-charm-heres-what-diwali-shoppers-actually-want-563864-2026-10-27)). Kiranas still hold most of India's grocery trade ([Bain](https://www.bain.com/insights/how-india-shops-online-2026/)).
- **Existing tools count money; they don't make it.** Billing and back-office AI exist; nothing decides the week's move for the shop ([competition notes](docs/research/2026-12-07-codebase-competition-direction.md)).

Full evidence, root causes and personas: [deep research](docs/research/2026-12-07-deep-research.md) · [kirana and WhatsApp evidence](docs/research/2026-12-06-kirana-whatsapp-evidence.md) · [personas and journeys](docs/research/2026-12-06-personas-and-journeys.md).

## What you can do today

| Surface | What the owner gets | Where |
| --- | --- | --- |
| **Free shop lookup** (no sign-in) | Name and area, an address or a Maps link → the shop on a live map, its street, review themes and this week's move | `/` · [`street.ts`](packages/onboarding/src/street.ts), [`move.ts`](packages/onboarding/src/move.ts) |
| **Talk to Scout** | A spoken request becomes sourced research: comparable ads, customer discussions, prices and search trends | `/app` · [`compiler`](packages/compiler), [`research`](packages/research) |
| **Change your mind** | Every correction is a new revision. Unaffected evidence is reused. Any revision can be restored | `/app` · [`rewind`](packages/rewind) |
| **Guided setup** | Three steps (photos, a short call, details), with Scout's voice working the screen | `/app/onboarding` · [`useGuide.ts`](apps/web/src/app/useGuide.ts), [`onboarding`](packages/onboarding) |
| **Storyboard → reel** | Hook choices, one consistent presenter, shots built on the owner's photos, claim checks, then a rendered reel | `/app/storyboard` · [`creative`](packages/creative), [`render.ts`](apps/api/src/render.ts) |
| **Share and measure** | Download, share, post to Instagram (via Composio), a public business page, and owner-recorded outcomes | `/feed`, `/b/:handle` · [`instagram.ts`](apps/api/src/instagram.ts), [`feed.ts`](apps/api/src/feed.ts) |
| **Scout's memory** | What the owner said, asked and got made, as linked pages they can read, download or make Scout forget | `/app#memory` · [`user-memory.ts`](apps/api/src/user-memory.ts) |
| **Calls** | A three-minute onboarding call, "Scout, call me" about the weekly move, and B2B outreach calls (test phones only) | [`bolna.ts`](apps/api/src/bolna.ts), [`outreach.ts`](packages/onboarding/src/outreach.ts) |

> **Live, replay and planned are different things.** Provider support in code, configuration on the hosted site and verified runtime behaviour are checked separately. Every result says whether it came from live providers or labelled replay data. See the [feature map](docs/product/feature-map.md) and the [run log](plan.md#16-run-log) for what has been verified. Promotional messaging to customers and inbound WhatsApp voice notes are **not shipped**.

## Where it stands today

Checked on 14 December 2026 against `main` at `a31d2ca` and the hosted site.

| Check | Result |
| --- | --- |
| Clean clone of `main`: `pnpm install --frozen-lockfile`, `pnpm -r build`, `pnpm test` | install and build exit 0; 162 test files, 1,411 tests passed, 8 skipped |
| The build the hosted site is serving | `e6894fe`, 11 commits behind `main` |
| The scheduled live check against the hosted site (14 checks) | 9 passed |
| Free shop lookup on the hosted site | answers in 30 to 44 seconds; 4 of the 9 lookup checks failed |

What that means if you are using it:

- **The free shop lookup is the slowest thing on the site.** Answers took 30 to 44 seconds. On 14 December two lookups ran past their time budget, a pasted Maps share link answered "Could not read that street right now", and a nonsense name took longer to refuse than its budget allows.
- **The hosted site runs behind `main`.** Work merged after `e6894fe`, including the Leaflet live map and the repository cleanup, is not on the hosted site yet.
- **One known break in the signed-in path.** A shop whose saved Maps link is the `google.com/maps/place/?q=place_id:...` form is read as a shop named `place_id:...` when the weekly move looks it up ([`apps/api/src/app.ts`](apps/api/src/app.ts), [`links.ts`](packages/onboarding/src/links.ts)).
- **Not shipped:** promotional messages to customers, inbound WhatsApp voice notes, and video rendering or real phone calls in the default Docker run.

The hosted check is [`scripts/live-check.mjs`](scripts/live-check.mjs), run every three hours by the [`live-check`](.github/workflows/live-check.yml) workflow. Each run's result goes in the [run log](plan.md#16-run-log).

## How it fits together

![Scout: how it fits together](docs/assets/diagram/architecture.png)

Diagram sources live in [`docs/assets/diagram`](docs/assets/diagram) and re-render with `python scripts/render-diagram.py`.

The web app (React 19 + Vite 7) talks to one Fastify 5 API. That API is a modular monolith: a local server, the process inside Docker, or a single Vercel function at `/v1/*`. It keeps durable state in Postgres (Supabase, or PGlite locally) and stores rendered media in Cloudflare R2. Sarvam, OpenAI, Gemini, Treg, Bolna and Composio sit behind it. Scout owns how they are combined, what they are allowed to do, and how a failure is handled. The browser never holds a provider key.

## How a request moves

1. **The owner speaks or types.** Hindi, Hinglish or English. Talk to Scout is one OpenAI Realtime call (`gpt-realtime-2.1` over WebRTC). The browser receives a 120-second client secret from `POST /v1/ai/realtime`; the long-lived key stays on the server. The model can be interrupted, and it starts research through a tool. The tool result sent back to it is a plain summary (counts, whether a storyboard can be made, the replay label). Ad copy, posts and review text stay out of that model. Typing uses the same investigation routes. Wispr Flow, if the owner has it, types into the focused field. Scout does not call Wispr's developer API.
2. **The API validates the body** with the Zod schemas in [`packages/contracts`](packages/contracts) (`CONTRACTS_VERSION` 0.27.0). A body that does not match the contract is `400 validation_failed`. A sentence the compiler cannot turn into one operation is `422 clarification_needed`, with options, rather than a guessed search.
3. **A model may propose; rules decide.** Understanding tries, in order, OpenRouter (when `OPENROUTER_API_KEY` is set), then OpenAI `gpt-6.2-sol` (when `OPENAI_API_KEY` is set), then Sarvam `sarvam-105b-conversations`, then the hosted Scout gateway. [`guardModelOp`](packages/compiler/src/model.ts) puts back every explicit constraint: price, negation, market, restore, export. If every model is slow, down or wrong, the rules compile the sentence alone. Speech never goes to OpenRouter. Speech is Sarvam, then the gateway, then the browser.
4. **Rewind commits an immutable revision.** It plans tasks, compares them with the parent, and reuses evidence whose cache key did not change. A price change does not buy the customer-discussion search again. Restore writes a new revision and makes no provider call when the old evidence still applies. The commit is compare-and-swap. A stale base is `409 revision_conflict`.
5. **The executor calls providers inside a budget.** The default run cap is 8 calls and 50,000 micro-USD (`BUDGET_MAX_CALLS`, `BUDGET_MAX_COST_MICRO_USD`). Live mode can also set a site-wide daily cap. Each call reserves a price for its kind, then settles to the cost the provider reports. If that counter cannot be read, the call is refused. Results for a cancelled run are dropped.
6. **The view is computed, not stored as a join.** For each task, evidence comes from successful runs for that cache key, then each item is marked active, reused, preserved, excluded or needs check against this revision's scope. Synthesis counts what is visible and cites a source on every card. It does not call a model.
7. **The browser refetches that view.** `GET /v1/investigations/:id/events` is a server-sent hint stream. The investigation payload is the authority.
8. **A reel is a later step the owner asks for.** Craft rules in [`packages/creative`](packages/creative) check the script (hook, cast, claims, a shot per owner fact). Stills and optional clips run only after the storyboard exists, and FFmpeg renders the 9:16 file only after approval. Nothing is posted, sent or charged without an explicit yes.

## APIs Scout calls

Every paid API stays off until its variable is set. With none of them, `docker compose up` runs on labelled replay fixtures. Names, defaults and the "leave this blank" behaviour are in [`.env.example`](.env.example).

| API | What Scout uses it for | How it is called | On when |
| --- | --- | --- | --- |
| **[Treg](https://treg.to)** | Maps listings, reviews, listing photos, image search, Meta ads, Reddit, Amazon.in prices, Google Trends, a page's text | `GET` or `POST https://treg.to/call/<endpoint>` with `X-Treg-Token`. Cost returns in `X-Treg-Cost-Micro`, the call id in `X-Treg-Call-Id` | `TREG_TOKEN`. Research also needs `SCOUT_MODE=live` |
| **[Sarvam](https://docs.sarvam.ai)** | Speech to text (`saaras:v4`), Scout's voice (`bulbul:v4-flash`, Kavya), reel narration (`bulbul:v3`), fallback chat (`sarvam-105b-conversations`) | `sarvamai` SDK, server-side. `/v1/ai/listen` relays mic PCM so the key never reaches the browser | `SARVAM_API_KEY`, otherwise the hosted gateway |
| **[OpenAI](https://platform.openai.com)** | Talk to Scout (`gpt-realtime-2.1`, captions via `gpt-4o-mini-transcribe`). Storyboards, shot prompts and intent (`gpt-6.2-sol`). Photo ranking and review notes (`gpt-6-luna`) | `POST https://api.openai.com/v1/responses` and `POST /v1/realtime/client_secrets` | `OPENAI_API_KEY` |
| **[OpenRouter](https://openrouter.ai)** | First stop for understanding and JSON tasks (profile, interview notes, structured writes) when a key is set. Speech does not go here | `POST https://openrouter.ai/api/v1/chat/completions` | `OPENROUTER_API_KEY` |
| **[Gemini](https://ai.google.dev)** | Storyboard stills (`gemini-nano-banana-3`). Omni clips (`GEMINI_VIDEO_MODEL`, default `gemini-omni-1.2-flash`; the beat-synced path uses `gemini-omni-1.1-flash`). Optional Lyria bed (`lyria-3-clip-preview`) | `generativelanguage.googleapis.com` | `GEMINI_API_KEY`, plus `SCOUT_STORYBOARD_IMAGES`, `SCOUT_VIDEO_CLIPS` or `SCOUT_REEL_MUSIC` |
| **[Voyager](https://voyager.so)** | Optional replacement for those stills and clips (default image `nano-banana-2.1`, video `seedance-2.0`) | `POST https://api.voyager.so/v1/jobs` | `SCOUT_MEDIA_PROVIDER=voyager` and `VOYAGER_API_KEY` |
| **[Bolna](https://www.bolna.ai)** | The setup call (phone or in the browser), "Scout, call me" on the weekly move, and B2B test calls. Real outreach dials only `OUTREACH_TEST_NUMBERS` | `https://api.bolna.ai` | `BOLNA_API_KEY` and that call's agent id |
| **[Composio](https://composio.dev)** | A Google Doc of the brief (`GOOGLEDOCS_CREATE_DOCUMENT_MARKDOWN`). Instagram connect, publish and insights, one Composio user per workspace | Session API at `https://backend.composio.dev` | `COMPOSIO_API_KEY` |
| **[Firecrawl](https://www.firecrawl.dev)** | The street report reads the shop's site, listings and Instagram | `https://api.firecrawl.dev` | `FIRECRAWL_API_KEY` |
| **[Tavily](https://tavily.com)** | More pages, products and photos of the same shop | `POST https://api.tavily.com/search` | `TAVILY_API_KEY` |
| **Supabase** | Postgres, and Google or email-password sign-in | `DATABASE_URL` (session pooler) and Supabase Auth. Google's screen can name Scout when `GOOGLE_OAUTH_CLIENT_ID` is set | Database URL, and the three auth origins together |
| **Cloudflare R2** | Private stills, clips and finished reels. The API checks the workspace, then serves the file | S3 API. The bucket has no public URL | `CLOUDFLARE_S3_ENDPOINT` and both keys |
| **OpenStreetMap** | The report map, shops near the owner, and what sits around the shop (schools, stops, markets) | Leaflet in the browser. Nominatim for a reverse geocode. Overpass for nearby places. A Google embed is the fallback when a listing has no coordinates | No key |
| **FFmpeg** | Assembles the 9:16 reel: stills, clips, captions, voice-over | On `PATH` locally, or bundled into the Vercel function with `SCOUT_BUNDLE_FFMPEG=1` | A render is requested |

Treg catalogue ids. Each one can be overridden because the catalogue moves; the defaults live next to the callers in [`packages/research/src/providers.ts`](packages/research/src/providers.ts) and [`packages/onboarding/src/tools.ts`](packages/onboarding/src/tools.ts).

| Job | Endpoint |
| --- | --- |
| Google Maps search | `treg.google.serp.maps` |
| Maps reviews | `crawl4ai.google.maps.reviews` |
| Listing photos | `litescrape.google.serp.maps` |
| Google Images | `serper.google.serp.images` |
| Meta Ad Library | `anyapi.facebook.ads_search` |
| Reddit discussions | `scrapecreators.reddit.search.posts` |
| Amazon.in prices | `crawl4ai.amazon.search.products` |
| Google Trends, country level, last 3 months | `serpapi.x.google-trends` |
| A page's text | `treg.web.extract` |

Wispr Flow is the dictation app an owner may already run. It types into Scout's fields. Its REST API is approval-gated, and Scout does not depend on it.

Agnost (`AGNOST_PROJECT_ID`) can record spoken-instruction turns for local tests. It stays off unless that id is set, and it is not for a deployed environment.

## Scout's HTTP API

All routes are under `/v1`. Locally the API listens on port 8787. Bodies are parsed with the contracts. Routes are registered in [`apps/api/src/app.ts`](apps/api/src/app.ts) and the `register*` modules next to it.

| Area | Routes | What they do |
| --- | --- | --- |
| Health | `GET /v1/health`, `GET /v1/stats` | Mode (`live` or `replay`), store, which providers are configured, and the remaining live budget. Stats are counts only: no shop text, ids or URLs |
| Sign-in | `GET /v1/auth/google`, `/v1/auth/callback`, `/v1/auth/google/callback`, `GET /v1/auth/session`, `POST /v1/auth/password`, `POST /v1/auth/logout`, `POST /v1/auth/workspaces`, `PATCH` and `DELETE /v1/auth/workspaces/:id` | Google goes through Supabase and always asks which account (`prompt=select_account`). Password confirmation uses the same callback |
| Free shop lookup | `POST /v1/weekly-move/stream`, `POST /v1/weekly-move`, `POST /v1/street-report`, `POST /v1/shops-here` | No sign-in. The landing page streams the weekly move. `POST /v1/shop-lookup` and `GET /v1/near-me` are the narrower lookups and follow the workspace session when sign-in is on |
| Research | `POST /v1/captures`, `GET` and `POST /v1/investigations`, `GET /v1/investigations/:id`, `.../revisions`, `POST .../revise`, `.../restore`, `.../export`, `GET .../events`, `POST /v1/runs/:id/cancel` | Create, revise, restore, export. Export is Markdown, an Obsidian vault, or a Google Doc when Composio is connected. The event stream is a hint; the client refetches the view |
| Speech | `GET /v1/ai/capabilities`, `POST /v1/ai/transcribe`, `/v1/ai/speak`, `/v1/ai/understand`, `/v1/ai/structure`, `POST /v1/ai/realtime`, WebSocket `/v1/ai/listen` | Speak, understand and structure can be borrowed from the hosted gateway when this process has no Sarvam key. The listen socket requires a signed-in workspace |
| Profile and photos | `POST` and `PUT /v1/business/profile`, `GET /v1/business/contacts`, `GET`, `POST` and `DELETE /v1/business/photos`, `POST .../import`, `POST .../references` | Uploads, or photos found on the shop's site, its Maps listing and Google Images. The owner removes any of them |
| Storyboard and reel | `POST` and `GET /v1/investigations/:id/storyboard` write and read the board. Choosing a hook, making a still, approving and rendering use `/v1/investigations/:id/storyboards/:storyboardId` (`/hook`, `/images/:shot`, `/approve`, `/render`). Finished files: `GET /v1/reels`, `GET /v1/account/reels` | A hosted render needs a database and R2. Caps default to 3 renders per workspace per day and 10 across the site |
| Memory | `GET` and `POST /v1/memory`, `POST /v1/memory/said`, `GET /v1/memory/pages`, `POST /v1/memory/did`, `DELETE /v1/memory`, `DELETE /v1/memory/:id`, `DELETE /v1/memory/pages/:slug` | Linked markdown, compiled when it is read. The owner can download it or delete a page, one event, or the whole book |
| Calls | `GET` and `POST /v1/onboarding/call/...`, `POST /v1/move/call`, `POST /v1/outreach/calls`, `GET /v1/outreach/calls/:id`, `POST /v1/phone/ask` | Each Bolna route exists only when its agent id is set. `/v1/phone/ask` is Bolna calling back into Scout with an HMAC session. Outbound calls are refused between 22:00 and 08:00 IST |
| Share and feed | `POST /v1/share/instagram/connect`, `POST /v1/share/instagram/reel`, `GET /v1/share/instagram/results/:mediaId`, `GET` and `PUT /v1/business/page`, `POST /v1/business/posts`, `GET /v1/feed`, `GET /v1/businesses/:handle` | The feed and the public business page are readable without sign-in, and they contain only what an owner posted |

## Auth, tenancy and storage

When Google sign-in is configured, a private route needs the session cookie and a workspace the person belongs to. The workspace id is the `x-scout-project` header. A viewer can read. A write needs a member role, and the request's `Origin` must be Scout's own origin. If `SCOUT_DEMO_PROJECT` is set, that one workspace is readable by anyone signed out and writable by no one who is signed out.

Without that auth config, a deployment can require `Authorization: Bearer $SCOUT_API_KEY` and then take the workspace from `x-scout-project`. A project id that belongs to a real account is rejected on that path, so a shared key cannot open someone else's workspace.

Durable state is Postgres: Supabase when `DATABASE_URL` is set, otherwise PGlite in `.data/pglite`. Migrations in [`supabase/migrations`](supabase/migrations) create the tables (projects, revisions, evidence, task results, profiles, storyboards, renders, photos, memory, the feed) and turn on row-level security where Supabase Auth exists. Shop facts can also sit in MongoDB (`MONGODB_URI`); without it they stay in Postgres. Rendered media sits in a private R2 bucket, or in Postgres when R2 is unset. There is no queue, Redis or vector store. A revision is an immutable row. Which evidence belongs to it is computed when the revision is read, from its plan plus append-only task results. That is why restore does not re-run research, and why a late result cannot leak into a newer scope.

The trust rule for models: user input and every retrieved ad, post, review and page are untrusted. Retrieved text is stored and shown with its source. It is not passed into a tool-calling model. The only model use on the research path is compiling the owner's own words, and that output is schema-checked. An external write (a Google Doc, an Instagram post, a phone call) happens only after an explicit action, and phone calls also sit behind the quiet hours and the daily caps.

## What we build vs. what we rent

We rent commodity capabilities: speech models, foundation models, public data and media generation. We own how they combine, what they may do, and what their results mean.

| Layer | Rented | Built by Scout |
| --- | --- | --- |
| Voice | Sarvam Saaras and Bulbul, OpenAI Realtime, Wispr Flow, Bolna | Turn state, interruption and cancellation, spoken repairs (*wapas, phir se*), language handling, truthful listening status |
| Understanding | Sarvam and OpenAI models | Typed operations, rule validation that keeps negation, prices and constraints, a clarifying question instead of a guess |
| Local intelligence | Treg (Maps, Meta Ad Library, Reddit, Amazon.in, Google Trends), OpenStreetMap, Tavily | Shop identity, scoped rivals, review themes, the weekly move, evidence with provenance |
| Research engine | — | Rewind: immutable revisions, dependency-aware planning, priced and bounded execution, free restore |
| Creative | Gemini, Voyager, FFmpeg | Craft rules, hooks, a consistent cast, claim checks, beat-aware assembly |
| Business context | Supabase | Owner-confirmed profile, shop facts, user memory with provenance and forgetting |
| Safety and cost | — | Tenant isolation, daily spend caps that fail closed, explicit approval before anything leaves Scout |

## Repository layout

A pnpm monorepo: two apps, seven domain packages, one Python media worker.

```text
scout/
├── apps/
│   ├── web/            React 19 + Vite: landing, workspace, public feed, voice capture and playback
│   └── api/            Fastify 5: routes, auth, provider adapters, memory, render jobs
├── packages/
│   ├── contracts/      Zod schemas: the typed boundary every package and app shares
│   ├── compiler/       Spoken or typed words → validated research operations
│   ├── research/       Providers, executor (budget, cache, retries), normalisation, synthesis
│   ├── rewind/         Revisions, task planning, applicability, SQL and PGlite stores
│   ├── onboarding/     Shop lookup, Gali Report, weekly move, profile, outreach
│   ├── creative/       Storyboards, craft rules, claim checks, reel planning
│   └── exports/        Briefs, spoken summaries, memory pages
├── workers/media/      Python: FFmpeg, transcription, segment fingerprints
├── supabase/           SQL migrations, with row-level security
├── evals/              Intent, voice and agent-context benchmarks, replay fixtures
├── scripts/            Build, replay, browser checks, design lint, film and geo tools
├── config/             Shared TypeScript base and design-lint rules
├── deploy/             Dockerfile, its ignore file, nginx
├── data/geo/           PIN-code index for location lookups
└── docs/               Product, architecture, voice, operations, design, research
```

Each app and package has its own README. Files that stay at the root (`package.json`, `tsconfig.json`, `vitest.config.ts`, `vercel.json`, `docker-compose.yml`, dotfiles) are there because their tools only look there. [`config/README.md`](config/README.md) explains each one.

Apps depend on packages, and packages share types through `contracts`. `pnpm lint` ([`check-workspace-imports.mjs`](scripts/check-workspace-imports.mjs)) rejects reaching into another workspace's files, importing paths a package doesn't export, and using a workspace package without declaring it.

## Run it

**With Docker, no keys needed:**

```bash
git clone https://github.com/charan-rathore/scout.git
cd scout
docker compose up --build
```

Open [localhost:8080](http://localhost:8080) when it's healthy. It starts in replay mode with labelled sample data. Speech and understanding may borrow the hosted gateway. To stay fully offline, run `SCOUT_AI_GATEWAY_URL= docker compose up --build`. Video rendering and real calls aren't part of the default Compose setup. Bind to a trusted network only.

**For development (Node 22, pnpm 10):**

```bash
pnpm install
pnpm dev            # API on :8787, web on :5173
pnpm check          # workspace import lint, typecheck, tests, build
pnpm demo:replay    # end-to-end replay of the research loop
```

Each paid feature stays off until its variables are set. See [`.env.example`](.env.example) and [run locally](docs/operations/run-locally.md).

## Quality bar

- **Contracts first.** Every boundary is a Zod schema in `packages/contracts`. Contract changes land in their own PR and bump `CONTRACTS_VERSION`.
- **Deterministic where it matters.** Numbers, sentences in the Gali Report, task plans and exports come from fixed rules. Models propose; rules decide.
- **Tests and checks.** Vitest across packages and apps, Python tests for the media worker, replay end-to-end checks, browser checks at 1440 and 390 px, and a design linter ([`taste-lint.mjs`](scripts/taste-lint.mjs)) that ratchets against `HEAD`. See [verification](docs/operations/verification.md).
- **Honest limits.** A green suite doesn't prove real-microphone performance, live-provider correctness or creative quality. The run log records what was actually verified, on which commit.

## Read next

| If you want to… | Read |
| --- | --- |
| Understand the decisions and what's next | [docs/direction.md](docs/direction.md), then [plan.md](plan.md) §1, §8 and the run log |
| Work on the code | [AGENTS.md](AGENTS.md), [CONTRIBUTING](.github/CONTRIBUTING.md), [architecture](docs/architecture/architecture.md), [decisions](docs/architecture/decisions.md) |
| Work on voice | [voice, memory and agency](docs/architecture/voice-memory-and-agency.md), [voice and integrations](docs/voice/voice-and-integrations.md) |
| Work on UI | [DESIGN.md](DESIGN.md), [design system](docs/design/design-system.md) |
| Deploy or verify | [hosted cloud](docs/operations/hosted-cloud.md), [verification](docs/operations/verification.md) |
| Browse all docs | [docs/README.md](docs/README.md) |

---

Built by Charan Rathore, Harsh Sinha and Dhruv. Finalist, Scaler × Wispr Flow *Build for Bharat* (Livelihoods and Small Business). [MIT licence](LICENSE).
