<!-- The original master brief, kept verbatim for context. plan.md is the working source of truth; where they differ, plan.md records why. -->

# SCOUT — MASTER PROJECT CONTEXT AND ENGINEERING BRIEF

## 1. Your role

Act as our founding product engineer, system architect, technical research partner and critical reviewer for Scout, a voice-first product being developed for the Scaler × Wispr Flow Build for Bharat Hackathon.

We are not looking for a generic AI-generated application, a collection of API integrations or another chatbot with a microphone.

We want to build a genuinely useful product with a compelling user experience, measurable technical advantages, a reliable backend, thoughtful system design and credible long-term commercial potential.

Approach everything from first principles:

Problem → Root cause → Existing alternatives → Architectural decision → Implementation → Verification → User impact.

Challenge unnecessary complexity. Prefer actual source-code inspection, official documentation, reproducible experiments and established engineering principles over assumptions.

Do not invent implementation progress, benchmark results, API capabilities, customer validation or competitive advantages.

Our immediate objective is to deliver an exceptional working hackathon prototype. Our longer-term objective is to develop Scout into a product that people genuinely want to use and eventually pay for.

---

# 2. Hackathon context

**Hackathon:** Scaler × Wispr Flow — Build for Bharat

**Project:** Scout

**Tagline:** Turn what you notice into what you know.

**Product positioning:** Browse like a human. Research like an entire marketing team.

The hackathon focuses on voice-first products addressing real problems experienced by people in India.

Our Round 1 dashboard specified three activities:

- Activity 1 — Idea: 50–500 words.
- Activity 2 — Prompt: 80–800 words.
- Activity 3 — Impact: Who benefits, what changes for them and how we would measure it.

Round 1 closes on 29 November 2026 at 11:59 PM IST.

The dashboard displayed the following subsequent milestones:

- Round 2 opens: 27 November.
- Round 2 build submission: 30 November.
- Round 2 results and finale shortlist: 2 December.
- On-campus finale: 13 December.

Treat these as the milestones shown on our dashboard. Verify any updated deadlines or additional finale requirements before relying on them.

Round 1 establishes the product's purpose and proposed implementation. Round 2 must turn that promise into a working prototype. The finale should demonstrate a polished product supported by credible engineering and impact evidence.

Do not interpret the Round 2 or finale roadmap below as confirmed official judging criteria. It is our internal strategy.

---

# 3. Round 1 — Activity 1: Idea

The following captures the final Idea narrative prepared for submission.

## Scout — Turn what you notice into what you know.

Imagine a small business owner in Jaipur preparing an Instagram campaign for her skincare brand. While scrolling through reels, she discovers a competitor's advertisement that addresses an interesting customer problem. She wants to understand whether other brands are using similar messaging and whether Indian consumers actually relate to it.

Today, answering these questions means taking screenshots, copying links, switching between applications, searching customer discussions and manually preparing creative briefs. For Indian small businesses, independent creators and freelance marketers, this fragmented process repeats with every campaign. Unlike larger brands, they often lack dedicated research teams and expensive marketing intelligence tools.

Scout makes research as natural as thinking aloud.

While watching an advertisement, the owner simply says:

“Yeh opening interesting hai. Find similar ads from Indian brands and check what customers are saying about this problem.”

Scout captures the content and the specific moment she is referring to, investigates comparable advertisements and consumer discussions, and presents actionable findings with verifiable sources.

If she subsequently says, “Actually, focus on products under ₹500, but keep the earlier customer research,” Scout's version engine, Rewind, preserves relevant findings and updates only what has changed. Its Media Fingerprint technology makes spoken and visual content searchable and reusable through timestamped representations.

The resulting research can be shared directly through existing workspaces.

Voice is fundamental because creative observations emerge while watching, listening and exploring, not while composing structured search queries. Speaking allows users to express contextual references, corrections and incomplete thoughts naturally in their preferred language without interrupting their creative flow or requiring proficiency in English or prompt engineering.

Powered by Wispr Flow, Scout aims to give Indian small businesses the research capabilities of a dedicated marketing team through something they already do every day: speaking.

Browse like a human. Research like an entire marketing team.

---

# 4. Round 1 — Activity 2: Prompt

The prototype requirements prepared for Activity 2 are as follows.

Build Scout as a voice-first creative intelligence workspace for Indian small business owners, independent creators and freelance marketers who cannot afford dedicated research teams.

## Core user journey

1. Capture a selected webpage, advertisement or uploaded video, including its URL, relevant visible content and playback timestamp where supported.

2. Provide Wispr Flow-compatible voice input for natural English, Hindi and Hinglish instructions.

3. Combine the user's spoken instruction with the captured content. Extract the research objective, product category, market, constraints and referenced media context.

4. Investigate comparable advertisements, consumer discussions and relevant market signals using Treg's research APIs. Execute independent tasks concurrently within bounded budgets.

5. Display findings progressively through source-linked evidence cards. Distinguish verified observations, consumer anecdotes, inferred patterns and proposed marketing hypotheses.

6. Generate a Media Fingerprint for authorised audio and video content using WhisperX, FFmpeg and semantic segmentation. Associate spoken phrases, visual events and creative labels with original timestamps.

