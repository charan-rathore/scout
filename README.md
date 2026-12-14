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

The web app (React 19 + Vite) talks to one Fastify API (a modular monolith that runs as a single Vercel function). The API keeps durable state in Postgres (Supabase, or PGlite locally) and stores rendered media in Cloudflare R2. Sarvam, OpenAI, Gemini, Treg, Bolna and Composio are providers behind it. Scout owns the decisions about how they're combined, what they're allowed to do, and how their failures are handled.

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
