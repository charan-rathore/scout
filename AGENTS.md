# Scout

Read [docs/direction.md](docs/direction.md) first and update it after any discussion or research. Claim a ready item in the [backlog](plan.md#8-backlog), coordinate with other owners, and record verification in the [run log](plan.md#16-run-log). Land contract changes in their own PR.

Rewind owns durable state. The compiler proposes typed operations, and deterministic validation guards them. Keep untrusted provider content outside tool-calling contexts. Preserve tenant boundaries and label live and replay evidence accurately. Use documented provider APIs and keep credentials and private data out of Git.

Record the measured reason for new infrastructure in [Decisions](docs/decisions.md). Use the [design system](docs/design-system.md) for owner-facing changes.

External writes require explicit authorization. Use reviewed PRs for canonical `main`. Follow the [deploy runbook](docs/hosted-cloud.md#sync-the-deploy-fork) for an authorized production sync.