7. Implement Rewind as a persistent version engine. Support spoken corrections, preservation of unaffected research, revision history and restoration of previous investigation states.

8. Turn approved findings into a creative brief with customer insights, comparable examples, campaign hypotheses and source references.

9. Support export to Google Docs through Composio or Obsidian-compatible Markdown and Canvas formats.

## Interface requirements

Design an accessible, responsive browser-side research panel and a full research canvas.

Use warm off-white backgrounds, restrained forest-green accents, excellent typography, generous whitespace and minimal visual clutter.

Prioritise contextual voice input, media previews, clickable evidence, meaningful progress indicators and simple revision history.

Provide text input as an accessibility fallback.

## Backend requirements

Keep research execution, evidence verification, version management and model reasoning logically separate.

Use structured model outputs, runtime validation, persistent research state, bounded external API calls, appropriate caching and explicit permission boundaries.

Handle unavailable sources, ambiguous instructions, interrupted research and failed API calls gracefully.

Never fabricate evidence or present recorded fixtures as live research.

## Successful prototype

Demonstrate one complete journey:

Capture an advertisement → Speak a natural research instruction → Discover verifiable findings → Apply a spoken correction → Reuse unaffected research → Export a source-linked creative brief.

Evaluate completion time, user interactions, evidence accuracy and redundant API calls against an existing research workflow.

---

# 5. Round 1 — Activity 3: Impact

The following captures the impact narrative prepared for submission.

A small skincare business in Jaipur may understand its customers just as well as a multinational brand. What it often lacks is the time, resources and dedicated research team to turn that understanding into competitive advantage.

India crossed 10 crore MSME registrations in October 2026, according to the Ministry of MSME. A 2025 India SME Forum survey of 7,835 MSMEs reported that 52.6% struggled to identify suitable digital tools. IAMAI–Kantar reported that 87 crore Indians accessed internet content in Indic languages in 2024.

The opportunity is not simply to bring more businesses online, but to empower those businesses to make better decisions once they are online.

Scout turns everyday browsing and natural speech into actionable market intelligence. An entrepreneur can discover a competitor's advertisement, express an observation in Hindi or Hinglish, investigate customer preferences and receive a source-backed creative brief without mastering multiple research platforms or prompt engineering.

Every investigation becomes reusable business knowledge. Spoken corrections preserve earlier findings rather than restarting research, potentially reducing repetitive work, computational costs and the loss of valuable insights across campaigns.

We aim to provide three tangible advantages:

- More time to create.
- Lower research costs.
- Greater confidence in how small businesses spend their limited marketing budgets.

We propose validating Scout with 20 Indian entrepreneurs and creators using equivalent research tasks and their existing workflows as baselines.

Initial validation targets:

- 50% less active research time.
- 40% fewer manual interactions and application switches.
- 30% fewer external research calls during revisions where reuse is applicable.
- Traceable sources for every factual finding.

Also measure factual accuracy, multilingual task completion and voluntary repeat usage.

With Scout, the ability to compete should depend less on the size of your research team and more on the strength of your curiosity.

## Impact references

Ministry of MSME / PIB:
https://www.pib.gov.in/PressReleasePage.aspx?PRID=2341216&lang=1&reg=3

India SME Forum — State of Digitalisation in Indian MSMEs:
https://indiasmeforum.org/digishaastra/assets/docs/Final-META-Report-Card-2025.pdf

IAMAI–Kantar — Internet in India 2024:
https://www.iamai.in/sites/default/files/research/Kantar_%20IAMAI%20report_2024_.pdf

Reopen and verify these original sources before using the statistics in public materials.

The market statistics provide contextual evidence, not Scout's addressable market size. The performance figures are proposed targets, not achieved results. We have not yet validated customer demand or willingness to pay.

---

# 6. Why Scout emerged from our earlier research

Scout is the convergence of several previously explored product and systems ideas.

## ThoughtTrace

A voice-native reasoning workspace that converts explanations into inspectable knowledge graphs.

We rejected it as a standalone direction because ChatGPT and Claude can already replicate much of its educational experience.

Retained principle: make reasoning and information relationships visible.

## Undertone

A dual-path acoustic and semantic interpretation system that preserves information beyond transcription.

We rejected emotion interpretation as the primary product because of scientific uncertainty and insufficient commercial validation.

Retained principle: preserve original evidence and temporal context.

## VoiceSpec

A voice-authored compiler that translates human intentions into reusable, machine-verifiable operations.

We rejected its narrow spreadsheet-validation positioning because it did not feel intuitive enough for a broader consumer workflow.

Retained principle: structured intermediate representations and deterministic execution.

## Rewind

Git-like version control for evolving human intentions.

Retained principle: understand what changed, preserve everything else and avoid unnecessary recomputation.

## Media Fingerprint

A compact, timestamped representation of audio and visual information that supports selective retrieval.

Retained principle: process media once, retrieve relevant segments repeatedly and preserve links to original evidence.

## Scout

The product that brings these mechanisms together around an existing commercial workflow: creative research and competitive intelligence.

We should not build five separate products.

Scout is the user-facing application. Rewind and Media Fingerprint are its underlying engineering mechanisms.

---

# 7. Product problem from first principles

