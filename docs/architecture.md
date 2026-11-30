# Architecture

A modular monolith (one Node API + one static web app) plus an offline Python worker. One database. No queues, caches or vector stores beyond what's listed here. For implementation tradeoffs and evaluation, see [Research](research.md).

## How it fits

![How something you noticed becomes a reel that brings you customers](images/architecture.png)

The numbers match the picture. Solid lines work today (replay and live modes); dashed lines are being built.

| Step | What happens | Where |
| :---: | :--- | :--- |
| **A** | Before you ask, Scout turns your website or Google Maps link into a business profile you confirm. Every field says where it came from. | `packages/onboarding`, `apps/web/src/app/BusinessProfile.tsx` |
| **1** | You notice something: a reel, an ad, a post. You pause on the moment that caught your eye. | `apps/web` capture tray |
| **2** | You say what you thought, in Hindi, English or Hinglish (Wispr Flow dictation or Sarvam speech-to-text). | `apps/web`, `apps/api` |
| **3** | Scout turns the sentence into a plan. The model proposes; fixed rules decide the market, the searches and the budget. Two agents search: the market scout (comparable ads, prices) and the customer ear (what buyers say). | `packages/compiler`, `packages/research` |
| **4** | Results come back through Treg from Meta Ad Library, Reddit and Amazon.in, each pinned with time and cost. | `packages/research` |
| **5** | The evidence board counts what the sources show and links every card to its source. Change your mind out loud and only the part that changed re-runs. | `packages/rewind`, `apps/web` |
| **6** | The creative studio writes the brief and storyboard, then the reel: a hook from the strongest verified claim, music on the beat (Lyria), shots (Gemini Omni), cut with ffmpeg. | `packages/creative`, `apps/api/src/render.ts` |
| **7** | *Building now.* Connect Instagram once; Scout posts the reel for you. | not built yet |
| **8** | *Building now.* Scout reads comments and DMs and feeds them to the customer ear: what people ask for, what they complain about. | not built yet |
| **9** | *Building now.* Scout tells you what to make next, with the replies that point to it. | not built yet |

The diagram is drawn by `scripts/architecture-diagram.py` (run it, then render the SVG to PNG). Brand marks come from simple-icons; Wispr Flow and Scaler marks were supplied by the team; the screens along the bottom are real captures from the recorded replay.

## Diagram

```mermaid
flowchart LR
  subgraph Client["Untrusted: user's device"]
    W[Wispr Flow dictation<br/>types into any field]
    X[Browser side panel<br/>EXT-01, planned]
    UI[apps/web<br/>landing + workspace]
  end

  subgraph API["Trusted: apps/api (Fastify)"]
    G[Gateway<br/>project scope, API key,<br/>Zod validation]
    C[AI understanding<br/>model proposes → rules verify → rules fallback]
    R[Rewind<br/>plan · CAS commit · runs ·<br/>applicability · views]
    E[Executor<br/>budget · timeout · retry ·<br/>dedupe · cache]
    S[Synthesis + price join<br/>deterministic]
    O[Exports<br/>brief · Obsidian · Docs]
    B[Event bus → SSE]
  end

  subgraph Ext["Untrusted data: external providers"]
    T[Treg /call/&lt;endpoint&gt;<br/>ads · Reddit · prices]
    P[Replay fixtures<br/>labelled]
    CO[Composio → Google Docs]
  end

  DB[(Postgres<br/>Supabase or PGlite)]
  MW[workers/media<br/>FFmpeg · WhisperX · segments]

  W --> UI
  X --> UI
  UI -- HTTPS JSON --> G --> C --> R
  R --> E --> T
  E --> P
  E -- publish task result --> R
  R <--> DB
  R --> S --> UI
  R --> O --> CO
  E --> B -- progress hints --> UI
  MW -- fingerprint JSON --> DB
```

## Component responsibilities

| Component | Owns | Must never |
|---|---|---|
| Gateway | auth, project scoping, body validation | trust a client-supplied project for another tenant's ids |
| Compiler | user words → `ResearchOp` or a clarification | drop an explicit constraint; read retrieved content |
| Rewind | every state transition: revisions, runs, task results, views | mutate a committed revision; accept results for a closed run |
| Executor | provider calls within budget | write state except through `rewind.publishTaskResult` |
| Providers | one task + scope → normalised evidence | invent a URL, a price or a brand origin |
| Synthesis | counts and proposals over visible evidence, each with sources | present a pattern as a market fact or a hypothesis as a result |
| Exports | deterministic files from a revision view | call a model for formatting; publish without a user action |
| Media worker | authorised media → fingerprint | process media without consent; claim labels are facts |

## Trust boundaries

1. **Client → API:** everything is validated with the contracts. The project comes from a header today (shared API key optional); Supabase Auth replaces it (SEC-01).
2. **API → providers:** outbound only, with budgets. Responses are parsed defensively (`findRows`), normalised, and stored as data.
3. **Retrieved content → models:** never. The only model use is compiling the user's own instruction, and its output is schema-validated and guarded.
4. **API → external workspaces:** only on an explicit user click (Make the brief / Send to Google Docs).

## Why evidence applicability is derived, not stored

A revision stores its scope and its task plan (each task's cache key). Task results are append-only rows linking a run, a cache key and evidence ids. A revision's view is computed as:

```
for each task in revision.plan:
    evidence(task.cacheKey) from successful, non-cancelled runs
    + (if the task re-ran) the parent revision's evidence for that task, re-checked
then each item → checkApplicability(item, revision.scope)
      → active | reused | preserved | excluded | needs_check
```

Consequences: revisions are immutable for free, restore costs nothing, late results can't leak into a newer scope, and excluded evidence stays in history.

## Public, content-free totals

`GET /v1/stats` returns only counts and sums (investigations, revisions, runs, searches, cache hits, reused tasks, spend, evidence per kind). No text, ids or URLs, asserted by tests. It is cached for 2 s in-process so the landing page's live board costs at most one aggregate query every 2 s per instance.

## Cache keys

`taskCacheKey(kind, scope)` = kind + sha256 of the **normalised** scope fields that task reads (`TASK_DEPENDENCIES`). Customer discussions don't read `priceMax`, so a price change leaves their key, and their evidence, untouched. The executor's response cache is keyed by `provider | cacheKey`, scoped per project, and persisted in Postgres (`research_cache`, 6 h TTL) so restarts and extra instances don't pay twice. A user may lower the per-run call cap; the server cap always applies, and each run records the limits it was held to.
