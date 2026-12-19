# Verification and release gates

The [plan](../../plan.md) tracks ownership and completed checks. It describes current coverage and proposed acceptance tests. A scenario listed here is not evidence that a test has passed.

## Reproduce the baseline

From a clean checkout at the intended PR commit:

```bash
pnpm install --frozen-lockfile
pnpm check
pnpm demo:replay
```

In a Python virtual environment, run `cd workers/media && python -m pip install -e ".[dev]" && python -m pytest` in a separate shell. For the packaged app, run `docker compose up --build` and inspect the health endpoint at http://localhost:8080/v1/health. In a second shell, install Playwright in a virtual environment (`python -m pip install playwright`, `python -m playwright install chromium`), then run `python scripts/e2e-voice.py` from the repository root. This script substitutes browser speech services; it is not a microphone or speech-quality test. Use a fresh disposable demo project/database for tests; never delete a user's volume as part of a test.

The [baseline CI run](https://github.com/charan-rathore/scout/actions/runs/46293550222) on `331e4e0` passed Node and Python jobs (90 Vitest tests). Browser and Docker verification recorded in plan.md is historical, not a CI gate on that commit.

## Voice replay

See the [browser procedure and timing samples](../reviews/2026-12-12-ashwin-voice-review.md#local-verification-13-december-vf-play--vf-trace) for the phone and desktop checks.

## Regression matrix

| User-visible risk | Existing coverage | Next evidence needed |
| --- | --- | --- |
| A price correction loses consumer research or includes unknown-price products | [Rewind tests](../../packages/rewind/test/rewind.test.ts), [research tests](../../packages/research/test/research.test.ts) | Compare incremental and fresh runs on reviewed captured inputs, including unknown price and market. |
| Double-submit, two edits, delayed result, cancellation | Rewind invariants on MemoryStore and PGlite | Real Postgres concurrent sessions and actual restart/recovery; PGlite is not proof of deployment concurrency. |
| Hindi number, negation or correction changes the user's intended scope | [compiler tests](../../packages/compiler/test/compiler.test.ts), [intent cases](../../evals/intent/cases.json) | Consented human microphone recordings with independent reference transcripts and intent labels; report WER and critical-field accuracy separately (VOICE-02). |
| Provider fails or exhausts a budget | [research tests](../../packages/research/test/research.test.ts) | Sanitised real response samples for every supported endpoint and explicitly budgeted live smoke checks. Do not require paid APIs in untrusted PR CI. |
| User cannot finish the voice journey or sees misleading replay output | [API tests](../../apps/api/test/api.test.ts), [voice tests](../../apps/web/test/voice.test.ts), [browser script](../../scripts/e2e-voice.py) | Isolated packaged-app browser job with screenshots/traces; human Chrome microphone test separately. |
| One project accesses another's evidence | Rewind store isolation and API-key tests | Actual authenticated user A/B isolation against deployed Supabase; header isolation is not authentication (SEC-01, DB-02). |
| Media points to the wrong interval | [segmentation tests](../../workers/media/tests/test_segment.py) | Authorised media with human reference intervals; report timing error and retrieval recall independently of ASR accuracy (MF-02). |

These extensions belong in the corresponding existing backlog items. For a discovered defect, capture the smallest reproducer, expected behaviour from the contract or reference, failure on the base SHA and success after the fix, plus relevant unaffected controls. Do not call a test a regression reproduction until it has actually failed on the base version.

## Engineering references

- [Google SRE — Testing for reliability](https://sre.google/sre-book/testing-reliability/): preserve reproducible failures and exercise system behaviour, not just individual functions.
- [Google SRE — Release engineering](https://sre.google/sre-book/release-engineering/): verify the packaged artifact in addition to source tests.
- [Playwright best practices](https://playwright.dev/docs/best-practices): independent browser contexts, user-visible locators and web-first assertions.
- [WhisperX, Interspeech 2023](https://doi.org/10.21437/Interspeech.2023-78): word-level alignment motivates independently labelled timing tests, not claims about Scout's measured accuracy.
- [GitHub protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches): enforce current checks and review on the merge candidate.

## Merge gate

Use a focused branch and PR; never write directly to main. Record the tested SHA, exact commands, results and unverified areas in the PR and plan.md. A documentation-only PR still needs the existing required CI and review.

At the baseline audit, main was unprotected, no rulesets were returned, and the previous PR dependency-review job failed because dependency graph support was disabled ([run](https://github.com/charan-rathore/scout/actions/runs/46293354098)). These are owner settings; do not bypass the checks or treat a skipped automated review as human approval. See plan.md §15. Require one independent code-owner approval, stale review dismissal, up-to-date checks (node, python, rules, dependencies), no force pushes/deletion, and no bypass for routine contributions. Verify the exact check names from a successful PR run before configuring them. Add packaged browser checks once implemented and stable.

A green suite does not establish live-provider correctness, real-microphone performance, customer impact or production security. Explicitly distinguish each in public material.