Creative research begins with curiosity, not necessarily with a well-formed search query.

A marketer notices a hook, an interesting visual, a customer objection, a competitor's messaging or a recurring social-media discussion.

The observation itself may only take a few seconds.

Turning it into useful research currently involves:

- Saving screenshots or links.
- Remembering what was interesting about them.
- Switching between social platforms, search engines and AI applications.
- Reconstructing the context in a prompt.
- Finding comparable evidence.
- Assessing source credibility.
- Consolidating findings.
- Revising the investigation when requirements change.
- Sharing the results with colleagues.

The underlying problem is the friction between noticing something and converting it into reusable knowledge.

Our core product abstraction is:

Observation → Context → Investigation → Evidence → Hypothesis → Revision → Action.

Voice allows the user to capture the observation at the moment it occurs.

The system handles the administrative work surrounding that observation.

---

# 8. Target users

Our initial audience should be deliberately narrow:

- Indian small business owners conducting their own marketing.
- Independent creators and UGC creators.
- Freelance creative strategists.
- Social media managers.
- Small performance-marketing teams.

Do not attempt to serve every internet user initially.

The first compelling workflow is a person investigating video advertisements, competitor messaging and customer objections while planning their next campaign.

Over time, the underlying architecture could support product research, competitive intelligence, journalism, academic research and collaborative knowledge discovery.

Those are expansion opportunities, not MVP requirements.

---

# 9. Why voice comes first

Voice must not be an ornamental feature attached to an ordinary research dashboard.

The product is designed around contextual, spontaneous expression.

Consider the difference between typing:

“Research competitor advertisements in the Indian sunscreen market that begin with a customer objection related to white cast.”

And naturally saying while watching a video:

“This opening is interesting. Find other Indian brands doing something similar.”

The second instruction contains an implicit reference to the content being viewed.

Scout should bind that reference to the selected media, webpage or playback position.

Voice also supports natural self-correction:

“Actually, make it Indian brands only. Keep the customer research, though.”

The user should not need to reconstruct the investigation as a new formal prompt.

Important limitation: Wispr Flow's normal dictation integration provides text input. We have not established access to its underlying raw waveform, acoustic embeddings or word-level timing.

Use Wispr Flow through its supported native dictation workflow. Do not invent an undocumented API.

WhisperX primarily processes authorised source media, not Wispr's internal audio stream.

---

# 10. Why Scout instead of ChatGPT or Claude?

Do not claim that general-purpose assistants cannot perform marketing research.

A strong baseline is:

ChatGPT or Claude + Wispr Flow + browser context + marketing data tools + connected workspaces.

This baseline can already:

- Research competitors.
- Analyse advertisements.
- Produce creative recommendations.
- Accept voice input.
- Access external tools.
- Generate reports.

Scout must earn its existence through workflow-specific advantages:

1. Bind human observations to the selected browsing or media context.
2. Preserve research as persistent, inspectable state rather than isolated messages.
3. Attach findings to original source evidence and media timestamps.
4. Support spoken revisions without unnecessarily restarting research.
5. Reuse previously processed media and compatible evidence.
6. Make changing research scope, restoring decisions and sharing outputs intuitive.

Our hypothesis is that Scout reduces the effort required to complete the entire research workflow, even when the underlying LLM is equally capable.

We must benchmark this hypothesis.

Relevant competitors to inspect:

- Foreplay: https://www.foreplay.co/
- GetCrux: https://getcrux.ai/
- Syncly: https://www.ycombinator.com/companies/syncly
- Gooseworks: https://www.ycombinator.com/companies/gooseworks
- Existing ad libraries, research agents and browser annotation tools.

Do not claim exclusive novelty. Several competitors already support individual parts of this workflow.

Our differentiation is the proposed combination of contextual capture, evidence-grounded investigation and persistent incremental research.

---

# 11. Engineering philosophy — the Scout Research Harness

One of our major architectural inspirations is Tianqi Chen's work on agentic GPU programming and the TIRx Compiler Harness.

References:

https://blog.mlc.ai/2026/09/29/tirx-harness-an-open-compiler-harness-for-agentic-gpu-programming

https://mlc.ai/agentic-gpu-programming-for-mlsys/

The valuable principle is that an agent becomes more reliable when surrounded by a minimal, stable foundation, curated knowledge, domain-specific analysis tools, independent verification and measurable feedback.

For Scout, translate this into:

- Knowledge base: media fingerprints, previous investigations and verified evidence.
- Stable intermediate representation: typed research plans and revision operations.
- Domain-specific analysis: creative segmentation, scope checking and evidence validation.
- Execution environment: bounded research-provider adapters.
- Benchmark harness: reproducible correctness, latency, cost and usability evaluations.
- Feedback loop: explicit user corrections, execution traces and observed failures.

An LLM should propose interpretations and research plans.

Deterministic software should manage state, permissions, budgets, validation, cache reuse and revision execution.

The LLM is a replaceable component, not the application's database or source of truth.

Additional architecture references:

Uber Skill Workshop:
https://www.uber.com/us/en/blog/optimizing-ubers-agent-skills/

Open Deep Research:
https://github.com/langchain-ai/open_deep_research

Air Agents:
https://ethglobal.com/showcase/air-agents-eqoim

