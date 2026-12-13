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

## How it fits together

![Scout system architecture](docs/assets/diagram/architecture.png)

The web app (React 19 + Vite) talks to one Fastify API (a modular monolith that runs as a single Vercel function). The API keeps durable state in Postgres (Supabase, or PGlite locally) and stores rendered media in Cloudflare R2. Sarvam, OpenAI, Gemini, Treg, Bolna and Composio are providers behind it. Scout owns the decisions about how they're combined, what they're allowed to do, and how their failures are handled.

## Inside Scout

The diagrams below cover what has been added since the architecture picture above. Source files are linked under each one.

### 1. The owner's path

From a free lookup on the landing page to a reel and its results. Every step can be done by voice or by typing.

```mermaid
flowchart LR
  subgraph Free["Free, no sign-in"]
    A["Say or type a shop<br/>name + area, address or Maps link"] --> B["Confirm the match<br/>on a live map"]
    B --> C["Gali Report<br/>street, rivals, review themes"]
    C --> D["This week's move<br/>one product, its reasons"]
  end
  subgraph Workspace["Signed in"]
    E["Guided setup<br/>photos → call → details"] --> F["Talk to Scout<br/>sourced research"]
    F --> G["Change your mind<br/>new revision, reuse evidence"]
    G --> F
    F --> H["Storyboard<br/>hooks, cast, claim check"]
    H --> I["Reel<br/>stills or motion, voice-over, captions"]
  end
  subgraph Out["After the reel"]
    J["Download · share · Instagram"] --> K["Owner records results"]
    K -. "next week's move starts here" .-> F
  end
  D -- "sign in" --> E
  I --> J
```

[`Landing.tsx`](apps/web/src/landing/Landing.tsx) · [`Workspace.tsx`](apps/web/src/app/Workspace.tsx) · [`SetupSteps.tsx`](apps/web/src/app/SetupSteps.tsx) · [`Storyboard.tsx`](apps/web/src/app/Storyboard.tsx) · [`CampaignOutcome.tsx`](apps/web/src/app/CampaignOutcome.tsx)

### 2. One spoken turn

Four ways in, one path through. A model may *propose* an operation, but fixed rules validate it before anything runs or costs money. Retrieved web content never reaches a tool-calling model.

```mermaid
flowchart TB
  subgraph In["Ways in"]
    V1["Live listening<br/>Sarvam Saaras streaming"]
    V2["Talk to Scout<br/>OpenAI Realtime over WebRTC"]
    V3["Dictation or typing<br/>Wispr Flow, keyboard"]
    V4["Phone call<br/>Bolna agent"]
  end
  V1 & V2 & V3 & V4 --> U["Understand<br/>model proposes a typed operation"]
  U --> R{"Rules check<br/>negation, prices, scope,<br/>shop, language"}
  R -- "unclear" --> Q["Ask one question"]
  R -- "valid" --> Run
  subgraph Run["Run and answer"]
    direction LR
    P["Plan<br/>which research<br/>tasks to run"] --> X["Executor<br/>budget, deadline, cache,<br/>dedupe, daily spend cap"]
    X --> EV["Evidence<br/>source, date, scope<br/>on every item"]
    EV --> S["Synthesis<br/>deterministic counts<br/>and claims"]
    S --> Y["Reply<br/>cards on screen +<br/>Sarvam Bulbul voice"]
  end
```

[`compiler`](packages/compiler/src) · [`ai/realtime.ts`](apps/api/src/ai/realtime.ts) · [`listen-relay.ts`](apps/api/src/listen-relay.ts) · [`phone.ts`](apps/api/src/phone.ts) · [`executor.ts`](packages/research/src/executor.ts) · [`live-guard.ts`](apps/api/src/live-guard.ts)

### 3. Change your mind (Rewind)

Revisions are immutable. Each research task is cached by a hash of the scope fields it actually reads, so a correction re-runs only what it affects.

```mermaid
flowchart LR
  R1["Revision 1<br/>premium gift boxes"] -- "owner: only under ₹500,<br/>keep the customer research" --> D["Diff the scope<br/>changed: priceMax"]
  D --> T1["comparable ads<br/>reads priceMax → re-run"]
  D --> T2["price check<br/>reads priceMax → re-run"]
  D --> T3["customer discussions<br/>doesn't → reused"]
  D --> T4["search trends<br/>doesn't → reused"]
  T1 & T2 & T3 & T4 --> R2["Revision 2<br/>each card marked active, reused,<br/>preserved or excluded"]
  R2 -. "restore is free:<br/>it creates revision 3" .-> R1
```

[`rewind/src/scope.ts`](packages/rewind/src/scope.ts) · [`rewind/src/plan.ts`](packages/rewind/src/plan.ts) · [`rewind/src/applicability.ts`](packages/rewind/src/applicability.ts)

### 4. From a decision to a reel

Scout works like a director on a real shop: the shop's own photos first, one presenter and one voice across every shot, and claims checked against evidence. A change to one shot doesn't re-make the others.

```mermaid
flowchart LR
  E["Evidence +<br/>owner facts + memory"] --> W["Storyboard writer<br/>craft rules, hook options,<br/>one cast for the whole reel"]
  PH["Owner uploads,<br/>website and listing photos"] --> W
  W --> CK{"Claim check<br/>drop what evidence<br/>can't back"}
  CK --> AP["Owner approves"]
  AP --> ST["Stills per shot<br/>Gemini or Voyager,<br/>with reference photos"]
  ST --> MO["Optional motion<br/>image to video"]
  ST & MO --> RD["FFmpeg render<br/>Bulbul voice-over, captions,<br/>dissolves, 9:16"]
  RD --> R2[("R2<br/>private reel storage")]
```

[`creative/src/craft.ts`](packages/creative/src/craft.ts) · [`creative/src/storyboard.ts`](packages/creative/src/storyboard.ts) · [`creative/src/checks.ts`](packages/creative/src/checks.ts) · [`storyboard-images.ts`](apps/api/src/storyboard-images.ts) · [`omni.ts`](apps/api/src/omni.ts) · [`render.ts`](apps/api/src/render.ts) · [storyboard skill](.claude/skills/scout-storyboards/SKILL.md)

### 5. What Scout remembers

What the owner says and what Scout produces are kept in **separate fields**, so a script Scout wrote is never read back as a fact about the shop. There's no vector store and no scheduled job: pages are compiled when they're read.

```mermaid
flowchart LR
  subgraph Capture["Captured from each API route"]
    S1["Owner's words<br/>requests, corrections, call transcripts"]
    S2["What happened<br/>profile edits, approvals, posts, results"]
    S3["What Scout made<br/>scripts, pictures, reels"]
  end
  S1 & S2 & S3 --> L[("memory_events<br/>append-only, per workspace,<br/>phone numbers and emails removed")]
  L --> C["Compile on read<br/>newest fact wins, older kept as replaced"]
  F["Shop facts +<br/>business profile"] --> C
  C --> P["Linked pages<br/>download as Obsidian zip"]
  C --> G["Digest<br/>stated facts, things not to show"]
  G --> W["Storyboard writer"]
  P -- "forget one fact, call,<br/>ad or everything" --> L
```

[`memory-capture.ts`](apps/api/src/memory-capture.ts) · [`memory-log.ts`](apps/api/src/memory-log.ts) · [`user-memory.ts`](apps/api/src/user-memory.ts) · [`MemoryBook.tsx`](apps/web/src/app/MemoryBook.tsx) · [user memory design](docs/architecture/user-memory.md)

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
