# Shared deployment migration (proposal; not active)

Canonical source: charan-rathore/scout. Current public production remains https://scout-cloud.vercel.app, built from harshsinha-12/scout. Do not stop the existing fork-sync procedure until the owner verifies and approves cutover.

## Blocker

On 2026-11-30 the Vercel project creation request targeting the owner's own-track Hobby workspace and canonical repository returned HTTP 400: install/authorize the GitHub integration first. No new project or deployment was confirmed. The owner must authorize the repository at https://vercel.com/new (select own-track). Do not retry unchanged. Vercel's public repository collaboration and dashboard team membership differ: shared dashboard administration requires an eligible plan. No plan upgrade was authorized.

## Import and verify

1. Import the canonical repository at its root. Preserve vercel.json and scripts/vercel-build.mjs; this is Build Output API v3 with static frontend and Fastify function, not a Vite-only site. Production branch main; feature branches are previews.
2. Provision an isolated migrated test database; use the transaction pooler for runtime, session connection for migrations. Start in replay mode without paid credentials. Serverless memory fallback is ephemeral and not a reliable shared demo store.
3. Configure server-side values in the dashboard, never git or chat. Use docs/operations/hosted-cloud.md for variables and caps. Keep public Composio and phone actions disabled until permissions and explicit owner approval. Preview uses separate data and no production secrets. Do not expose private business data while AUTH-01 remains incomplete.
4. Verify landing, /app, /app/profile, /v1/health, /v1/ai/capabilities, /v1/stats; run create, revise, restore, reload and source inspection against isolated replay. Check desktop and mobile, browser errors and deployed SHA. Compare the packaged browser CI tests; do not mistake them for live production checks.
5. Enable live services only with owner-approved caps and credentials; independently verify actual provider behavior. Review the existing public URL and decide whether to transfer it or publish a new stable link. Keep old production until the replacement is verified. Update AGENTS.md, hosted-cloud.md, demo.md and links together after cutover. Do not change the existing fork or its settings during preparation.

## Release policy

Protect canonical main; require the existing node, python, rules, dependencies, review and vercel-smoke checks as applicable and independent approval. Git integration creates previews and builds main; configure deployment checks where supported. Do not substitute a paid plan or secret-bearing CI workflow without approval.

References: https://vercel.com/docs/git, https://vercel.com/docs/deployments/troubleshoot-project-collaboration, https://vercel.com/docs/projects/transferring-projects, https://vercel.com/docs/accounts, https://vercel.com/docs/build-output-api/v3.