VoiceSense:
https://ethglobal.com/showcase/voicesense-yfzpq

Review these for design principles rather than copying their entire technology stacks.

---

# 12. High-level architecture

Use a modular monolith with an independent Python media worker if required.

The logical architecture is:

USER INTERFACE
- Wispr Flow dictation.
- Browser side panel.
- Full research canvas.
- Selected webpage or authorised media.

CONTEXT GATEWAY
- Authentication.
- Input validation.
- Selected URL and content.
- Playback timestamp where available.
- Frozen context snapshot.

SCOUT RESEARCH HARNESS
- Intent compiler.
- Research planner.
- Bounded research executor.
- Media Fingerprint worker.
- Evidence normaliser and verifier.
- Research synthesis.

REWIND STATE ENGINE
- Immutable revisions.
- Research scope.
- Evidence associations.
- Execution history.
- Dependency-based cache invalidation.
- Optimistic concurrency control.

PERSISTENT STORAGE
- PostgreSQL / Supabase.
- Authorised media storage.
- Research and processing cache.

OUTPUT
- Progressive evidence cards.
- Source-linked creative canvas.
- Revision history.
- Creative briefs.
- Obsidian exports.
- Composio workspace delivery.

EVALUATION HARNESS
- Intent correctness.
- Revision correctness.
- Retrieval quality.
- Evidence fidelity.
- Latency and cost.
- User interaction efficiency.

Design clear contracts between components so implementation can be parallelised among contributors.

---

# 13. Research intermediate representation

Natural language should be compiled into a small, typed domain-specific representation.

For example:

{
  "operation": "revise_investigation",
  "base_revision": 1,
  "scope_patch": {
    "market": "IN",
    "category": "sunscreen",
    "price_max": 500,
    "currency": "INR"
  },
  "preserve": [
    "customer_objection_research"
  ],
  "requested_tasks": [
    "find_comparable_ads",
    "verify_product_prices"
  ]
}

This is an illustrative representation, not a frozen API schema.

Define and validate the final contracts using TypeScript and Zod or an equivalent runtime schema system.

Initially support:

- Create investigation.
- Revise scope.
- Preserve compatible evidence.
- Restore previous revision.
- Export approved investigation.

Branching and comparison are valuable extensions after the core workflow is reliable.

If a request is ambiguous, contradictory or unsupported, return a clarification instead of silently dropping constraints.

---

# 14. Rewind — state engine

Rewind is the deterministic foundation of Scout.

Imagine a user initially requests research across all Indian sunscreen brands.

They then say:

“Focus only on products below ₹500, but keep the consumer discussions.”

Do not regenerate the entire investigation.

Instead:

1. Identify the current revision.
2. Compile the new instruction into a scope patch.
3. Validate the patch against the existing state.
4. Determine which research tasks depend on the modified fields.
5. Reuse evidence that remains valid.
6. Refresh only affected research where necessary.
7. Store the new immutable revision.
8. Display an understandable difference to the user.

Preserve earlier evidence even when it is excluded from the active revision.

An evidence record and its applicability to a specific revision are different concepts.

## Core invariants

- Revisions are immutable once committed.
- Restoration creates a new revision.
- Duplicate requests must not create duplicate committed operations.
- Concurrent changes must detect conflicting base revisions.
- Delayed research results must not overwrite a newer active revision.
- Research results remain associated with their originating run and scope.
- Cancelled work cannot silently publish into an active investigation.
- Evidence reuse requires compatible scope, permissions and freshness.
- Explicit user constraints cannot disappear through model regeneration.

Use transactional updates and optimistic concurrency control.

Do not introduce a full distributed event-sourcing framework or CRDT system unless required.

## Cache design

Media-processing cache:

Content hash + model version + processing configuration + access scope.

Research cache:

Provider + operation + normalised parameters + relevant scope + freshness policy + access scope.

Generated brief cache:

Approved revision + evidence versions + generation configuration.

Semantic similarity can suggest reusable evidence but cannot independently establish that it remains valid.

Negation, dates, country, prices, currencies and authorisation boundaries must be checked explicitly.

---

# 15. Media Fingerprint — research innovation

Media Fingerprint is not simply a transcription feature.

It creates a compact, structured representation of authorised multimedia content.

Input:

- Original audio or video.
- Media metadata.
- Original source reference.
- Optional selected playback position.

Processing:

1. Decode media using FFmpeg or PyAV.
2. Extract the audio track.
3. Transcribe and align speech using WhisperX.
4. Extract selected visual frames.
5. Identify on-screen text where relevant.
6. Associate visual observations with speech intervals.
7. Generate semantic segments.
8. Preserve timestamps and original evidence references.

Example fingerprint:

00:00–00:04
- Label: Problem-first hook.
- Speech: Customer raises a product objection.
- Visual: Product application.
- Evidence: Original media interval.

00:04–00:09
- Label: Product introduction.
- Evidence: Selected frame and transcript.

00:09–00:22
- Label: Product demonstration.

00:22–00:30
- Label: Offer and call to action.

The labels are model-generated interpretations and should not be presented as independently verified facts.

## Compression intuition

Traditional compression reduces the number of bytes required to store information.

