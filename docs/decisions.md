# Decisions

Dated, newest first. Each entry: decision · why · what would change it.

### 2026-11-29 · Rules first, model optional, guard always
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
