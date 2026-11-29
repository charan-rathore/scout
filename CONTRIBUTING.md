# Contributing

Scout has **one living document: [plan.md](plan.md)**. Every pull request updates it: the backlog item's status and a run-log entry saying what changed, how it was verified, and what was *not* verified. CI fails a PR that doesn't touch `plan.md` (label `no-plan-update` only for typo-level changes). Architecture and design details live in `docs/`, linked from the plan, and are updated in the same PR when they change.

## Workflow
1. Read [plan.md](plan.md) (§1 status, §8 backlog, latest run log) and [AGENTS.md](AGENTS.md).
2. Claim one backlog item: set Owner + `doing` in `plan.md` in your first commit.
3. Branch `<you>/<ID>-slug`. Never push to `main`.
4. Keep it lean: no new dependency without a reason in the PR; delete dead code; prefer small PRs (CI warns above 600 changed lines, fails above 1500 without the `large-pr` label).
5. Contract changes go in their own PR and bump `CONTRACTS_VERSION` (CI checks this).
6. Run `pnpm check` (typecheck, tests, build) and `cd workers/media && python -m pytest` if you touched Python. UI changes: attach screenshots at 1440 and 390 px.
7. Open a PR using the template. It merges only when every check is green and a code owner approves.

## Checks on every PR
| Check | What it enforces |
|---|---|
| `ci / node` | typecheck, unit + integration tests (Rewind invariants on Postgres), web build, demo benchmark |
| `ci / python` | media worker tests |
| `pr-hygiene / rules` | plan.md updated, PR size, contract version bump |
| `pr-hygiene / dependencies` | no high-severity vulnerabilities or GPL/AGPL licences added |
| `claude-review` | automated review against [.github/REVIEW.md](.github/REVIEW.md) (active once `ANTHROPIC_API_KEY` is set) |
| Code owner review | a human approves |

Use public or synthetic data only. Never commit credentials, user audio or video, or private conversations.