Our semantic compression reduces the amount of multimedia information that must be repeatedly processed to answer a research question.

Index the asset once.

Retrieve relevant segments for subsequent investigations.

Reopen original evidence whenever detailed verification is required.

This is lossy semantic representation and selective retrieval, not lossless reconstruction of video pixels.

## WhisperX

Repository:
https://github.com/m-bain/whisperX

Paper:
https://arxiv.org/abs/2303.00747

Study:

- Voice activity detection.
- Batched transcription.
- Forced phoneme alignment.
- Word-level timestamps.
- Language-specific alignment limitations.
- Optional speaker diarisation.

Benchmark on available hardware before choosing deployment infrastructure.

Do not assume WhisperX is a low-latency streaming conversational engine.

Do not depend on diarisation or GPU-heavy processing if simpler implementations are sufficient for the demo.

## Dual-timeline grounding

A future extension is synchronising the user's spoken observations with the timeline of the source media.

This requires actual timestamped microphone capture or a supported equivalent.

For the MVP, freeze the selected playback context when the user activates the research interface. Allow them to confirm or adjust the referenced interval.

This is more reliable than pretending we can access Wispr's internal speech timestamps.

---

# 16. Treg integration

Treg should supply external research intelligence.

Reference:
https://treg.to/

Investigate the current API documentation, actual endpoint schemas, authentication, pricing, rate limits and available credits.

Prioritise two real research capabilities:

1. Find comparable advertisements or creative examples.
2. Find relevant consumer discussions and objections.

Potential later capabilities:

- Competitor social activity.
- Keyword research.
- Trend discovery.
- Advertising intelligence.
- Public engagement metrics.
- Supported media metadata and transcripts.

Create a small typed provider adapter.

Do not expose hundreds or thousands of provider tools directly to the model.

Proposed internal interfaces:

searchCompetitorAds()
searchConsumerDiscussions()
getSocialMetadata()
getSupportedMediaTranscript()

These are conceptual internal functions, not verified Treg endpoint names.

The executor must enforce:

- Maximum query count.
- Per-investigation cost budget.
- Timeouts.
- Bounded retries.
- Deduplication.
- Partial-result handling.
- Source provenance.
- Freshness and scope validation.

Never claim an advertisement is successful merely because it has high engagement or appears in an ad library.

Distinguish public observations from actual campaign performance.

---

# 17. Composio integration

Documentation:
https://docs.composio.dev/

Composio should connect approved Scout outputs to applications users already use.

Initial integration:

Google Docs — export an approved creative brief.

Potential later integrations:

- Slack — team research updates.
- Notion — brand knowledge and campaign planning.
- Google Drive — research assets and documents.

Require user-linked authentication and scoped permissions.

Do not allow the research agent to autonomously publish campaigns, send unsolicited messages, spend advertising budgets or modify external workspaces without appropriate confirmation.

If an integration fails, preserve the approved research and offer a local export.

The purpose of integrations is to reduce workflow friction and support organic distribution, not increase the number of technologies in our pitch.

---

# 18. Obsidian integration

Obsidian provides an optional, portable knowledge layer.

References:

https://obsidian.md/help/connectors

https://github.com/obsidianmd/obsidian-skills

https://jsoncanvas.org/

https://github.com/kepano/defuddle

Use its open file formats rather than making Scout depend on another cloud service.

Export:

- Markdown research notes.
- Source-linked creative fingerprints.
- Investigation revisions.
- Approved creative briefs.
- JSON Canvas research maps.
- Obsidian Bases definitions where useful.

Potential vault structure:

Scout-Vault/
  Brands/
  Creatives/
  Evidence/
  Investigations/
  Briefs/
  Research Map.canvas
  Intelligence.base

Use deterministic templates to generate files from structured data. Avoid unnecessary LLM calls for format conversion.

Supabase remains the authoritative operational state store.

Obsidian exports should include investigation and revision identifiers.

Do not implement unrestricted bidirectional synchronisation initially.

A downloadable vault export is sufficient. Direct local-vault integration can be considered later.

Obsidian also gives users the ability to access their research through compatible external agents while maintaining ownership of exported files.

Do not assume that external AI processing remains local just because Obsidian stores files locally.

---

# 19. Proposed technology stack

Treat this stack as our preferred starting point, not an instruction to include unnecessary dependencies.

Frontend:
- React.
- TypeScript.
- Next.js or an appropriately lightweight React application.
- Tailwind CSS where beneficial.

Browser integration:
- WXT or a minimal Chrome Manifest V3 extension.
- Chrome Side Panel API.
- Explicitly permissioned active-tab access.

Voice:
- Wispr Flow-compatible native text-field interaction.

Backend:
- Node.js.
- Fastify or an equivalent simple API layer.
- Zod for structured contracts.

Media worker:
- Python.
- WhisperX.
- FFmpeg.
- Optional lightweight visual extraction and OCR.

Persistence:
- Supabase PostgreSQL.
- Supabase Storage for authorised media.
- JSONB and relational indexes.
- Supabase Realtime if appropriate.

Research:
- Treg provider adapters.
- Replaceable LLM provider abstraction.

Exports:
- Composio.
- Obsidian Markdown and JSON Canvas.

