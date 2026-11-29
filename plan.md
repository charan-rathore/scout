# Scout: implementation plan (living document)

> **Every agent and human reads this first, and updates it before ending a run.**
> Claude, Codex, ChatGPT and teammates all work from this file, not from chat history.
> Rules for editing it are in [§12](#12-collaboration-protocol). The newest run is at the top of the [run log](#16-run-log).

**Product:** Scout: turn what you notice into what you know.
**Event:** Scaler × Wispr Flow, Build for Bharat. Round 1 closes 29 Nov 2026, 23:59 IST · Round 2 build due 30 Nov · shortlist 2 Dec · on-campus finale 13 Dec *(dates as shown on our dashboard; re-check before relying on them).*
**Repo:** https://github.com/charan-rathore/scout (public, MIT) · **Owner:** Charan Rathore · **Collaborator:** Harsh Sinha (`harshsinha-12`, invite pending, see §15)

---

## 0. How to use this file

1. Read §1 (status) and the last three run-log entries.
2. Pick a backlog item in §8 whose status is `todo` and whose dependencies are `done`. Put your name in its **Owner** cell and set it to `doing` in the same commit as your first change (this is the lock).
3. Work on a branch named `<owner>/<ID>-short-name` (e.g. `codex/EXT-01-side-panel`).
4. Meet the item's acceptance criteria. Run `pnpm check` (typecheck + tests + build) and `cd workers/media && pytest` if you touched Python.
5. Before you stop: update the item's status, add a run-log entry (§16) saying what changed, how you verified it, and what's next or blocked. Never mark something `done` that you did not verify.

Status values: `todo` · `doing` · `review` (PR open) · `done` (merged and verified) · `blocked` (say why).

---

## 1. Status at a glance

| Area | State | Verified by |
|---|---|---|
| Contracts (Zod) | **done** v0.1.0 | typecheck; every API body parsed at the boundary |
| Rewind engine (revisions, reuse, restore, idempotency, CAS, cancellation, stale-result guard, tenant isolation) | **done** | 20 invariant tests run on **both** MemoryStore and SqlStore (real Postgres via PGlite) |
| Intent compiler (EN / HI / Hinglish rules + model guard) | **done** for demo grammar | Benchmark A: 12/12 cases in `evals/intent/cases.json` |
| Research executor (budgets, timeouts, retries, dedupe, cache, partial results) | **done** | executor tests incl. cancellation and budget exhaustion |
| Treg adapter | **token works; 1 of 3 endpoints called live** | Reddit search returned real posts, $0.0019 (29 Nov). Ads ($0.002) and Amazon ($0.0135) are priced in the catalogue but **not yet called live**. Contract test with mocked HTTP. |
| Replay mode | **done** | synthetic fixture, labelled `replay` end to end |
| Synthesis (patterns + hypotheses, deterministic) | **done** | tests assert every insight cites ≥1 source |
| Exports: brief Markdown, Obsidian vault, JSON Canvas | **done** | tests; vault zips in the browser |
| Google Docs via Composio | **written, not live-called** | falls back to Markdown with a reason. Needs key + linked account (PROV-04) |
| API (Fastify) + SSE progress | **done** | end-to-end journey test over HTTP; manual smoke on PGlite |
| Supabase schema + RLS | **applied** to a real Supabase project (12 tables, RLS on all, 9 select policies) | applied transactionally via the Session pooler (direct host is IPv6-only). Not yet verified: user A cannot read user B (DB-02 test); API running against it (DB-01 AC) |
| Media Fingerprint worker | **segmentation + CLI done; WhisperX path untested on real media** | 5 pytest cases; needs an authorised sample + FFmpeg run (MF-02) |
| Web: landing v2 (Paper & Ink hero + rani "Set" camera story, jelly icon tiles, live board with globe, receipts, FAQ) | **done on branch `claude/WEB-06-landing-v2`** | screenshots at 1440 and 390 px, zero console errors; motion math unit-tested |
| Live board (`GET /v1/stats`, content-free totals) | **done** | API + store tests assert counts only, no text/ids/URLs |
| Provider response cache in Postgres (`research_cache`) | **done** | test: survives a new executor, project-scoped, expires |
| User search budget + per-run receipts | **done** | API test: user can lower, never raise, the cap; run records limits |
| `pnpm db:migrate` (Supabase / Postgres) | **done** | applied twice against a Postgres socket: applies once, then skips; RLS only where `auth` exists |
| PR process: CODEOWNERS, pr-hygiene (plan.md updated, PR size, contract bump, dependency review), automated review | **done**, branch protection **owner action** | workflows in `.github/`; see §15 |
| Web: workspace (capture context, ask, progressive evidence, history + restore, inspector, brief, vault download) | **done** against the real API (replay) | Playwright-driven run of the full journey, zero console errors |
| **Voice in/out (Round 2 core)**: mic (hi-IN / en-IN), live transcript, send-on-silence, spoken replies, spoken clarifications, replay label out loud, fallbacks | **done, scripted-speech verified** | `apps/web/test/voice.test.ts` (12) + 22-check Chrome run with a scripted SpeechRecognition (dev server and Docker). **Not yet tried with a human voice on a real mic (VOICE-02).** |
| Hindi / Devanagari understanding (`normalizeSpeech`) | **done** | Benchmark A 23 cases (11 new Hindi/regression), unit tests incl. number words and the verb "दो". Brand names in Devanagari not transliterated. |
| `docker compose up` with no .env / keys | **done** | built from scratch, healthy, 22/22 browser checks against http://localhost:8080, data survives API restart |
| Round 2 pitch deck (PDF) | **done, 18 pages** | text extracts with pdftotext; in the session artifacts, not the repo |
| Browser extension (side panel capture) | **todo** | EXT-01 |
| Deployment | **code ready, not live** | Vercel build (static web + `/v1` function) smoke-tested locally; waiting on the owner to import the repo on Vercel (connector 403). OPS-02 |
| Usability study | **todo** | EVAL-05 |

**Benchmark D (replay, synthetic fixture) from `pnpm demo:replay`:** a spoken revision made **2** provider calls where the same scope from scratch makes **3**, and restoring revision 1 makes **0**. This is a recorded-data result, not a live measurement. Re-run on a captured fixture before quoting publicly.

---

## 2. The product and the one journey we must nail

Indian small-business owners, creators and freelance marketers notice something while browsing (a hook, an objection, a competitor's angle) and lose it in the friction of screenshots, tabs and prompt-writing. Scout binds a spoken observation to what's on screen, researches it with bounded, source-linked calls, and lets the user change their mind without starting over.

**Demo journey (P0):** capture an ad → say *"Yeh opening interesting hai. Find similar Indian sunscreen ads and check whether customers actually complain about white cast."* → evidence arrives progressively → say *"Actually, focus on products below ₹500, but keep the earlier customer research."* → Scout shows the new scope, what was retained, what refreshed, what was set aside, and keeps revision 1 → export a source-linked brief.

The emotional beat: **the user changes their mind naturally and nothing restarts.**

---

## 3. Critical review of the original brief

### Cut or deferred (complexity that doesn't earn its place yet)
- **Separate packages for compiler / rewind / research / evidence / integrations**: kept as 5 small packages (`contracts`, `rewind`, `compiler`, `research`, `exports`) because they map to owners; "evidence" lives in `research/normalize.ts` and `rewind/applicability.ts`; integrations live with their callers. No empty packages.
- **LLM in the critical path**: the demo grammar is compiled by deterministic rules. A model is an optional fallback *only* when rules ask for clarification, and `guardModelOp` puts back any explicit constraint the model drops. Synthesis is deterministic counting. This removes the biggest live-demo risk (latency, cost, hallucination) and makes "explicit constraints never disappear" a tested invariant rather than a hope.
- **Event sourcing / CRDTs / Redis / vector DB / queues**: none. Revisions are immutable rows, evidence applicability is *derived* at read time from the plan + task results, so nothing ever needs rewriting. In-process response cache + Postgres `research_cache` table (ready, unused) are enough.
- **Bidirectional Obsidian sync, multiplayer, branching/merging**: P2.

### Contracts the brief was missing (now defined in `packages/contracts`)
- `TaskDecision` (run / reuse / preserve / skip + `changedDependencies`): the thing that makes revisions explainable.
- `Applicability` separate from `Evidence` (active / reused / preserved / excluded / needs_check), as the brief required.
- `ClaimType` (observation / anecdote / inferred_pattern / hypothesis) carried to UI and exports.
- `ExecutionMode` (live / replay) on every evidence record's provenance.
- Error envelope with `clarification_needed` (422) and `revision_conflict` (409).
- `ScoutEvent` with per-run `sequence` for SSE; client refetches authoritative state.

### Risks, ranked
1. **Treg data reality.** Meta's official Ad Library API only returns commercial ads delivered in the UK/EU (Treg's catalogue notes say so). India-only commercial ads need a scraping provider (AnyAPI / ScrapeCreators via Treg), which can break when Meta changes its page. *Mitigation:* endpoints are env-configurable; capture a real fixture early (PROV-02); replay mode is honest and labelled.
2. **Price data.** Ads don't carry prices. Scout joins ad brand → marketplace listing price (`reconcilePrices`) and marks anything unverified `needs_check`. Brand matching is by name; expect misses, never guesses.
3. **Wispr Flow integration.** The dictation app types into any focused text field, so our `<textarea>` works with zero code. Wispr also has a developer API (REST/WebSocket, 16 kHz PCM WAV), **access by approval only**. We don't depend on it (PROV-05).
4. **Brand-origin table** is small and hand-maintained. Unknown → `needs_check`.
5. **Media rights.** Fingerprint only owned, licensed or consented media. The sample is hand-written timings.
6. **Deploy shape.** Fastify needs a long-running host; SSE must survive the proxy. Polling fallback already exists.

### Most important demo blockers (in order)
PROV-01 Treg token → PROV-02 captured fixture → DEP-01..03 hosted URL → EXT-01 capture from a real page.

---

## 4. Architecture

Full diagram, trust boundaries and component responsibilities: **[docs/architecture.md](docs/architecture.md)**.

```
 Wispr Flow dictation ─┐                          (types into any text field)
 Browser / side panel ─┤ capture: URL, title, selection, playback second (frozen)
                       ▼
              ┌──────────────────── apps/api (Fastify) ─────────────────────┐
              │ auth + project scope → Zod validation                        │
              │ compiler (rules → optional model → guard) → ResearchOp       │
              │ Rewind: plan tasks, CAS-commit immutable revision            │
              │ executor: bounded provider calls ──► Treg (live) │ Replay    │
              │ publish evidence (refused if run cancelled)                  │
              │ view = plan + task results + applicability + price join      │
              │ synthesis (deterministic) · exports (MD / Obsidian / Docs)   │
              └───────────────┬──────────────────────────┬──────────────────┘
                              ▼                          ▼
                 Postgres (Supabase / PGlite)      SSE progress hints
                                                         ▼
                                     apps/web: landing + workspace (React/Vite)
 workers/media (Python, offline): FFmpeg → WhisperX → segments → fingerprint JSON
```

**Trust boundaries:** user input and every retrieved page/post/ad are untrusted data. Nothing retrieved is ever passed to a tool-calling model; the only model use is intent compilation of the *user's own words*, and its output is schema-validated and guarded. External writes (Google Docs) happen only on an explicit user action.

---

## 5. Repository map

```
apps/api            Fastify API: routes, SSE, Composio delivery, config      (owner: Claude)
apps/web            Vite + React: landing (/) and workspace (/app)           (owner: Charan + Claude)
packages/contracts  Zod schemas + types: the shared language                 (owner: Charan; changes need review)
packages/rewind     Revisions, planning, applicability, stores (memory, SQL) (owner: Claude)
packages/compiler   Intent rules, model guard                                (owner: Codex)
packages/research   Providers (Treg, Replay), executor, normalisers, synthesis (owner: Claude)
packages/exports    Brief Markdown, Obsidian vault, JSON Canvas              (owner: Codex)
workers/media       Python: FFmpeg + WhisperX + segmentation + CLI           (owner: Harsh, proposed)
supabase/migrations 0001_core.sql (portable) · 0002_supabase_rls.sql         (owner: Claude)
evals/intent        Benchmark A cases (JSON), run by vitest                  (anyone may add cases)
scripts/            demo-replay (Benchmark D), capture-fixtures (live → replay)
docs/               architecture, design system, providers + licensing, decisions, demo
```
Ownership is a proposal until Charan confirms it (§15).

---

## 6. Provider integrations: verified status

| Provider | What we use | What's verified | What isn't | Next |
|---|---|---|---|---|
| **Wispr Flow** | Native dictation into Scout's text fields (no SDK needed) | Dictation apps type into any focused field; our inputs are plain `<textarea>` | Dev API (`platform.wisprflow.ai`, REST/WebSocket, base64 16 kHz PCM WAV) is **approval-gated**; we have no access | PROV-05: apply; never use reverse-engineered SDKs |
| **Treg** (treg.to, Apache-2.0) | `GET/POST https://treg.to/call/<endpoint-id>` with `X-Treg-Token`; reads `X-Treg-Cost-Micro`, `X-Treg-Call-Id` | Read from Treg's source (`routers/call.py`, `USAGE.md`) and catalogue YAML. Endpoints: `anyapi.facebook.ads_search` (ads), `scrapecreators.reddit.search.posts` (discussions), `crawl4ai.amazon.search.products` (prices) | No live call yet; India coverage per endpoint unknown; price per call shown by `treg catalog get <id>` | PROV-01/02 |
| **WhisperX** | `workers/media` ASR + forced alignment | Licence BSD-2-Clause (checked in repo). Default Hindi aligner: `theainerd/Wav2Vec2-large-xlsr-hindi` | Hindi aligner licence; CPU latency on our machines | MF-02, LIC-01 |
| **Composio** | `GOOGLEDOCS_CREATE_DOCUMENT_MARKDOWN` (`title`, `markdown_text`) via v3 tool execute | Tool slug and params from Composio docs | Live call; exact v3 response shape for the doc id | PROV-04 |
| **Supabase** | Postgres via `DATABASE_URL`; RLS in 0002 | Core schema runs on PGlite (real Postgres) in tests | Applied to a real project; pooled connection under load | DB-01/02 |
| **Obsidian** | Files only: Markdown + frontmatter + JSON Canvas 1.0 | Generated vault opens as files; canvas JSON validated in tests | Opened in Obsidian by a human | EXP-03 |

---

## 7. Data model and API (summary)

**Tables** (`supabase/migrations/0001_core.sql`): `projects`, `project_members`, `captures`, `investigations` (active_revision pointer), `revisions` (immutable, PK investigation+number), `idempotency_keys`, `runs`, `evidence` (unique per project+content hash), `task_results` (append-only: run → cache key → evidence ids), `research_cache`, `media_assets`, `exports`.

**Why `task_results` instead of a `revision_evidence` table:** a revision's evidence is derived from its plan's cache keys + task results + an applicability check against its scope. Late results attach to their own run; nothing is ever rewritten; restore is free.

**API** (all under `/v1`, header `x-scout-project`, optional `Authorization: Bearer $SCOUT_API_KEY`):

| Method | Path | Body | Notes |
|---|---|---|---|
| GET | `/health` | | mode, provider, store, googleDocs |
| POST | `/captures` | `CaptureInput` | freezes context, returns `Capture` |
| GET | `/investigations` | | list for project |
| POST | `/investigations` | `{text, captureId?, idempotencyKey}` | 201 + `InvestigationView`; 422 `clarification_needed` with options |
| GET | `/investigations/:id?revision=n` | | authoritative state |
| GET | `/investigations/:id/revisions` | | history |
| POST | `/investigations/:id/revise` | `{text, baseRevision, captureId?, idempotencyKey}` | compiles to revise / restore / export; 409 on stale base |
| POST | `/investigations/:id/restore` | `{baseRevision, targetRevision, idempotencyKey}` | new revision, no new research |
| POST | `/investigations/:id/export` | `{revision, format}` | `markdown` / `obsidian` / `google_docs` (falls back to Markdown with `reason`) |
| POST | `/runs/:id/cancel` | | late results are refused |
| GET | `/investigations/:id/events` | | SSE `ScoutEvent`s; hints only |
| POST | `/media/:id/index` | | 501 until MF-03 |

---

## 8. Backlog

Priorities: **P0** = demo path · **P1** = after the vertical slice works · **P2** = deferred.
Every P0 item lists acceptance criteria (AC) and the tests that prove them.

### Now: the next ten (2026-11-29)

Five are Claude's; five are open for Codex or ChatGPT. Claim one by putting your name in *Owner* in the same PR that starts it. Every item follows the same procedure:

1. `git checkout main && git pull`, then `git checkout -b <agent>/<ID>-short-name` (e.g. `codex/SARVAM-01-stt`).
2. Read §4 (architecture), §5 (who owns which files) and the item's *Steps*. Keep changes inside the files it names.
3. Write the test first; it should fail. Make it pass. `pnpm check` (typecheck + tests + build) must be green.
4. Keys: read them only through `apps/api/src/config.ts`. Add the name to `.env.example`, §13 and the README vault table. Never commit a value.
5. Open a PR using the template. Update this table's *Status*, §1 if the headline changed, and add a §16 run-log entry. CI and review must pass before merge.

| ID | Lane | Item | Steps | AC / tests | Status |
|---|---|---|---|---|---|
| OPS-02 | Claude | Vercel: static web + `/v1` function, key vault | `scripts/vercel-build.mjs`, `apps/api/src/{bootstrap,vercel}.ts` | Bundled function passes an end-to-end smoke run (create → completed → stats). `/v1/health.integrations` shows booleans only | **doing**: code done, owner must import the repo on Vercel (§15) |
| RES-01 | Claude | `docs/research.md`: papers and articles on incremental recomputation, provenance, deep-research agents, response caching; what Treg is and how it bills | New doc, linked from architecture.md | Every claim cites a source; each idea maps to a Scout file or a backlog ID | **done**: proposed REW-EC, REW-DD, RES-TTL, EVD-WHY, RES-CANON; EV-04 now gates LLM-01 |
| WEB-08 | Claude | Type, colour and alignment pass after a review of hume.ai and the other references | `apps/web/src/styles/*`, `landing/*`, `docs/design-system.md` | Screenshots at 1440 and 390 px before/after; WCAG AA contrast on all text; no layout shift | **done** (first pass): tokens-only sizes, AA contrast, content edge, odometer fix; rules in design-system.md |
| LLM-01 | Claude | OpenAI intent model behind the existing rule guard | `packages/compiler` adapter + `OPENAI_API_KEY`; guard stays authoritative | Model output that drops a spoken constraint is rejected (unit test with a stub model); no key → rules only | todo |
| EVAL-04 | Claude | Live Treg run on the deployed preview; real numbers into README | needs `TREG_TOKEN`, `DATABASE_URL` in Vercel | Benchmark D numbers recorded with date, cost and call ids; replay numbers stay labelled | todo |
| SARVAM-01 | Codex / ChatGPT | Server-side Hindi/Hinglish speech-to-text via Sarvam | `POST /v1/transcribe` (audio in memory only, never stored) → `apps/web/src/lib/voice*.ts` uses it when health says `sarvam: true` | Test with a stub HTTP server; audio never written to disk or DB; browser SpeechRecognition stays the fallback | open |
| BOLNA-01 | Codex / ChatGPT | Voice-agent follow-up call: "call me when the run is done" | Bolna agent config in `docs/`, a `POST /v1/investigations/:id/callback` that only queues with explicit opt-in | Never calls without a confirmed number and consent flag; test with stubbed Bolna client | open |
| WEB-07 | Codex / ChatGPT | Sparkline of calls saved by reuse on the live board | `apps/web/src/landing/LiveBoard.tsx`; data from `/v1/stats` only | Renders with 0, 1 and 50 points; reduced-motion respected; no fake points | open |
| CI-01 | Codex / ChatGPT | Playwright smoke test in CI against `.vercel/output` | New job in `.github/workflows/ci.yml`; serve static + function like `/tmp/smoke` in the OPS-02 PR | Landing renders, `/app` loads, one replay investigation completes; screenshots uploaded as artifacts | open |
| WEB-10 | Codex / ChatGPT | **Owner priority.** Realistic original cartoon skater (Rive state machine) travelling a spline through the page; replaces the stick figure | Full spec in `docs/handover-codex.md` §WEB-10 | 60 fps mid-range Android; reduced motion is static; never covers text; recording at 1440/390 in PR | open |
| EV-04 | Codex / ChatGPT | Prompt-injection eval: hostile text inside fetched ads/posts | `evals/` fixture with injected instructions; assert synthesis never follows them and evidence is quoted, not executed | New eval in CI; fails if any injected instruction reaches the plan or brief | open |

### Phase 1: contracts and demo scenario
| ID | Pri | Item | Owner | Deps | Status | AC / tests |
|---|---|---|---|---|---|---|
| CON-01 | P0 | Zod contracts for scope, IR ops, evidence, applicability, revisions, runs, events, errors | Claude | | done | typecheck; API parses every body |
| CON-02 | P0 | Demo script + intent eval set | Claude | | done | `evals/intent/cases.json` 12 cases pass |

### Phase 2: Rewind
| ID | Pri | Item | Owner | Deps | Status | AC / tests |
|---|---|---|---|---|---|---|
| RW-01 | P0 | Dependency table → cache keys; plan run/reuse/preserve | Claude | CON-01 | done | `rewind.test.ts` "plans reuse…" |
| RW-02 | P0 | Immutable revisions, CAS commit, idempotency, restore-as-new-revision | Claude | RW-01 | done | duplicate + concurrent + restore tests on both stores |
| RW-03 | P0 | Run lifecycle; cancelled runs can't publish; stale results can't change newer scope | Claude | RW-02 | done | cancellation + delayed-result tests |
| RW-04 | P0 | Applicability: price, currency, country, brand origin, negation; unknown → needs_check | Claude | CON-01 | done | applicability tests |
| RW-05 | P1 | Branching (two children of one revision) + compare view | | RW-02 | todo | AC: two revisions with same parent coexist; UI shows diff |

### Phase 3: providers and executor
| ID | Pri | Item | Owner | Deps | Status | AC / tests |
|---|---|---|---|---|---|---|
| PROV-01 | **P0** | Get Treg token; `treg catalog get` the 3 endpoints; confirm India results + price | **Charan** | | **doing** | Token works (team balance $0.9933 on 29 Nov). All 3 endpoints exist; prices $0.002 / $0.00188 / $0.0135. Reddit called live OK. **Remaining:** call ads + Amazon live; check India relevance of rows |
| PROV-02 | **P0** | `pnpm capture:fixtures` → commit reviewed captured fixture; demo runs on it | Claude | PROV-01 | todo | AC: `SCOUT_REPLAY_FIXTURE=evals/fixtures/captured-sunscreen.json pnpm demo:replay` shows real URLs; fixture `origin: captured` |
| PROV-03 | P0 | Live mode end to end (`SCOUT_MODE=live`) | Claude | PROV-01 | todo | AC: journey completes live in < 20 s per run; budget never exceeded; partial results shown if one endpoint fails |
| EXEC-01 | P0 | Bounded executor | Claude | RW-03 | done | budget, retry, cache, cancellation tests |
| PROV-04 | P1 | Composio Google Docs live | Charan + Claude | | todo | AC: "Send brief to Google Docs" opens a doc with links intact; on failure shows Markdown + reason |
| PROV-05 | P2 | Wispr developer API access request (server-side transcription of in-app recordings) | Charan | | todo | AC: approval received or documented "no" |
| PROV-06 | P1 | Persist provider responses in `research_cache` (TTL) | Claude | EXEC-01 | done | test in research.test.ts |
| CTRL-01 | P0 | User search budget per instruction; runs record their limits; workspace receipt line | Claude | | done | API test |

### Phase 4: evidence and backend investigation
| ID | Pri | Item | Owner | Deps | Status | AC / tests |
|---|---|---|---|---|---|---|
| EV-01 | P0 | Normalisers (ads, posts, listings), no-URL → dropped, never mint URLs | Claude | | done | normaliser tests incl. synthetic-permalink regression |
| EV-02 | P0 | Price join ad ↔ listing; deterministic synthesis | Claude | EV-01 | done | Benchmark D test |
| EV-03 | P1 | Expand brand-origin table with a cited source per brand | Harsh | | todo | AC: each entry has a source link in docs/decisions.md |
| EV-04 | P1 | Prompt-injection hygiene test: retrieved text containing instructions never changes ops | Codex | | todo | AC: test with a malicious post title; ops unchanged |

### Phase 5: Media Fingerprint
| ID | Pri | Item | Owner | Deps | Status | AC / tests |
|---|---|---|---|---|---|---|
| MF-01 | P1 | Segmentation + retrieval + CLI | Claude | | done | `pytest` 5 cases |
| MF-02 | P1 | Run WhisperX on one authorised 15–30 s ad (owned/consented); commit fingerprint (not the media) | Harsh | | todo | AC: word timestamps within ±0.3 s on 5 hand-checked words; record CPU time |
| MF-03 | P1 | `POST /v1/media/:id/index` → job; store fingerprint in `media_assets` | Claude | MF-02 | todo | AC: API returns fingerprint; second request is a cache hit |
| MF-04 | P1 | Workspace timeline: click segment → seek + use as capture interval | Charan | MF-03 | todo | AC: keyboard accessible; selected interval appears in capture |
| MF-05 | P2 | OCR on frames; visual labels | | MF-02 | todo | |

### Phase 6: frontend + Wispr interaction
| ID | Pri | Item | Owner | Deps | Status | AC / tests |
|---|---|---|---|---|---|---|
| WEB-01 | P0 | Landing page v1 (superseded by WEB-06) | Claude | | done | |
| WEB-06 | P0 | Landing v2: Paper & Ink hero (one input, jelly tiles, rising product window), odometer metrics, rani Set camera story with koi + ticker ribbon, live board + globe, receipts, FAQ, closing | Claude | | review | AC: owner approves the look; 1440/390 screenshots; no number without a source; reduced-motion path |
| WEB-07 | P1 | Live board: show recent runs as a sparkline (orders-per-10s style) from `/v1/stats` history | | WEB-06 | todo | AC: no content exposed; works offline-state |
| WEB-02 | P0 | Workspace: ask, capture context, progressive evidence, history/restore, inspector, brief, vault | Claude | | done | Playwright journey, no console errors |
| WEB-03 | P0 | Wispr Flow check on a real Mac/Windows machine: dictate into `/app` ask box in Hinglish | **Charan** | | todo | AC: text lands in field; ⌘/Ctrl+Enter sends; record a 20 s clip |
| WEB-04 | P1 | Playwright test in CI for the journey (replay) | Codex | | todo | AC: CI green with screenshots as artifacts |
| WEB-05 | P1 | Accessibility pass (axe), focus order in workspace | Harsh | | todo | AC: no serious axe violations |
| VOICE-01 | **P0** | In-app voice: mic, hi-IN/en-IN, live transcript, send-on-silence, spoken replies and clarifications | Claude | | done | voice.test.ts; Chrome e2e with scripted speech |
| VOICE-02 | **P0** | Real-microphone test in Chrome: 20 recorded Hinglish/Hindi utterances, measure word-error rate, add misparses to Benchmark A | **Charan / Harsh** | VOICE-01 | todo | AC: WER and misparse list recorded in docs/decisions.md |
| VOICE-03 | P1 | Transliterate Devanagari brand names so "लैक्मे नहीं" excludes Lakmé | | VOICE-01 | todo | AC: Benchmark A case |
| VOICE-04 | P2 | Server-side STT option for non-Chrome browsers (Wispr dev API if approved, else another provider; price it first) | | PROV-05 | todo | |
| DOCKER-01 | **P0** | `docker compose up` works with no .env and no keys | Claude | | done | built + run + browser e2e against :8080 |
| SUB-01 | **P0** | Round 2 submission: public repo, YouTube demo (≤ 3:00), deck PDF, optional live link; submit by 30 Nov 23:59 IST | **Charan** | | todo | AC: links verified signed-out; submission accepted |
| EXT-01 | **P0** | Chrome MV3 side panel: capture URL, title, selection, `<video>.currentTime` with explicit activeTab permission; opens `/app` with capture | Codex | | todo | AC: on a page with a video, capture shows correct second ±1 s; no host permissions beyond activeTab |

### Phase 7: export
| ID | Pri | Item | Owner | Deps | Status | AC / tests |
|---|---|---|---|---|---|---|
| EXP-01 | P0 | Brief Markdown (cites only in-scope sources, labels hypotheses) | Claude | | done | exports tests |
| EXP-02 | P0 | Obsidian vault zip + JSON Canvas | Claude | | done | exports tests; zip writer |
| EXP-03 | P1 | Open the vault in Obsidian, fix anything odd; screenshot for README | Harsh | | todo | AC: canvas renders, links resolve |

### Phase 8: deploy, evaluate, rehearse
| ID | Pri | Item | Owner | Deps | Status | AC / tests |
|---|---|---|---|---|---|---|
| DB-01 | P0 | Create Supabase project; run migrations (`DATABASE_URL=… pnpm db:migrate`); set `DATABASE_URL` (pooled) on API host | Charan | | **doing** | Project exists; 0001 + 0002 applied. **Use the Session pooler URL** (direct host is IPv6-only). API must still be run against it and `/v1/health` show `store: postgres`; the API pool needs TLS config (no `ssl` option today) |
| DB-02 | P1 | Apply 0002 RLS; Supabase Auth → replace shared API key (SEC-01) | | DB-01 | **doing** | 0002 applied. Still to do: Supabase Auth and the "user A can't read user B" test |
| DEP-01 | P0 | Web on Vercel (see OPS-02) | Claude | | **doing** | AC: landing loads < 2 s on 4G throttle |
| DEP-02 | P0 | API as a Vercel Function (OPS-02); long-running host only if SSE proves necessary | Claude | DB-01 | **doing** | AC: polling fallback verified on the preview; SSE is a hint, not required |
| DEP-03 | P0 | Demo rehearsal checklist ([docs/demo.md](docs/demo.md)) run twice, live + replay | All | DEP-02 | todo | AC: both runs under 3 min, no restarts |
| EVAL-01 | P0 | Benchmark A in CI | Claude | | done | vitest |
| EVAL-02 | P0 | Benchmark B (Rewind invariants) in CI | Claude | | done | vitest |
| EVAL-03 | P1 | Benchmark C (fingerprint recall@K, timestamp error) on 3 labelled clips | Harsh | MF-02 | todo | |
| EVAL-04 | P0 | Benchmark D on captured fixture; put numbers in README | Claude | PROV-02 | todo | |
| EVAL-05 | P1 | Usability study: 5 → 20 Indian SMB owners/creators vs their current workflow | Charan | DEP-02 | todo | AC: consent form; time, interactions, app switches, accuracy, repeat use recorded |
| SEC-01 | P1 | Replace shared API key with Supabase Auth JWT | | DB-02 | todo | |
| LIC-01 | P1 | Confirm Hindi aligner model licence; record in docs/licensing.md | Harsh | | todo | |

---

## 9. Enhancement plans (after the vertical slice)

- **Round 2 polish (by 30 Nov):** captured fixture, hosted URL, extension capture, Wispr dictation clip, README numbers.
- **Finale (13 Dec):** live mode on stage with replay as a labelled fallback; Media Fingerprint on a consented ad; Benchmark C/D tables; 5+ user sessions with honest findings; branching (RW-05).
- **Later product:** scheduled competitor monitoring (cron over saved scopes, reusing Rewind's cache keys), shared brand workspaces, Slack/Notion delivery via Composio, research-to-campaign feedback (user marks which hypothesis they ran and what happened).
- **Paid-value hypothesis (unvalidated):** less recurring research effort and reusable brand intelligence. Not "more ad revenue".

---

## 10. Live demo path and fallbacks

Step-by-step script and rehearsal checklist: **[docs/demo.md](docs/demo.md)**.

| Failure | What the user sees | How |
|---|---|---|
| Treg down / slow | partial results with a per-column reason; other columns unaffected | executor marks task failed, run `partial` |
| No Treg token | labelled replay ("Replay: sample data" badge, card hosts `fixtures.scout.invalid`) | `SCOUT_MODE=replay` |
| Composio not connected | brief shown as Markdown + "Google Docs isn't connected yet" | export fallback |
| Network drop mid-run | state restored from GET on reconnect | SSE is a hint; polling every 900 ms |
| Ambiguous speech | one question with tappable options | 422 `clarification_needed` |
| Two tabs edit at once | "This investigation changed…" and latest revision loads | 409 + refetch |
| WhisperX unavailable | pre-indexed sample fingerprint | committed JSON |

Never present replay as live. The badge and every card's provenance say which it is.

---

## 11. Evaluation

| Benchmark | Where | Current |
|---|---|---|
| A. Intent fidelity | `evals/intent/cases.json` via `packages/compiler/test` | 12/12 (rules). Add every misparse you see. |
| B. Rewind correctness | `packages/rewind/test` | all invariants pass on memory + Postgres |
| C. Media Fingerprint | `workers/media/tests` | segmentation only; recall@K needs labelled clips (EVAL-03) |
| D. Incremental research | `pnpm demo:replay`, `packages/research/test` | 2 vs 3 calls; restore 0 (synthetic replay) |
| E. Product usefulness | EVAL-05 | not started. Round 1 targets (−50% active time, −40% interactions, −30% calls on revisions) are **hypotheses** |

---

## 12. Collaboration protocol

- **Source of truth:** this file + `packages/contracts` + `docs/`. Not chat history.
- **Lock by editing the table:** claim an item by setting Owner + `doing` in your first commit. Don't touch an item someone else holds without asking in the PR or chat.
- **Branches + PRs:** `<owner>/<ID>-slug`. No direct pushes to `main` once branch protection is on (§15). Small PRs (< ~400 lines changed where possible).
- **Contracts change first:** a change to `packages/contracts` gets its own PR, bumps `CONTRACTS_VERSION`, and is noted in the run log. Then the code.
- **Tests are part of done.** `pnpm check` green. Python: `pytest`.
- **Decisions:** anything a newcomer would ask "why?" about goes in [docs/decisions.md](docs/decisions.md) as a dated entry.
- **Honesty:** report what you verified and how. Fixtures are labelled. Never fabricate evidence, numbers or integrations.
- **Agents:** read [AGENTS.md](AGENTS.md). Claude also reads [CLAUDE.md](CLAUDE.md) (which only points back here).

---

## 13. Environment, accounts, credentials

Copy `.env.example` → `.env` (never commit `.env`). The API reads:

| Variable | Needed for | Who gets it |
|---|---|---|
| `SCOUT_MODE` | `replay` (default) or `live` | |
| `TREG_TOKEN` | live research | Charan: treg.to account (GitHub sign-in), `$1` free credit to start |
| `TREG_BASE_URL`, `TREG_*_ENDPOINT` | overrides if the catalogue changes | |
| `DATABASE_URL` | Supabase Postgres (pooled URI). Unset → local PGlite in `.data/` | Charan: Supabase project |
| `SCOUT_API_KEY` | optional shared secret until Supabase Auth | generate locally |
| `ALLOWED_ORIGINS` | CORS for the web app's URL | |
| `COMPOSIO_API_KEY`, `COMPOSIO_USER_ID` | Google Docs export | Charan: Composio account, link Google |
| `BUDGET_MAX_CALLS`, `BUDGET_MAX_COST_MICRO_USD` | per-run limits | |
| `SARVAM_API_KEY`, `OPENAI_API_KEY`, `BOLNA_API_KEY` | reserved for SARVAM-01, LLM-01, BOLNA-01; today they only flip `/v1/health.integrations` | Charan |
| `DATABASE_SSL`, `DATABASE_CA_CERT` | Postgres TLS mode / CA | |
| `VITE_SCOUT_API` (web) | API base URL when not same-origin (not needed on Vercel) | |

Accounts: GitHub (done), Treg, Supabase, Composio, Vercel, an API host, optionally Wispr developer platform (approval). Never paste keys into chat, issues, or fixtures. **On Vercel the vault is Project → Settings → Environment Variables (type Sensitive).** Procedure in the README.

---

## 14. Deployment

**One Vercel project at the repo root** (`vercel.json` → `node scripts/vercel-build.mjs`, Build Output API v3):
- `static/` ← `apps/web/dist`; `/app/*` rewrites to `index.html`.
- `functions/v1.func` ← esbuild bundle of `apps/api/src/vercel.ts`; all `/v1/*` routes go there. Runs that continue after a 202 are kept alive with `waitUntil`; `maxDuration` 60 s.
- Without `DATABASE_URL` the function uses an in-memory store (health says *ephemeral*); different instances won't share state, so set `DATABASE_URL` for anything you show.
- SSE works only when the poll and the run land on the same instance; the web app's 900 ms polling is the source of truth, events are hints.
- Verify locally: `node scripts/vercel-build.mjs`, then serve `.vercel/output` as in the OPS-02 smoke test.

Database: Supabase → `DATABASE_URL=<session pooler URI> pnpm db:migrate`. Media worker: local or Colab on authorised files; commit fingerprint JSON, never media. Docker Compose (`:8080`) remains the offline path.

---

## 15. Open decisions and owner actions

- [ ] **Import the repo on Vercel** (the Vercel connector got 403 creating projects, retried 2026-11-30; also give the Vercel GitHub app access to `scout` under GitHub → Settings → Applications → Vercel): vercel.com/new → import `charan-rathore/scout` → leave Root Directory empty, framework *Other*; `vercel.json` sets the build. Then add keys under Settings → Environment Variables (README table). `main` deploys once the `claude/WEB-06-landing-v2` PR is merged; until then use that branch's preview URL.
- [ ] **Invite `harshsinha-12`** as a collaborator (Settings → Collaborators). The workspace's GitHub proxy blocked the invite API.
- [ ] **Branch protection for `main`** (the proxy blocked the API, so set it by hand): Settings → Branches → Add rule `main` → require a pull request (1 approval, code owners, dismiss stale approvals) → require status checks `node`, `python`, `rules`, `dependencies` (strict) → block force pushes and deletion. Leave "Do not allow bypassing" off so you can merge your own PRs as admin until Harsh can review.
- [ ] Enable **Dependency graph** (Settings → Code security → Dependency graph). The `pr-hygiene / dependencies` check fails until it is on; it is deliberately left blocking.
- [ ] Add repo secret `ANTHROPIC_API_KEY` to switch on the automated PR review (`claude-review` workflow).
- [ ] Review and merge PR for `claude/WEB-06-landing-v2`.
- [ ] Confirm module ownership in §5.
- [ ] Treg account + token (PROV-01). Highest leverage action for the demo.
- [ ] Supabase project (DB-01); API host choice (DEP-02).
- [ ] Decide whether to apply for Wispr's developer API (PROV-05).
- [ ] Confirm Round 2 requirements on the dashboard (format, video length, repo visibility).

---

## 16. Run log

*Append newest first. Format: date · who · what changed · how verified · next / blocked.*

### 2026-11-30 (00:30 IST) · Claude (Opus 5.5) · skater rhythm track, sounds, Codex handover
- Added WEB-09: `components/Skater.tsx` (procedural skater, SmoothDamp ride, ollies), `lib/sound.ts` (synthesized clicks, off by default), landing `ScrollRider`, and the run-progress skater in the workspace. `docs/handover-codex.md` is the prompt for Codex/ChatGPT.
- Vercel: retried `create_git_project` and `create_project`; both return 403. The connector can read but not create projects, and the Vercel GitHub app is access-restricted. Owner action in §15 is unchanged.
- Verified: typecheck, 93 tests; Playwright screenshots at 1440/390 with no page errors.
- Next: Codex queue in the handover doc. LLM-01 is gated on EV-04.
- Follow-up (00:35): compose now passes `DATABASE_SSL`, `DATABASE_CA_CERT`, `SARVAM/OPENAI/BOLNA_API_KEY` (it already had a `/v1/health` healthcheck). Added a test that `integrationsFrom` returns booleans only and never a key value. 94 tests pass.

### 2026-11-29 (23:50 IST) · Claude (Opus 5.5) · Vercel deploy + key vault (OPS-02)
- Added: shared `bootstrap.ts`, Vercel function entry with `waitUntil`, Build Output API script, root `vercel.json`; `SARVAM/OPENAI/BOLNA_API_KEY` in config; `/v1/health.integrations` (booleans). README vault procedure; §8 "next ten" backlog with lanes and steps; §13–§15 updated.
- Verified: `pnpm typecheck`, 93 tests pass; bundled function served locally: health → create (201) → run completed → stats counted 1 run.
- Blocked: Vercel connector returned 403 on project creation (account is Hobby, connector lacks create rights). Owner imports the repo (§15). No keys were handled.
- Then: RES-01 `docs/research.md` (Build Systems à la Carte, Adapton, Salsa, Cheney et al. provenance, GPTCache, deep-research surveys, indirect prompt injection, what Treg is). WEB-08 after reviewing hume.ai in the browser: 8 one-off font sizes snapped to tokens, `--ink-3` 3.3→4.9:1, odometer bug fixed ("100" rendered as "C00" before it rolled, and stayed at 0 with reduced motion), metrics rule and footer moved onto the content edge. Verified with Playwright screenshots at 1440 and 390 px; 93 tests pass.
- Next: LLM-01 (gated on EV-04), EVAL-04 once keys are in the Vercel vault.

### 2026-11-29 (late) · Claude (Opus 5.5) · landing v2, live board, backend controls, PR process
- **Changed:** owner rejected landing v1; three directions mocked (Paper & Ink / The Set / Night Canvas), owner chose A+B. Rebuilt the landing: "Say what you saw. Know what works." hero with the real compiler in one input; our own superellipse icon tiles on underdamped springs; product window that lays flat on scroll; odometer metrics (only provable numbers); rani-pink Set with the Catmull-Rom camera rail, paper props, marigold threads, a cream koi and a BFCM-style ticker ribbon on a Bézier (`textPath`); "Scout, live" board with a canvas text globe fed by new `GET /v1/stats`; receipts, FAQ, closing. Backend: `SqlResponseCache` (research_cache), user search budget (contracts 0.2.0) with per-run receipts, `/v1/stats`, `pnpm db:migrate`. Tokens moved to ink + marigold + rani. Process: CODEOWNERS, pr-hygiene workflow (plan.md must change, PR size, contract bump, dependency review), claude-review workflow, REVIEW.md, CONTRIBUTING rewritten around this one living doc.
- **Verified:** 57 vitest + 5 pytest green; web typecheck/build; Playwright screenshots of every section at 1440 and 390 px with zero console errors; live board read real counts from the running API; `db:migrate` applied once then skipped on a Postgres socket.
- **Not verified:** workflows run on GitHub (first PR will tell); branch protection and the review secret (owner actions); any live Treg/Composio call (still no token); globe performance on low-end Android.
- **Next:** owner review of WEB-06; PROV-01 Treg token; DB-01 Supabase; EXT-01 extension (Codex).
- **Merged `main` (Harsh's voice prototype, PR #1) into this branch:** kept his hint copy beside the search budget, both web test folders, his Supabase status, both run-log entries. Closed the gap his log named: Postgres TLS (`DATABASE_SSL=auto|require|disable`, optional `DATABASE_CA_CERT`) for the API pool and `db:migrate`, with tests. After merge: 90 vitest + 5 pytest green.

### 2026-11-29 (late night) · Claude (Sonnet 5.5) · submission-requirements audit
- **Changed:** `docker-compose.yml` publishes a literal `"8080:80"` (was `${SCOUT_PORT:-8080}:80`), so a judge's script that reads the file literally finds the port; `SCOUT_PORT` removed from `.env.example` and the README.
- **Verified against the Round 2 build requirements:** repo public; PR #1 merged into `main`; `docker-compose.yml` on `main`; `docker compose up` with no `.env` and no keys starts, API healthy; `GET /` on :8080 returns Scout's own page (title "Scout · Turn what you notice into what you know"), not a default nginx page; landing renders at 1440 and 390 px with no console errors; every variable the app reads is in `.env.example`; about 8.7k lines of own code in the repo.
- **Deck:** now 20 pages; added a Solution slide and an "If a dependency gets costly or stops working" slide (incl. AI models). Delivered outside the repo.
- **Not verified:** real-microphone accuracy; live ads + Amazon calls; a hosted live link (optional).
- **Next:** (human) record and upload the YouTube demo, submit by 30 Nov 23:59 IST.

### 2026-11-29 (night) · Claude (Sonnet 5.5) · Round 2 voice-first prototype
- **Changed:** `normalizeSpeech` (Devanagari + Hindi number words → the Roman Hinglish the rules already parse) and two rule fixes (the "above" pattern now accepts the word *rupees*; "brief … docs … send" word order). In-app voice: mic button, hi-IN/en-IN switch, live transcript, send-on-silence, read-aloud, spoken clarifications/acks, replay label spoken, fallbacks (`apps/web/src/lib/voice*.ts`, `Workspace.tsx`). Fixed a race where a late background refresh undid "New investigation". Phones show the work area (mic) before the investigation list. Docker: `Dockerfile`, `docker-compose.yml`, `deploy/nginx.conf`, `.dockerignore`; empty env values now mean "unset" (`loadConfig`); `.env.example` lists every variable. Deck PDF (18 pages) built outside the repo. README + `docs/demo.md` rewritten for the voice-first flow.
- **Verified:** `pnpm check`: 80 tests, typecheck, build OK. Chrome (system) + a scripted SpeechRecognition/speechSynthesis: 22 checks pass against the dev server and against `docker compose up` (Hindi create/revise/restore, English switch, spoken clarification, blocked mic, unsupported browser, 390 px no overflow, screenshots viewed at 1440 and 390). Docker built from scratch with no .env; API healthy; data survives an API restart. Treg: token works, 3 endpoint prices read from the catalogue, 1 live Reddit call ($0.0019). Supabase: migrations 0001 + 0002 applied through the Session pooler (SELECT 1 and `public.investigations` checked).
- **Not verified:** speech recognition with a human voice on a real mic (VOICE-02); Hindi voice availability on the demo machine; live ads + Amazon calls; API against Supabase (needs TLS option in the pg pool); Composio; extension; hosted live link; the usability study. Deck market figures are cited from press reports, the sizing is assumptions.
- **Next:** (human) record the ≤ 3:00 YouTube demo from `docs/demo.md`, confirm the repo is public, submit; (agent) VOICE-02 analysis once recordings exist, PROV-03 live end to end, TLS option for `DATABASE_URL`.
- **Blocked:** nothing. Delivered as a PR from `orchestrator/supabase-check/voice-prototype` into `main`, one commit per task.

### 2026-11-29 · Claude (Opus 5.5) · initial build
- **Changed:** created the monorepo; contracts; Rewind engine with Memory + SQL stores; Postgres migrations (core + RLS); EN/HI/Hinglish rule compiler with model guard; Treg + Replay providers (endpoint IDs from Treg's open-source catalogue); bounded executor; deterministic synthesis + price join; brief/Obsidian/JSON Canvas exports; Fastify API with SSE; Python media worker (segmentation, CLI, WhisperX pipeline); landing page (Thread hero with arc-length Béziers and analytic springs, live compiler playground) and the workspace; scripts `demo:replay` and `capture:fixtures`; docs.
- **Verified:** `pnpm check`: 49 vitest tests (incl. the 20 Rewind invariants on PGlite), typecheck clean, web build OK; `pytest` 5 passed; Playwright drove the whole workspace journey against the running API (zero console errors); screenshots reviewed at 1440 px and 390 px. Fixed a bug found in review: the Reddit normaliser turned synthetic permalinks into reddit.com URLs (regression test added).
- **Not verified:** any live Treg / Composio / WhisperX call; RLS on real Supabase; extension; deploy.
- **Next:** PROV-01 (Charan: Treg token) → PROV-02 captured fixture → DEP-01/02 → EXT-01 (Codex) → WEB-03 Wispr dictation clip.
- **Blocked:** collaborator invite (proxy), so Charan adds `harshsinha-12` manually.
