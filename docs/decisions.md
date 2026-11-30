# Decisions

Dated, newest first. Each entry: decision · why · what would change it.

### 2026-11-30 · No credit system for now: our keys pay, and every cost is recorded so pricing can come later
Users spend nothing and see no credits; the provider bills (Treg, Sarvam, Gemini, Bolna) land on the owners' keys. *Why:* a credit system is product and billing work that does not help a hackathon demo, and the product is still finding what to charge for. *What this requires instead:* (1) hard **spend caps per provider per day** (the shared Postgres counter already caps Treg; the same mechanism extends to image, video and call minutes) so a public link cannot run up a bill; (2) soft **per-visitor limits** (already on research and AI calls); (3) a **usage ledger** (provider, units, micro-USD, user or project, job) written for every paid call, so the real cost per profile, storyboard and reel is known before a price is chosen; (4) a **kill switch** per provider. *What would change it:* the first real users; then add plans on top of the ledger instead of inventing a credit unit first.

### 2026-11-30 · The onboarding phone call is capped at 3 minutes
The Bolna onboarding interview ends itself at 3 minutes (`call_terminate: 180`), opens with a consent and recording line, and asks a fixed short set of questions (what they sell, who buys, price range, what competitors do, what customers complain about, languages). *Why:* it bounds cost (telephony is per minute), keeps the call to one purpose, and 3 minutes is enough to fill a profile that was already built from the website or Maps listing. The existing research-demo agent (7 minutes) is a separate agent.

### 2026-11-30 · Onboarding: a Business Profile built from a link, with every claim checked
Scout learns the business before it researches for it. The owner pastes a website or a Google Maps link; `packages/onboarding` reads the page (`treg.web.extract`), the listing (`treg.google.serp.maps`, country `in`) and its reviews (`crawl4ai.google.maps.reviews`), and a model proposes the soft fields (category, offerings, tone, competitors, customer-voice themes). **Facts come from the listing, never the model:** name, rating, review count and address are copied from the Maps row. **Quotes are verified:** a customer-voice quote is kept only if its words are in a retrieved review (`quoteIndex`), so a model cannot put words in a customer's mouth; the same check will gate storyboard claims. From a website, a Maps listing is joined only when its own site is the same registrable domain (a name match alone is not enough). Reviewer names and profiles are dropped on fetch. Links are https-only public hosts (no IPs, localhost, ports or credentials), and a Maps short link is followed by our server only between Google hosts. The model runs as a **named task** through the AI ladder (`/v1/ai/structure`, fixed server-side prompt, size limit), not as a prompt proxy. Cost per profile is about $0.0024 (page 250 µ$, listing search 2,000 µ$, 20 reviews 140 µ$ observed 2026-11-30) and shares the daily live-spend cap with research. *Why:* research is only as good as its context; a typed "sunscreen, white cast" is the wrong interface for a business owner, and the business's own reviews say what its customers care about. *What would change it:* Google Maps scraping terms (we use the free `atly.places.detail` or an official Places API if a key exists), or a need for several brands per account (marketer workspaces: profiles become per-client).

### 2026-11-30 · The subject is open-ended; an attached capture only answers "this"
Scout is not a beauty tool, so the *subject* of an investigation (`Scope.category`) is whatever the user's words name: a product, service, app, brand or topic. The nine beauty categories in the rules stay only as canonical names (so "SPF" and "sunblock" share one cache key); they are a hint, not a limit. Without a model, `subjectFrom` reads two conservative shapes ("ads for / about X", "X ad(s)") and otherwise asks "What is this about?" with no canned options; with a model, the prompt now says any subject is valid and has non-beauty examples. *Why:* a user said "I really like the Indiranagar ka gunda hai credit ad" with the demo sunscreen sample still attached, and Scout searched for sunscreen and white cast: the rules borrowed the capture's category, and the model copied it and its topic from the capture text. The attached capture's **content** (title, text) is now used, and shown to the model, only when the user points at it ("find more like this", "yeh opening ...", `refersToCapture`); its id still links to the investigation. *What would change it:* a product need for the user to confirm which capture a sentence is about (a confirm step), or a real subject taxonomy (not needed so far: queries are `subject + angle`).