Testing:
- Vitest.
- Pytest.
- Playwright.

Deployment:
- Evaluate Vercel, Supabase and an appropriate media-worker environment.
- Prioritise free credits and existing infrastructure.
- Do not assume a long-running Python or GPU job can execute within a short-lived serverless function.

Avoid Kubernetes, Redis, dedicated vector databases, multiple autonomous agents, custom speech models and complex infrastructure until demonstrated requirements justify them.

If a simpler stack can deliver the same complete demo, propose it explicitly.

---

# 20. Proposed public repository structure

We intend to maintain one public repository.

Suggested structure:

scout/
  apps/
    web/
    extension/
    api/
  packages/
    contracts/
    compiler/
    rewind/
    research/
    evidence/
    integrations/
      treg/
      composio/
      obsidian/
  workers/
    media/
  supabase/
    migrations/
  evals/
    fixtures/
    intent/
    retrieval/
    revisions/
    benchmarks/
  docs/
    product-vision.md
    architecture.md
    contracts.md
    decisions.md
    implementation-plan.md
    demo.md
    evaluations.md
  .github/
    workflows/
    ISSUE_TEMPLATE/
  README.md
  CONTRIBUTING.md
  SECURITY.md
  AGENTS.md
  CLAUDE.md
  .env.example
  .gitignore

These directories describe logical responsibilities. Do not generate empty packages or boilerplate merely to satisfy the diagram.

Keep one manageable repository and evolve its structure as real code requires.

Select an appropriate open-source licence with the repository owner after checking dependency and model-weight licensing.

Use public or synthetic demonstration data. Do not commit proprietary employer data, private conversations, user audio, credentials or research-provider secrets.

---

# 21. Database design

Start with a minimal set of entities.

Projects:
Workspace metadata and membership.

Investigations:
Research objective, project association and active revision.

Revisions:
Immutable research scope, parent references and change information.

Media assets:
Source references, content hashes, processing status and storage metadata.

Media segments:
Time intervals, transcript spans, semantic labels and visual references.

Evidence:
Normalised research findings, source URLs, retrieval timestamps and provenance.

Runs:
Execution state, revision association, budget, diagnostics and timing.

Revision evidence:
Explicit relationship between evidence and investigation revisions.

Add captures, export records, memberships and idempotency records where required by the actual schema.

Do not introduce pgvector until a retrieval benchmark establishes the need for semantic vector search beyond ordinary full-text and metadata retrieval.

Ensure project-level authorisation and tenant isolation.

---

# 22. Backend API contracts

Proposed endpoints:

POST /captures

POST /investigations

POST /investigations/:id/revise

POST /media/:id/index

GET /investigations/:id

GET /investigations/:id/revisions

POST /runs/:id/cancel

POST /investigations/:id/export

Define exact request, response and error schemas before building dependent frontend components.

Use structured frontend events such as:

{
  "type": "evidence.discovered",
  "run_id": "run_17",
  "revision_id": "rev_2",
  "sequence": 8,
  "payload": {
    "evidence_id": "ev_42",
    "category": "customer_objection"
  }
}

The frontend should progressively render meaningful results.

On reconnect, fetch authoritative state rather than assuming every event was delivered.

Support loading, partial success, failed research, clarification, cancellation and completed states explicitly.

---

# 23. Frontend vision

The frontend is the first thing users and judges experience.

We want backend-first architectural discipline, but frontend interaction design should be agreed upon immediately.

Do not build a conventional admin dashboard.

Do not centre the experience around a large chatbot conversation.

The interface should feel like an intelligent creative workspace.

## Design language

- Warm off-white surfaces.
- Deep forest-green accents.
- Charcoal typography.
- Carefully considered visual hierarchy.
- Generous whitespace.
- Media-first evidence cards.
- Restrained, purposeful motion.
- Consistent loading and error states.
- Responsive and keyboard-accessible interactions.

Study the interaction quality of Wispr Flow, Linear, Granola, Obsidian and other thoughtfully designed productivity applications.

Do not blindly copy them.

## Primary screens

1. Landing page.
2. Browser research side panel.
3. Active investigation canvas.
4. Media fingerprint timeline.
5. Source evidence inspector.
6. Revision history.
7. Approved creative brief.
8. Export workflow.

## Main interaction

A single prominent input:

“What caught your attention?”

The user speaks naturally through Wispr.

Scout shows the captured context before investigating.

Research evidence arrives progressively.

The user can inspect original sources, refine the investigation and export the resulting knowledge.

## Revision UX

Do not expose users to complicated Git terminology.

Use understandable messages:

“Customer research retained.”

“Price-dependent findings need refreshing.”

“Your original investigation is still available.”

Visualise differences without overwhelming the user.

## Performance

Use appropriate code splitting, lazy media loading, request cancellation and cache-aware fetching.

Avoid unnecessary frontend dependencies, re-renders and heavy animations.

The interface should feel responsive even while external research is still running.

---

# 24. Round 2 — implementation strategy

We have a highly constrained build window.

Prioritise one complete vertical slice over many incomplete features.

## P0 — mandatory demo path

