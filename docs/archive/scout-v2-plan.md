# Scout 2.0 | Voice-first AI growth platform

**Status:** Proposed roadmap, 2026-12-03. All new backlog items are `todo` unless verified and recorded in the existing `plan.md`. This document supplements, not replaces, `plan.md` and the existing collaboration protocol. Suggested repository location: `docs/archive/scout-v2-plan.md`.

**Visual companion:** [architecture diagrams, dashboard wireframes, reward and budget charts](scout-v2-visuals.md).

## 1. Product thesis

Scout is an AI growth team for local businesses. Owners speak in their preferred language; Scout learns the business, creates and maintains its website, plans and produces marketing content, manages approved publishing and helps turn inquiries into customers. The owner should never need to understand prompts, marketing software or a complex analytics dashboard.

Four surfaces share a common business profile and agent runtime:

- **Scout Voice:** customer-facing chat and voice across web, phone and the proposed [iOS and Android app](#41-ios-and-android-app).
- **Scout Admin:** internal lead discovery, CRM, outreach eligibility, campaigns, onboarding, customer operations and costs.
- **Scout Growth:** website, brand, research, creative production, social publishing, measurement and customer-run B2B outreach.
- **Scout Intelligence:** model routing, memory, typed action planning, post-training and evaluation (Scout Brain, Scout Gym, ScoutBench).

Claude and ChatGPT can connect to a Scout workspace through the proposed [Scout MCP server](#64-scout-mcp-server-for-claude-and-chatgpt).

Start with HSR Layout, Bengaluru, and a small set of verticals: salons, cafes, restaurants, boutiques, gyms and local service providers. Dentists are an attractive discovery test case, but medical advertising and patient data require a separate compliance gate before public content or lead handling. Do not assume the screenshot's lead counts or $0.05 cost generalize or have been reproduced.

### Product principles

1. Voice-first, not voice-only: keep visible transcript, preview, undo and accessible confirmation controls. Text is an optional fallback. Customer interface is intentionally minimal; operational complexity lives in Admin.
2. Evidence before creativity: show sources and confidence; never invent reviews, offers, availability, qualifications or outcomes.
3. No irreversible actions without appropriate permission. Confirm external actions or use an explicitly scoped and revocable owner-approved publishing policy.
4. Reuse confirmed business facts and artifacts; invalidate only changed dependencies. Rewind remains the deterministic source of truth.
5. Customer ownership: export content, site data and business profile; support custom domains and disconnect/revoke social access.
6. Real unit economics: track actual provider spend, failed jobs, time to value, conversion and retention.

## 2. Current repository foundation (observed on fork main)

- `packages/compiler/src/model.ts`: structured model proposals, rules, guard repairs, `IntentModel`.
- `packages/contracts/src/index.ts`: Zod contracts and typed operations.
- `packages/rewind/src/plan.ts`, `packages/rewind/src/engine.ts`: deterministic revision planning, restore and reuse.
- `packages/research/src/executor.ts`, `providers.ts`: budgets, retries, caching, recorded and live Treg research.
- `packages/onboarding`, `apps/api/src/interview.ts`, `bolna.ts`, `phone.ts`: profile and voice interview infrastructure.
- `packages/creative`, `apps/api/src/storyboards.ts`, `render.ts`: storyboard, Gemini images, Sarvam voice and hosted reel rendering.
- `apps/web/src/app/`: existing React customer workspace; Fastify API, Supabase/PGlite, R2 and Vercel remain the initial stack.
- `evals/intent/cases.json`: 28 cases observed; `evals/fixtures/`: replay inputs; `docs/archive/next-tracks.md` and `docs/architecture/voice-memory-and-agency.md`: existing design for voice memory, branching, interpreting and typed UI actions.

Do not treat documentation or replay tests as proof of live performance. Recheck latest `main`, open PRs and `plan.md` before claiming implementation or assigning work. Preserve current Docker keyless replay mode and existing API compatibility.

## 3. Scout Admin: acquisition and internal operations

### 3.1 Local business discovery

Natural-language admin query example: “Find dentists around HSR Layout, Bengaluru, within 5 km, with at least 20 reviews, rating >= 4.3, and no confirmed website. Show up to 100, sorted by opportunity.”

Compile into a validated `LeadSearchSpec` with category synonyms, locality, optional geospatial boundary/radius, rating/review thresholds, website status, maximum results, search budget and provider. Preview the structured query and estimated upper-bound spend before starting. Support search history, save/rerun, cancel, incremental results, filters, sorting, pagination and CSV export with role permissions. CSV fields must be escaped against spreadsheet formula injection.

Treg advertises `mapsdata.web.scrape.job.start` for city-scale business discovery and `treg.google.serp.maps` for Maps searches. Verify live schemas, auth, permitted data retention, pagination, pricing and geographical coverage before implementing. Do not assume server-side missing-website or radius filters exist. Use client-side filtering and geocoded distance where needed. For sparse results, propose category synonyms, adjacent neighborhoods, broader radius or alternate search provider, with a fresh budget approval when needed. Never silently relax explicit user constraints. Cache permissible results; deduplicate by stable place ID, then normalized name/address/phone with manual review for ambiguous matches.

### 3.2 Digital presence audit

For each business retain source, fetched timestamp and field-level provenance. Website states: `unverified`, `not_listed`, `not_found_after_checks`, `verified_present`, `unreachable`, `social_only`. Missing website field is NOT proof that no website exists. Search exact business name and address/domain, check redirects and domain ownership signals, label confidence and allow overrides. Only inspect permitted public business pages; do not bypass access restrictions. Use Firecrawl/Tavily only when permitted and competition-related, otherwise normal project funding.

Assess website/mobile usability, discoverability, public social presence, public posting recency, profile completeness and opportunities. No fabricated performance claims or collection of private customer information. Review text may be summarized only where provider terms allow. Do not import personal phone numbers unless legitimately published as business contacts and processing is lawful.

### 3.3 Lead table and CRM

Columns: business name, category, locality, public business phone (masked by default), rating/review count, website status, Instagram status, audit confidence, opportunity score, source, last verified, lifecycle, contact eligibility, assigned operator, last interaction and next task. Detail drawer shows sources, audit, timeline, demo, call history and owner opt-in.

Separate lifecycle from outreach eligibility. Lifecycle: `discovered -> reviewed -> qualified -> demo_ready -> interested -> onboarding -> active -> retained`; also `closed_lost`/`archived`. Outreach eligibility: `unknown`, `blocked`, `eligible`, `suppressed`, `expired`, with reason/evidence/expiry. A high opportunity score never establishes permission to contact.

Initial transparent scoring hypothesis (0-100): missing/weak verified website 35; inactive/missing verified social presence 20; evidence of customer demand (review count/rating) 20; service fit 15; information confidence 10. Unknown evidence lowers confidence, not falsely marks absence. Version scoring and allow sorting/filtering. Validate weights against conversion in an opt-in pilot; no prediction guarantees.

Admin tabs: Overview, Lead Discovery, Leads/CRM, Campaigns, Calls, Demo Previews, Onboarding, Customers, Content Operations, AI Lab, Usage/Billing, Audit & Settings. Admin search can use voice too, but a grid is appropriate for internal operators.

### 3.4 Demonstration-first acquisition

Generate a private opportunity brief and generic, clearly labelled mock site/content preview from permitted business facts, not a public impersonating site. Avoid generating bulk media for every lead: build previews only for reviewed high-fit or interested businesses under capped cost. Do not reuse logos/photos without rights. Share business-specific previews only with authorized recipients. Require the owner to verify details and approve before publishing or domain purchase. A good pilot offer: a sample website homepage + one illustrative social post + a short explanation of what Scout can do.

### 3.5 AI calling and campaign workflow

Scout would use this workflow for its own acquisition. For example, Scout could discover dental practices with a verified website gap and offer an eligible practice a website demo. [Customer-run B2B outreach](#55-b2b-prospecting-and-outbound-voice) uses the same calling controls in the customer's workspace.

Use the existing Bolna integration as the first candidate; evaluate telephony support before committing. Separate a sales agent from the onboarding/service agent. Build an internal call simulator first; all real outbound promotional calling is feature-flagged off until telecom/legal review, correct registration and approved routing are in place.

**Hard prerequisite in India:** TRAI's September 18, 2026 amendment regulates application-to-person (A2P) calls, including automated and artificial-voice calls; pre-declaration to the telecom service provider is required. Promotional calls use the designated regulated series as applicable, and recipient preferences, consent/eligibility and provider requirements must be enforced. Publicly listed phone numbers do not establish consent. Admin approval alone is not legal authorization. Start with inbound callbacks, verifiable opt-ins and eligible approved contacts; never automatically dial every scraped lead. Obtain current legal/telecom advice for DLT, number series, registration, scripts, permissible calling hours, consent records and retention. Verify the chosen provider actually supports compliant routes. If not, outbound stays disabled.

Campaign workflow: select reviewed leads -> policy eligibility check -> select versioned script and language -> preview budget -> operator approval -> enqueue only eligible calls -> recheck eligibility immediately before dispatch -> handle signed callbacks -> disposition -> follow-up only within permitted scope. Support single-call button and eligible batch calls, pause/cancel, concurrency limits, call duration caps, strict budget reservations, suppression list and idempotency. Never rotate numbers to evade restrictions. No auto-retry for refusal, opt-out or ambiguous call outcome. Prevent duplicate dialing even on webhook replay or worker crash.

Suggested transparent opening for a requested callback: “Namaste, main Scout ka AI assistant hoon. Aapne hamari website aur social media service ke baare mein baat karne ki request ki thi. Kya abhi ek minute baat karna convenient hai?” Only use the request wording when it is true. Explain AI identity and purpose, respect interruption/decline immediately, avoid pressure or guaranteed sales results. Offer a human handoff; send demo link only on explicit channel authorization. Do not record or retain transcripts unless permitted and disclosed; minimize and redact data. Structured outcomes: interested, requested callback, wrong number, no answer, declined, opt-out, human escalation, failed. Evidence for any commitments must come from confirmed conversation turns, not an LLM guess.

### 3.6 Conversion and analytics

Convert an interested lead into a customer workspace only after identity and authorization are verified. Transfer only relevant confirmed facts with provenance. Onboarding: owner verifies offerings/prices, service area, languages, assets, hours and goals; approves website preview; connects Instagram via OAuth; chooses approval cadence and plan. Track discovery cost, confirmed website-gap precision, opt-in/eligible contact rate, call connection, qualified interest, demo-to-trial, trial-to-paid, acquisition cost, time to first value, gross margin, retention, opt-outs and complaints. Denominators, observation periods and source labels required. Do not optimize only for call volume.

## 4. Scout Voice: the owner experience

The customer home is one conversation with a prominent microphone, a text composer, a transcript, Scout's responses and compact results. Show previews, confirmations and undo in the conversation when they apply. Keep business facts, approvals and Rewind history available on demand. Design for low bandwidth and share project-scoped state across web, phone and the mobile app.

Example requests: “Meri bakery ki website bana do”; “Kal ke liye Kannada mein ek post banao”; “500 se kam wali offer hatao”; “Pehle wala design wapas lao”; “Is hafte kitni inquiries aayi?”

Implement language detection and code mixing, interruption/barge-in, clarification and read-back of dates/prices, resume after disconnect, partial STT handling, bounded timeout and retries. Prefer existing Sarvam STT/TTS, Wispr Flow and Bolna. Verify provider capabilities and latency with real consenting speakers. Do not infer approval from tone/prosody. The existing typed action registry/voice-memory design is the basis for screen action, undo and revision history, not an instruction to click pixels autonomously.

### 4.1 iOS and Android app

Start with a single chat-and-voice screen. Tap the microphone to speak, hear Scout's reply, and switch to typing in the same thread. Show when Scout is listening, working or speaking, and provide a stop control. Keep sign-in, workspace selection and microphone permissions as short supporting flows. Reuse Scout's authentication, conversation state and action approvals so a customer can resume the same work on mobile or web. Choose the app framework after a short voice spike on both platforms.

- **iOS pilot.** Connect an iPhone to a Mac by USB and install a development-signed build from Xcode. Document signing, pairing and Developer Mode for the devices used in the pilot. [Apple's physical-device guide](https://developer.apple.com/documentation/Xcode/running-your-app-on-simulated-or-physical-devices) · [Apple's Developer Mode guide](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device)
- **Android pilot.** Install a signed APK over USB using Android Studio or `adb` with USB debugging enabled on the test phone. Keep this cable install as a supported fallback for the pilot. [Android's hardware-device guide](https://developer.android.com/studio/run/device.html) · [ADB documentation](https://developer.android.com/tools/adb)
- **Optional Google Play release.** Try internal testing with a signed Android App Bundle if Play Console access is available. Consider public release after meeting the account's testing and production-access requirements, completing the store privacy information and getting owner approval. [Google Play release guide](https://support.google.com/googleplay/android-developer/answer/9859348) · [Play testing requirements](https://support.google.com/googleplay/android-developer/answer/14151465)

On one physical device per platform, verify installation, sign-in, a spoken request and reply, interruption, typed fallback when microphone access is denied, and reconnect without duplicate turns. Verify that a reopened conversation retains the transcript and that previews and approvals are usable in the thread.

### 4.2 Customer UI refinement

Improve the shared chat and voice experience on web, iOS and Android through small iterations. Follow the [Scout design system](../design/design-system.md) and prioritize a reachable microphone, readable transcripts, clear progress and error recovery, and accessible preview and approval controls. Check small-screen keyboard behavior, screen readers and reduced motion. Use device tests and owner feedback to decide which tasks deserve dedicated screens over time.

## 5. Scout Growth: services delivered to customers

### 5.1 Website builder and maintenance (priority P0 after competition slice)

Generate a mobile-first, accessible site from typed `SiteSpec`: brand, pages/sections, verified services/products/prices, hours, location, contact/booking CTA, owner-approved assets, language, SEO metadata and structured data. Start with 3-5 curated component templates; the LLM generates validated structured content rather than arbitrary deployable JavaScript. Render private preview, validate links/forms/accessibility/performance, owner approves, publish to a controlled subdomain; custom domain via verified DNS ownership and explicit purchase approval. Support edits by voice, immutable versions, rollback, export and domain transfer. No fake testimonials or hidden trackers. Escape/sanitize generated content; isolate site tenants; prevent arbitrary script execution, SSRF and malicious redirects. Public forms use spam controls and minimal data capture.

Later: service catalog, WhatsApp click-to-chat (owner-approved number), appointment booking, maps, multilingual landing pages, local SEO, festival offers, product catalog. No checkout/payment collection until scoped security and payment-provider review.

### 5.2 Research and creative studio

Extend existing Treg (ads/reviews/prices), Firecrawl/Tavily provider interfaces when useful. Maintain evidence identifiers, date, market, quality and allowed usage; treat fetched content as untrusted data. Research feeds a versioned brand kit, content briefs, stories/reels, captions, multilingual text and 9:16 video. Keep Gemini/Sarvam/FFmpeg flow; add visual evaluation, asset-level regeneration, approved music licensing and real business photos with permission. Validate price/offer/medical claims deterministically; use judges for subjective creative quality. Do not guarantee virality or invent engagement data.

### 5.3 Social calendar and publishing

Rolling 7-day ready-content window, with optional longer campaign plan. Each item has goal, platform, language, evidence, assets, scheduled time and approval status. Generate drafts, preview and revise via voice. Instagram professional account OAuth; implement official Meta content publishing flows for images/reels, account-specific permission/app review, token refresh/reconnect, container readiness, rate-limit handling and verified post ID. Consumer accounts or unavailable scopes fall back to downloads/manual publish. Outbox + idempotency + webhook reconciliation; ambiguous publish results require status check before retry. Revocation cancels future jobs. No password collection or browser automation to bypass platform controls.

### 5.4 Inbound growth and retention (P1/P2)

- Website inquiries, call-back requests and opt-in WhatsApp workflows: capture source attribution, owner notification and follow-up eligibility; use official Business platform/templates where applicable.
- AI receptionist for inbound calls: hours, service FAQs, appointment requests, missed-call recovery, human escalation; never confirm booking without successful calendar write/read-back. For healthcare, restrict to general administrative FAQs and scheduling, not diagnosis or patient-data collection without dedicated controls.
- Review intelligence: aggregate permitted public reviews, identify common complaints, draft owner-approved replies; no fabricated reviews or review gating.
- Monthly voice digest: website clicks, actual platform metrics, inquiries, booked appointments, spend; explain uncertainty and missing attribution. Show next campaign suggestions.
- Local competitor watch and festival calendar: periodic market signals, stock/price verification, owner-controlled alerts. Avoid unnecessary paid searches.
- Referral links, customer referrals and opt-in lead magnet: free digital audit request form. Make inbound demand the sustainable acquisition engine.
- Voice interpreting for sellers remains an exploratory P2 initiative (`docs/archive/next-tracks.md`), not a launch blocker.

### 5.5 B2B prospecting and outbound voice

A B2B customer can find nearby businesses that fit its own offer and have its workspace's voice agent call approved, eligible prospects on its behalf. A packaging supplier could ask, “Find potential buyers for our takeaway packaging. Start with independent cafés and bakeries within 5 km of our warehouse in HSR Layout.” Scout helps the supplier review the shortlist and draft a call offering a sample or a conversation with its sales team.

1. **Find prospects.** Turn the customer's category, service area and fit criteria into a previewable search. Reuse local discovery and deduplication, show sources and freshness, and let the customer review a workspace-specific shortlist.
2. **Prepare the outreach.** Configure the customer's voice agent with its business name, approved offer, script, languages and handoff contact. Show the selected recipients, eligibility and estimated spend for owner approval.
3. **Call and follow up.** Apply the [shared campaign controls](#35-ai-calling-and-campaign-workflow) to a single call or approved batch, including a fresh eligibility check before dialing, AI disclosure and opt-out. Log outcomes in the customer's workspace and assign requested callbacks or interested prospects to its team. Keep workspace access, campaign history and spend scoped to the caller's business.

Pilot with simulated calls and a customer-reviewed shortlist. Enable real calls only after the shared telephony gate passes for the customer and its route. Measure qualified conversations, requested follow-ups, cost per qualified conversation and opt-outs.

## 6. Scout Intelligence: shared agent architecture

Flow: voice/text -> typed intent proposal -> policy/contract validator -> deterministic planner -> authorized tools -> verified result -> response + immutable event -> offline eval/training. Separate customer, research, creative, admin discovery and sales permissions. Models never receive direct database credentials or unrestricted network/telephony access. Keep policy enforcement outside learned model.

### 6.1 Memory and Rewind

Implement `voice_events` and projections as described in existing voice-memory design. Facts include source event, confirmed status, freshness, tenant, superseded relationship. Explicit corrections invalidate dependent sites/creative/research without silently mutating public outputs; prompt owner to approve replacement. Restore is new event; unchanged artifacts reuse cache subject to expiry and rights. Add branch/compare/tag/merge with deterministic conflict resolution and preserved source provenance. Keep confirmed facts apart from model-inferred preferences. Memory inspection/export/deletion, opt-out from training and retention policy required.

### 6.2 Scout Brain, Scout Gym, ScoutBench (Halo competition)

Narrow competition objective: improve multilingual stateful marketing action planning under evidence, budget and correction constraints. Use Halo and relevant partner services; confirm exact track/model eligibility, supported algorithm, GPU availability and deadline/timezone. Competition dates Dec 1-10, 2026; credits expiry varies by partner and is not the submission deadline. Only use credits for eligible competition work, not commercial calling, acquisition or unrelated product development.

- Scout Gym: Python Halo adapter to existing TypeScript compiler/rewind/replay environment over local process or HTTP; frozen fixtures, deterministic seed, reset/step/observe/reward, simulated research, no real outbound calls/publishing. Episode includes initial state, multilingual turns, tool outcomes, expected state, allowed action and spend ceiling. Inject provider failures, ambiguous edits, adversarial retrieved text, stale facts and simulated consent revocations. Run offline in sandbox. Retain original model/guard separation.
- ScoutBench: expand 28 existing intent cases with 5,000 proposed examples across intent (1,200), multi-turn memory (1,500), research tools (1,000), evidence grounding (600), failures/adversarial (700). These are targets, not existing data. A smaller high-quality set is acceptable for first submission. Split by business, task template and paraphrase family BEFORE generating variants; manually review held-out sets; never train on test cases. Use synthetic/authorized de-identified data, permitted teacher outputs and sources; no scraped lead contacts, private call transcripts or customer records in public training data. Record generation model, prompt version, license and review provenance.
- Scout Brain: baseline small supported open-weight model (Qwen3-4B is a candidate, not confirmed for all tracks); compare existing rules-only and Sarvam-105B guarded system, base, prompt-optimized, SFT and optional GRPO/multi-turn RL where Halo supports it. Start with schema-constrained outputs and LoRA/QLoRA only if supported, tiny smoke test, then scale if improvement. Preserve guardrails in deployment and keep provider fallback. Model weights/version pinned, shadow evaluation, canary and rollback; no online self-updating model.

Reward proposal: 30% task completion, 25% state/memory correctness, 20% grounded evidence, 15% efficient tools, 10% language quality. Deterministic validators handle schema, final state, dependency reuse, permissions and budget; WhiteCircle/judges handle subjective relevance and language. Severe unauthorized actions, fabricated evidence or state corruption fail the episode regardless of other rewards. Cost rewards conditional on successful completion, so doing nothing cannot win. Calibrate judges against human-labeled samples; test reward hacking and disagreement. Record raw and guarded metrics separately.

Eval metrics: exact intent/arguments, state transition success, valid action schema, evidence support, guard repairs, false completion, safe refusal/clarification, approved action success, tool calls/cost per successful episode, latency, robustness across language/vertical. Targets (not results): intent >=95%, valid schemas >=99%, state correctness >=95%, unsupported claims <2%, unnecessary calls down 30%, cost/success down 50%, zero unauthorized actions in test suite. Report sample size, per-slice performance, confidence intervals, failure cases and actual cost. Never imply zero test failures guarantees production safety.

### 6.3 EvalOps and observability

Version prompts, model configs, tools, fixtures, reward weights and dataset splits. Run deterministic CI smoke evals; separate paid/LLM judge runs under budget. Run paired comparisons, ablations, model/provider cost breakdown, regression alerts and experiment registry. Add creative eval (brand consistency, visual/caption quality, language, claims), voice eval (STT intent, latency, interruption, false confirmations) and sales simulator eval (disclosure, opt-outs, factual pitch, handoff, no unauthorized follow-up). Keep customer calls out of competition datasets unless separately consented, licensed and safely anonymized; default synthetic.

### 6.4 Scout MCP server for Claude and ChatGPT

Build on [MCP-01](../../plan.md#phase-3-providers-and-executor) with an authenticated remote Model Context Protocol server for Claude custom connectors and ChatGPT custom apps. Use Streamable HTTP for the hosted connector and stdio for local development and replay. Verify setup, authentication and tool availability in both clients on supported accounts and workspaces. [Claude custom connector setup](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) · [ChatGPT custom MCP setup](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt)

Expose typed tools for reading the business profile, creating, revising and reading investigations, and exporting the evidence-backed brief. For example, an owner can ask Claude or ChatGPT to revise a local competitor investigation and retrieve the updated brief. Route tool calls through Scout's existing validation, workspace permissions, budgets and Rewind. Use revocable, workspace-scoped OAuth access, return validated summaries and evidence references, and keep raw retrieved content out of tool-calling contexts.

Once B2B outreach is available, add tools to preview prospect searches, draft campaigns and check outcomes. A campaign draft can link back to Scout for owner approval. The same Scout dispatch policy governs every call.

## 7. Implementation architecture and contracts (proposed)

Reuse pnpm monorepo, Fastify, Supabase/PGlite, Vercel frontend/API and R2. Add separate admin entry or route group with SERVER-side RBAC; not just hidden UI. Start with durable Postgres job/outbox worker outside short-lived Vercel Functions; evaluate Redis/BullMQ only if operationally justified. Long tasks (discovery polling, calls, render, publish, website deploy) use durable jobs, leases, reconciliation, per-tenant and per-provider quotas, dead-letter/manual retry and idempotency. Do not put secrets in public client bundles. Signed webhooks, replay protection, audit trails, redacted logs, encrypted provider tokens, tenant isolation and test/live separation.

Suggested new modules (adapt to repo conventions, do not duplicate existing modules):

```text
apps/web/src/admin/             # internal routes, lead table, campaigns, call review
apps/api/src/admin/             # RBAC-enforced admin APIs
packages/leads/                # discovery contracts, scoring, verification, CRM
packages/agent-runtime/         # typed action registry + policy adapter
packages/sites/                # SiteSpec, templates, validation, rendering
packages/social/               # calendar, official platform adapters, publish receipts
packages/voice-memory/          # events, projections and provenance (reuse Rewind)
workers/jobs/                  # durable async orchestration
training/scout-gym/             # Halo adapter and deterministic episodes
training/scout-brain/           # model config, SFT/RL recipes and checkpoints manifests
evals/scoutbench/              # dataset manifests, validators, reports
```

Suggested data groups: `lead_searches`, `business_leads`, `lead_sources`, `digital_audits`, `contact_eligibility`, `suppressions`, `campaigns`, `campaign_members`, `call_attempts`, `call_events`, `consent_records`, `customer_links`; reuse existing `business_profiles`, projects, revisions, evidence, storyboards and renders. Add `voice_events`, `sites`, `site_versions`, `social_connections`, `content_items`, `publication_attempts`, `inquiries`, `jobs`, `spend_ledger`, `prompt_versions`, `eval_runs` as needed. Use unique external IDs, tenant-scoped keys, UTC timestamps, immutable audit history and explicit retention/deletion. Migrations additive, test RLS/permissions on real Postgres and local PGlite compatibility.

API sketch (all new routes are proposals; align with current API naming):

- `POST /v1/admin/lead-searches`, `GET /v1/admin/lead-searches/:id`, `GET /v1/admin/leads`, `GET /v1/admin/leads/:id`, `POST /v1/admin/leads/:id/audit`.
- `POST /v1/admin/leads/:id/demo`, `POST /v1/admin/campaigns`, `POST /v1/admin/campaigns/:id/approve`, `POST /v1/admin/leads/:id/call` (eligibility gate), `POST /v1/admin/campaigns/:id/pause`, signed provider callback.
- `POST /v1/admin/leads/:id/convert` (authorization), `POST /v1/projects/:id/voice/actions`, site preview/version/publish/rollback routes, social connection/draft/approve/publish routes, metrics and eval-run routes.

Use consistent typed errors, cursor pagination, idempotency key on mutating operations, permission checks at dispatch, expected revision/version checks and cost receipts. Public endpoints have rate limits. Separate synthetic/live provenance in all UI and exports.

## 8. Execution backlog and acceptance criteria

| ID | Priority | Scope | Acceptance criteria / dependencies |
|---|---|---|---|
| V2-GYM-01 | P0 competition | Replay adapter | Seeded episode resets; typed action + state + rewards; no live side effects; tests against Rewind |
| V2-EVAL-01 | P0 competition | Dataset & baseline | Frozen held-out split, human-reviewed subset, raw/guarded baselines, cost report; GYM-01 |
| V2-TRAIN-01 | P0 competition | SFT smoke/scale | Supported Halo model, reproducible config, measured held-out comparison; EVAL-01 |
| V2-TRAIN-02 | P1 competition | RL | Optional after SFT, deterministic reward + calibrated judges, no leakage; TRAIN-01 |
| V2-TRAIN-03 | P0 competition | Demo/report | Reproduce baseline and best checkpoint (or negative result), manifests, permitted assets, track evidence; EVAL-01 |
| V2-ADMIN-01 | P0 product | Admin shell/RBAC | Non-admin cannot access routes/API/data, tested tenant boundaries |
| V2-LEAD-01 | P0 product | Treg discovery spike | Verified endpoint contract/cost, HSR test query, raw provenance and labeled replay; ADMIN-01 |
| V2-LEAD-02 | P0 product | Search jobs/table | Cursor, dedupe, budget, filters, cancellation, export; LEAD-01 |
| V2-LEAD-03 | P0 product | Website audit/scoring | Unknown vs missing distinct, manually checked pilot sample, source/score explanations; LEAD-02 |
| V2-CRM-01 | P0 product | Lifecycle/eligibility | Independent status fields, source of opt-in, suppression and expiry; ADMIN-01 |
| V2-VOICE-01 | P0 product | Customer chat and voice on the web | Complete the conversation on mobile web with transcript, result preview, typed fallback and undo; preserve existing flows |
| V2-MEM-01 | P0 product | Voice event log/action registry | Confirmed facts, restore, dependencies, stale result rejection; reuse existing VMEM/AGENT design |
| V2-MOBILE-01 | P1 product | iOS and Android app pilot | Repeatable cable install on a physical iPhone and Android phone. Verify voice reply, interruption, typed fallback, reconnect and conversation resume. V2-VOICE-01, V2-MEM-01 |
| V2-MOBILE-02 | P2 optional | Google Play distribution | Verify Android App Bundle install through internal testing. Consider public release after applicable account requirements and owner approval. V2-MOBILE-01 |
| V2-UI-01 | P1 product | Customer UI refinement | Review the web and app conversation on small screens with keyboard, screen reader and reduced motion. Prioritize fixes and additional screens based on observed tasks. V2-VOICE-01; add device coverage with V2-MOBILE-01 |
| V2-SITE-01 | P0 product | Website draft renderer | Validated SiteSpec, accessible preview, no generated arbitrary scripts; verified business profile |
| V2-DEMO-01 | P1 product | Private demo + onboarding conversion | Owner-authorized share, verified facts, no public launch, cap spend; LEAD-03, CRM-01, SITE-01 |
| V2-CALL-01 | P0 product | Simulated voice sales agent | Disclosure, stop/opt-out, handoff, no false promises, typed dispositions; CRM-01 |
| V2-CALL-02 | P1 gated | Real telephony adapter | Legal/TSP approval, declared A2P use, compliant route, eligibility recheck, suppression, signed webhook/idempotency; CALL-01 |
| V2-SITE-02 | P1 product | Website publishing | Ownership and owner approval, HTTPS, rollback, export; SITE-01 |
| V2-SOC-01 | P1 product | Calendar & Instagram | Official OAuth, approvals, verified publish receipts, reconnect/revoke; MEM-01 |
| V2-GROW-01 | P1 product | Inbound inquiry/reception | Verified opt-in, source attribution, human escalation, no false bookings; SITE-02 |
| MCP-01 | P1 product | Scout MCP connector | Connect Claude and ChatGPT to an authorized workspace and complete the investigation-to-brief replay journey in both clients. Verify revoked access and cross-workspace denial. Existing `plan.md` item |
| V2-B2B-01 | P1 product | Customer prospecting and simulated outreach | Customer finds and reviews nearby prospects, approves an agent script and budget, and sees simulated call outcomes. Verify workspace isolation and opt-outs. V2-LEAD-02, V2-CALL-01 |
| V2-B2B-02 | P1 gated | Live customer voice outreach | Verify approved routing for the customer, eligibility rechecks, pause/cancel, deduplicated dialing and human follow-up. V2-B2B-01, V2-CALL-02 |
| V2-OPS-01 | P0 product | Jobs/cost/audit | Durable outbox, reserved budget, recovery, concurrency limits, audit, secret isolation |
| V2-EVAL-02 | P1 product | Continuous evals | Prompt versions, model comparison, creative/voice/sales regression gates; EVAL-01 |
| V2-GROW-02 | P2 product | Reviews/local SEO/digests | Real measured metrics, owner controls, no fabricated attribution |
| V2-LANG-01 | P2 product | Interpretation | Consenting bilingual test users, clear failure handling; existing LANG backlog |

**Reconciled 2026-12-05:** these IDs are tracked in [`plan.md` §8 Scout 2.0](../../plan.md#scout-20-reconciled-2026-12-05-from-docsscout-v2-planmd), which lists where each one went. V2-OPS-01, V2-MEM-01 and V2-LANG-01 are folded into existing items, and V2-EVAL-02 is renamed V2-EVALOPS-01. The Halo items (V2-GYM-01, V2-EVAL-01, V2-TRAIN-01 to V2-TRAIN-03) are not being pursued, so the competition sprint in §9 is inactive. Statuses live in `plan.md`.

V2-prefixed IDs above are proposed. MCP-01 references the existing implementation backlog item. Reconcile overlaps with AGENT/VMEM/RW-GIT/REEL/LANG and the current backlog. Update `plan.md` with owner/status/dependencies; follow branch convention and log actual tests. Definition of done: tests, API/contract review, docs, replay path, migrations where needed, measurable acceptance, security/privacy review and feature flag for paid or irreversible integrations. `pnpm check` plus Python tests for affected workers, integration tests, real-provider smoke tests only under explicit approval and budget.

## 9. Delivery plan

### Competition sprint: Dec 3-10, 2026 (separate from commercial launch)

- Dec 3-4: verify Halo tracks and credits, build deterministic Gym adapter, freeze initial benchmark, establish baseline, generate permitted synthetic data.
- Dec 5-6: SFT small supported model, smoke on budget, evaluate and document raw/guarded behavior.
- Dec 7-8: optional RL if environment and baseline stable; improve reward validation; build a small demo showing correction/reuse/failure recovery. Do not spend on RL if SFT or evaluator is unreliable.
- Dec 9: reproducibility run, held-out test, report real results and limitations, compare cost and quality; review release licenses.
- Dec 10: submit eligible Halo work; confirm exact cutoff/timezone. If training fails, submit honest measured baseline and engineering artifacts only if track permits.

### Product sprint 1 (proposed 2 weeks after competition)

Admin RBAC, live Treg spike and replay adapter, lead table, digital audit and CRM; clean voice UI; website draft templates; simulated sales calls and eligibility controls. Start with a small manually verified HSR pilot, no automated outreach. Actual delivery depends on team capacity.

### Product sprint 2 (proposed following 2-4 weeks)

Private demos, owner-authorized onboarding, website publishing, Instagram OAuth/publishing and approved calendars, opt-in/inbound reception. Real outbound only if telecom/legal gate passes. Pilot with 3-5 willing businesses; measure conversion, cost, satisfaction and retention. Then extend categories/languages and add recurring reports and reviews.

### Product follow-on pilots

- **MCP.** Run the investigation-to-brief journey in Claude and ChatGPT against a replay workspace before enabling access to customer workspaces.
- **B2B outbound.** Pilot customer prospect search and simulated calls after shared discovery and calling controls are ready. Use a small approved contact list for the first live pilot once customer routing and eligibility are verified.
- **Mobile app.** Start the chat-and-voice pilot with cable installs on iOS and Android. Use device feedback to refine the customer UI, then evaluate Google Play testing for Android.

## 10. Credits and budget

Explicit dollar credits supplied by user total $1,465: WhiteCircle 500, Modal 200, Baseten 200, Nebius 150, Meta 100, OpenAI 100, Mistral 100, NVIDIA 100, OpenRouter 15. Plus 150 HF credits, 100 Lovable credits, 10,000 Firecrawl credits, 50,000 Tavily credits and two months Mistral Pro. AWS evaluation compute is not participant compute. Not all credits are necessarily activated. Individual expiration, billing units, usage restrictions and allowed output retention must be confirmed. No obligation to exhaust balances.

| Partner | First eligible use |
|---|---|
| WhiteCircle | Judge calibration and trajectory rewards |
| Modal/HF/NVIDIA | Training and benchmark compute; stop idle resources |
| Baseten | Isolated training rollouts |
| Nebius/OpenAI/Mistral/Meta | Permitted synthetic data, labeling and teacher comparison |
| OpenRouter | Small cross-model eval set |
| Firecrawl/Tavily | Permitted grounding datasets/tools for the Halo track |
| Lovable | Optional competition demo, not a dependency |

Reserve a modest first-run budget per provider (e.g. 10-20% of confirmed allowance); record token/GPU/run usage and stop at cap. Scale only after held-out improvement. Maintain separate credentials, ledger and projects for commercial vs competition work. Track infrastructure/telephony/website/domain/social costs separately; never promise free websites indefinitely because credits expire. Domain costs and any pass-through charges disclosed before purchase.

## 11. KPIs, guardrails and pilot economics

Pilot goals (hypotheses, not results): >=90% precision for manually verified website-gap candidates; 3-5 opted-in businesses onboarded; first useful preview within 15 minutes excluding external provisioning; publish reliability >=99% in defined integration tests; zero unauthorized calls/posts in tests; 100% opt-out enforcement; p50/p95 latency, costs and error rate reported separately. Measure actual lead-to-opt-in-to-customer conversion; never use scraped-list size as TAM or revenue.

Potential pricing experiments: website setup + recurring growth subscription, or simple monthly bundles with clear content/usage limits; validate willingness to pay before setting prices. Calculate contribution margin = collected revenue - attributable provider/media/hosting/telephony/payment/support variable costs; CAC = attributable acquisition spend / new paying customers, with time window and actual outcomes. Avoid promises of ranking, sales or guaranteed engagement.

## 12. External verification and open blockers

- Treg local business API: https://treg.io/local-business (advertised endpoints visible in search result; full page/schema could not be accessed at planning time). Screenshot claims not independently verified; run authorized low-budget discovery test first.
- TRAI September 18, 2026 official summary: https://www.pib.gov.in/PressReleasePage.aspx?PRID=2311989&lang=2&reg=48 . Check underlying regulation, current implementation, operator policies, DLT/number series and counsel before real promotional voice deployment. This plan is not legal clearance.
- Meta official Instagram API documentation: https://www.postman.com/meta/instagram/documentation/6yqw8pt/instagram-api . Confirm chosen OAuth flow, scopes, app review, account type and media support.
- Halo competition: https://whitecircle.com/halo/competition ; Halo code: https://github.com/whitecircle/halo . Confirm track rules and supported base models/algorithms; no assumed access to GPUs or unlimited credit.
- Existing repo: https://github.com/harshsinha-12/scout ; existing `plan.md` is living source of execution status. This roadmap does not implement features, trigger calls, create customer sites or change the repository.

**Immediate next action:** merge a roadmap document and reconcile the backlog in a PR. In parallel, implement the narrow Scout Gym baseline and Scout Admin Treg replay/contract spike (using separately permitted resources). Do not attempt every feature before Dec 10. The competition builds durable intelligence; the product sprint builds a repeatable, consent-aware customer journey.