### 2026-11-30 · The public site deploys from Harsh's fork
Vercel project `scout-cloud` (https://scout-cloud.vercel.app) builds production from https://github.com/harshsinha-12/scout `main`. Canonical pull requests stay on https://github.com/charan-rathore/scout. *Why:* the Vercel project is on Harsh's account, and that account's GitHub is the one connected to it. After each merge to canonical `main`, fast-forward the fork's `main` to the same commit so the live site and the canonical tree match. Do not force-push. *Revisit* if the project moves to a single repo or to Charan's Vercel team.

### 2026-11-30 · AI-native understanding: the model proposes, the rules verify
`compile()` asks the model (Sarvam-105B, `sarvam-105b-conversations`) first and holds its proposal to what the user said: explicit price, brand origin, exclusions (which only ever grow), the category and topics the rules recognise, the open revision, and `preserve` (honoured only when the user said to keep something). The rules keep authority over restore, export, conflicting constraints and create-vs-revise, and a model "clarify" is taken only when the rules also cannot proceed (its question is worded in the user's language). No model, a failure, or junk output means the rules run alone. *Why:* real utterances (Hindi, code-mixed, new phrasings) are what rules cannot enumerate; wrong prices and stale evidence are what a model must never decide. *Evidence:* real calls on five spoken requests in 200 to 440 ms; the first run over-preserved tasks and dropped an exclusion, which is why the guard now owns `preserve` and exclusions. *Revisit* with the real-utterance benchmark (VOICE-02).

### 2026-11-30 · AI ladder: own key, then Scout cloud, then offline
Each AI capability (speech to text, speech out, understanding) is served from the first tier that works: our own `SARVAM_API_KEY`, else a hosted Scout API (`SCOUT_AI_GATEWAY_URL`) that holds the keys, else off (browser speech + rules + replay). A failing tier is skipped for 30 s. *Why:* AI-native, but a judge's `docker compose up` has no keys, and the repo is public. The gateway exposes only narrow routes (transcribe, speak, understand) with size limits, per-IP and daily caps, and a speech cache, so a stranger cannot spend the credits before the demo is evaluated; audio is not stored. The UI always shows the live tier, so nothing is ambiguous. *Revisit* if the hosted gateway needs auth or per-install tokens.

### 2026-11-29 · Voice runs in the browser, behind one hook
In-app voice uses the Web Speech API (SpeechRecognition + speechSynthesis) in `apps/web/src/lib/voice.ts`. *Why:* the judges run `docker compose up` with no keys, so voice cannot depend on a paid or approval-gated service (Wispr's developer API is by approval and we don't have it). *Costs:* Chrome/Edge only; Chrome streams audio to the browser vendor's speech service; Hindi accuracy is unmeasured. *Mitigation:* typing and Wispr Flow dictation keep working; the recogniser is one hook, so a server-side STT can replace it (VOICE-04). *Revisit* when VOICE-02 measures word-error rate on real utterances.

### 2026-11-29 · Normalise speech before parsing, don't fork the grammar
Hindi speech returns Devanagari; the rules match Roman Hinglish. `normalizeSpeech` runs in front of `extract`, so one rule set defines what an instruction means, and English / Roman input is returned untouched. *Limits:* number words cover 1 to 20, common tens, 25 and 75, plus सौ / हज़ार / लाख / डेढ़ / ढाई; the verb "दो" is only a number next to a multiplier or "rupees"; Devanagari brand names are not transliterated (VOICE-03). *Revisit* when real utterances show which words matter.

### 2026-11-29 · Empty env values mean "unset"
`.env.example` ships blank placeholders and Docker Compose passes unset variables as "". `loadConfig` drops blank values so a blank `SCOUT_REPLAY_FIXTURE` is not read as a file path. *Why:* the app must start with no .env and no keys.

### 2026-11-29 · Docker: two images, nginx proxy, local database in a volume
`docker compose up` builds `api` (Fastify + PGlite on a volume, non-root) and `web` (nginx; `/v1` proxied with buffering off for server-sent events). *Why:* judges need one command; same-origin avoids CORS config. Supabase is opt-in via `DATABASE_URL` (use the Session pooler; the direct host is IPv6-only).

### 2026-11-29 · Rules first, model optional, guard always *(superseded by "AI-native understanding" above)*
Deterministic rules compile the demo grammar (EN/HI/Hinglish). A model is consulted only when rules ask for clarification, and `guardModelOp` restores any explicit price, brand-origin, exclusion or preserve constraint it drops. *Why:* demo reliability, zero cost, and a testable "constraints never disappear" invariant. *Revisit* when Benchmark A shows real user phrasings the rules miss more than ~10% of the time.

### 2026-11-29 · Applicability derived at read time
No `revision_evidence` table; views are computed from plan + append-only `task_results`. *Why:* immutability and stale-result safety without event sourcing. *Revisit* if view computation gets slow (> 50 ms) for large investigations; then materialise a cache keyed by revision.

### 2026-11-29 · Postgres everywhere, PGlite locally
Same SQL in tests, local dev and Supabase. *Why:* the CAS commit and unique constraints are the concurrency story; testing them on a fake store would prove nothing.

### 2026-11-29 · Vite + React, not Next.js
Landing and workspace are client-rendered; the API is separate. *Why:* fewer moving parts, a static deploy, and full control of the hero's animation loop. *Revisit* if SEO or server rendering becomes a requirement.

### 2026-11-29 · Hand-written motion math, no animation library
Analytic springs and arc-length Béziers in `lib/motion.ts`. *Why:* the hero must be a pure function of time (replayable, reduced-motion safe), and it's ~150 lines.

### 2026-11-29 · Treg endpoints are configuration
Defaults come from Treg's open-source catalogue; env vars override. *Why:* the catalogue changes and India coverage is unverified.

### 2026-11-29 · Brand origin by explicit table
Unknown brands are `needs_check`, never inferred by a model. *Why:* "Indian brands only" is an explicit user constraint, so a wrong guess is a fabricated fact.

### 2026-11-29 · Synthetic fixtures use invented brands and `.invalid` URLs
*Why:* replay must be obviously not real research, even out of context (a screenshot, a demo video).