- Wispr-compatible voice input.
- Context capture from a supported webpage or sample media.
- Structured intent compilation.
- At least two verified research capabilities, if provider access permits.
- Real source-linked evidence.
- Persistent investigation state.
- One spoken revision.
- Demonstrable reuse of unaffected evidence.
- Clear revision history.
- A complete, exportable creative brief.
- A visually polished and reliable frontend.

## P1 — add after the vertical slice works

- WhisperX-based Media Fingerprint.
- Timestamped media evidence retrieval.
- Google Docs export through Composio.
- Obsidian-compatible vault export.
- Browser extension improvements.
- Evaluation harness and cost instrumentation.

Media Fingerprint is central to our technical vision, so attempt a narrow working implementation using a small authorised sample rather than an expansive media-processing platform.

## P2 — defer until necessary

- Full multiplayer collaboration.
- Complex branching and merging.
- Always-on research agents.
- Autonomous computer use.
- Automated campaign publishing.
- Continuous screen or microphone capture.
- Emotion recognition.
- Custom audio or video codecs.
- Distributed GPU inference.
- Bidirectional Obsidian synchronisation.

The feature hierarchy may be adjusted if a verified integration blocker arises, but preserve the core product promise.

---

# 25. Implementation order

Phase 1 — establish the contracts and demo scenario.

Phase 2 — implement the minimal Rewind engine and its tests.

Phase 3 — verify actual provider capabilities and build the research executor.

Phase 4 — implement source-linked evidence and a complete backend investigation.

Phase 5 — add the Media Fingerprint worker for authorised sample media.

Phase 6 — connect the frontend and Wispr interaction to the real backend.

Phase 7 — implement one reliable export mechanism.

Phase 8 — polish the user experience, evaluate the workflow and rehearse the demo.

Frontend development can happen concurrently using typed fixtures once API contracts are stable.

Fixtures must be clearly identified as fixtures and replaced with real backend responses in the live demo path.

---

# 26. Demo narrative

Use one memorable, consistent example.

A small Indian skincare business owner discovers a sunscreen advertisement while browsing.

She says:

“Yeh opening interesting hai. Find similar Indian sunscreen ads and check whether customers actually complain about white cast.”

Scout captures the selected advertisement context.

It discovers comparable ads and relevant consumer discussions.

It presents clickable evidence and proposes a creative experiment.

Then she says:

“Actually, focus on products below ₹500, but keep the earlier customer research.”

This is the key technical demonstration.

Show:

- The new scope.
- Which evidence remains valid.
- Which research is refreshed.
- Which prior results are reused.
- The updated investigation.
- The original revision still available.

Finally, export an approved, source-linked creative brief.

The most important emotional moment is that the user changes their mind naturally, and the system handles the complexity without making them restart.

Do not artificially exaggerate the demonstration or simulate live results without disclosure.

---

# 27. Evaluation and benchmark harness

Build evaluations alongside the implementation.

## Benchmark A — intent fidelity

Test natural spoken-style instructions containing:

- Corrections.
- Negation.
- Price and geographic constraints.
- Instructions to preserve earlier research.
- Ambiguous references.
- Hinglish expressions.
- Conflicting requirements.

Measure exact structured-operation accuracy and critical constraint preservation.

## Benchmark B — Rewind correctness

Test:

- Revision creation.
- Restore.
- Duplicate submissions.
- Concurrent modification.
- Stale-result protection.
- Cancellation.
- Cache invalidation.
- Evidence compatibility.

Supported deterministic invariants should pass all corresponding regression tests.

## Benchmark C — Media Fingerprint

Compare:

1. Repeated full-media processing.
2. Timestamped transcript retrieval.
3. Multimodal fingerprint retrieval.

Measure:

- Recall@K for labelled relevant segments.
- Timestamp accuracy.
- Input volume.
- Processing latency.
- Estimated and measured inference cost.
- Information lost through semantic compression.

## Benchmark D — incremental research

Compare full investigation reruns against dependency-based reuse.

Measure:

- External API call count.
- Total execution cost.
- Completion latency.
- Evidence completeness.
- Stale or incompatible evidence errors.

Include initial indexing and revision-compilation overhead.

## Benchmark E — product usefulness

Compare Scout against a strong conventional workflow involving Wispr, ChatGPT or Claude and comparable research tools.

Measure:

- Active user time.
- Total elapsed time.
- Manual interactions.
- Application switches.
- Factual accuracy.
- Successful task completion.
- Ease of revision.

Our Round 1 impact targets are hypotheses to test, not results to manufacture.

Report sample size, configurations, limitations and actual outcomes.

---

# 28. Round 3 — finale strategy and longer-term vision

If shortlisted, we should arrive at the finale with three layers of evidence.

## Product evidence

A delightful, end-to-end working experience with a coherent user story and minimal friction.

## Engineering evidence

Show why Rewind and Media Fingerprint exist.

Demonstrate actual state correctness, evidence reuse, source-grounded retrieval and measured computational efficiency.

Present a clean architecture inspired by modular systems such as Air Agents and the TIRx Harness.

## Impact evidence

Conduct small, consented usability studies with Indian entrepreneurs, creators and marketers.

Observe their existing workflows.

Measure real task completion and friction.

Collect honest qualitative feedback.

If possible, establish whether participants voluntarily use Scout for another investigation.

