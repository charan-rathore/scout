# Contributing

Claim work in the [living plan](plan.md#8-backlog) and follow the [collaboration protocol](plan.md#12-collaboration-protocol). Use the [verification guide](docs/operations/verification.md) and the [PR template](.github/pull_request_template.md). Record what the checks verified and where evidence is still missing. Attach screenshots at 1440 px and 390 px for visual changes. Reserve the `no-plan-update` label for typo-level PRs.

## Checks on every PR
| Check | What it enforces |
|---|---|
| `ci / node` | typecheck, unit + integration tests (Rewind invariants on Postgres), web build, demo benchmark |
| `ci / python` | media worker tests |
| `pr-hygiene / rules` | run-log update, PR size, contract version increase, local configuration and sample file checks |
| `pr-hygiene / dependencies` | no high-severity vulnerabilities or GPL/AGPL licences added |
| `claude-review` | automated review against [.github/REVIEW.md](.github/REVIEW.md) (active once `ANTHROPIC_API_KEY` is set) |
| Code owner review | a human approves |

Use public or synthetic data only. Never commit credentials, user audio or video, or private conversations.
