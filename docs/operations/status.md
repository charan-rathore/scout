# Where Scout stands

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
- **One known break in the signed-in path.** A shop whose saved Maps link is the `google.com/maps/place/?q=place_id:...` form is read as a shop named `place_id:...` when the weekly move looks it up ([`apps/api/src/app.ts`](../../apps/api/src/app.ts), [`links.ts`](../../packages/onboarding/src/links.ts)).
- **Not shipped:** promotional messages to customers, inbound WhatsApp voice notes, and video rendering or real phone calls in the default Docker run.

The hosted check is [`scripts/live-check.mjs`](../../scripts/live-check.mjs), run every three hours by the [`live-check`](../../.github/workflows/live-check.yml) workflow. Each run's result goes in the [run log](../plan.md#16-run-log).

## Quality bar

- **Contracts first.** Every boundary is a Zod schema in `packages/contracts`. Contract changes land in their own PR and bump `CONTRACTS_VERSION`.
- **Deterministic where it matters.** Numbers, sentences in the Gali Report, task plans and exports come from fixed rules. Models propose; rules decide.
- **Tests and checks.** Vitest across packages and apps, Python tests for the media worker, replay end-to-end checks, browser checks at 1440 and 390 px, and a design linter ([`taste-lint.mjs`](../../scripts/taste-lint.mjs)) that ratchets against `HEAD`. See [verification](verification.md).
- **Honest limits.** A green suite doesn't prove real-microphone performance, live-provider correctness or creative quality. The run log records what was actually verified, on which commit.