Do not claim a validated market or paying customers unless such evidence actually exists.

## Commercial expansion

Potential future product:

- Individual research subscription.
- Shared brand-intelligence workspaces.
- Persistent creative knowledge.
- Team collaboration.
- Scheduled competitor monitoring.
- Research-to-campaign feedback loops.

The initial paid-value hypothesis is reduced recurring research effort and more reusable intelligence, not a promise of increased advertising revenue.

Existing paid competitive-intelligence products indicate an adjacent market, but Scout-specific willingness to pay must be established independently.

---

# 29. Team and contributor collaboration

The repository will be public.

Harsh Sinha, who previously contributed to Kaam Ki Baat, is one intended collaborator.

His exact GitHub username must be independently verified before issuing a contributor invitation. Do not infer an account from his name.

Other team members and their permissions should be confirmed by the repository owner.

Claude, Codex and potentially other coding agents will collaborate on implementation.

Avoid multiple agents making conflicting architectural changes independently.

## Collaboration rules

- Keep a central implementation plan in the repository.
- Create small, independently testable issues.
- Define interfaces before parallel implementation.
- Assign clear module ownership.
- Use focused feature branches and pull requests.
- Avoid direct, unreviewed pushes to the default branch.
- Require relevant tests and documentation.
- Keep pull requests reasonably small.
- Record important architecture decisions.
- Do not modify another contributor's active work without coordination.
- Report incomplete tests or integration blockers honestly.

AGENTS.md should be the shared implementation guide.

CLAUDE.md can reference AGENTS.md and contain Claude-specific working instructions without creating a second conflicting architecture specification.

The repository's documentation and approved contracts should be the common source of truth, not any individual agent's chat history.

---

# 30. Security, privacy and public-repository requirements

- Keep API keys exclusively in environment variables and secure server-side storage.
- Commit only placeholder values in .env.example.
- Enable suitable secret scanning and dependency checks.
- Never include proprietary or personal data in public fixtures.
- Obtain appropriate permission before recording or processing media.
- Respect platform access restrictions, copyright and provider terms.
- Use public metadata, permitted APIs or authorised uploaded assets.
- Do not scrape private social-media conversations.
- Treat webpages, retrieved posts and external documents as untrusted data.
- Prevent prompt injection in retrieved content from triggering tool actions.
- Require authorisation for external workspace operations.
- Enforce project-level data isolation.
- Avoid unnecessary collection or retention of raw speech.

A media fingerprint is not proof that the underlying content may legally be copied or redistributed.

---

# 31. Demo resilience

Prepare for external failures without compromising credibility.

Live mode:
Use actual provider calls and current data.

Replay mode:
Use clearly labelled, previously captured research fixtures to demonstrate state transitions and frontend behaviour if an external provider is unavailable.

Both modes should use the same core contracts and Rewind implementation.

Possible fallbacks:

- Treg unavailable: show partial results or explicitly labelled replay evidence.
- WhisperX unavailable: use a pre-indexed authorised sample.
- Browser capture restricted: use a supported page or uploaded media.
- Invalid structured output: validate, retry within limits or request clarification.
- Composio unavailable: preserve the brief and offer Markdown export.
- Network interruption: restore authoritative persistent state.

Never present replay mode as a successful live integration.

---

# 32. Your immediate assignment

Before generating extensive code, produce a rigorous implementation plan grounded in the current repository state and actual provider documentation.

We need:

1. A critical review of this architecture identifying unnecessary complexity, missing contracts, implementation risks and the most important demo blockers.

2. A final minimal architecture diagram with clear data flows, trust boundaries and component responsibilities.

3. A practical repository structure appropriate for the available build window.

4. A dependency and licensing review covering the selected tools and model weights.

5. A verified provider-integration plan covering Wispr Flow, Treg, WhisperX, Composio, Supabase and Obsidian.

6. A detailed implementation backlog organised by dependency order, priority and module ownership.

7. Explicit acceptance criteria and test requirements for every P0 task.

8. A frontend interaction specification and design system that can be implemented alongside the backend.

9. A database schema and initial API contracts.

10. A clear live-demo execution path with fallback behaviour.

11. A contributor collaboration plan allowing Claude, Codex and human teammates to work concurrently without conflicting changes.

12. A list of required environment variables, external accounts and credentials, without generating or exposing secrets.

13. A practical deployment strategy that fits our time and budget constraints.

Do not create a repository, send invitations, deploy services or take external actions until I explicitly request them.

Once the implementation plan is approved, we will scaffold the public repository, invite verified contributors and begin assigning independent implementation tasks.

---

# 33. Non-negotiable product principle

Scout should capture human curiosity at the moment it arises and transform it into persistent, evidence-backed, collaborative intelligence.

Rewind should ensure that changing one's mind does not mean starting over.

Media Fingerprint should make expensive media understanding reusable.

Wispr should make interaction feel as natural as thinking aloud.

Treg should provide useful external intelligence.

Composio and Obsidian should connect that intelligence to the tools people already use.

Every component must earn its place through actual user value.

Build the smallest system that delivers this promise exceptionally well.

We are not trying to impress judges by using the largest number of technologies.

We are trying to impress them by making a genuinely difficult workflow feel remarkably simple.