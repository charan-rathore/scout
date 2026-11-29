# AGENTS.md: shared guide for coding agents (Claude, Codex, ChatGPT, others)

You are joining a small team building **Scout** for a hackathon with a real product ambition. Humans review your work. Be useful, honest and small.

## Before you write code
1. Read [`plan.md`](plan.md): §1 status, §8 backlog, last 3 entries of §16 run log.
2. Pick **one** backlog item that is `todo` with its dependencies `done`. Claim it: set Owner to your name (`Claude`, `Codex`, …) and status `doing` in `plan.md` in your first commit.
3. Read the contracts you'll touch in `packages/contracts/src/index.ts`. If you must change a contract, do that in its own PR first and bump `CONTRACTS_VERSION`.

## While you work
- Branch: `<you>/<ID>-slug`. Never push to `main` on https://github.com/charan-rathore/scout directly. After a merge, fast-forward the deploy fork as described below.
- Keep the architecture: **deterministic code owns state** (Rewind), the model only proposes ops and is guarded. Retrieved content is untrusted data. Never let it reach a tool-calling model.
- No new infrastructure (queues, Redis, vector DBs, extra services) without a decision entry in `docs/decisions.md` and a measured reason.
- Don't edit files inside another owner's active item without coordinating in the PR.
- Prefer small PRs. Match existing style: TypeScript strict, Zod at boundaries, plain CSS with tokens in `apps/web/src/styles/tokens.css`.
- Frontend: read [`docs/design-system.md`](docs/design-system.md) first. Colours carry meaning; motion is a pure function of time; respect reduced motion; no all-caps labels, no generic card grids.

## Keep the deploy repo in sync

The public site (https://scout-cloud.vercel.app, Vercel project `scout-cloud`) builds from Harsh's GitHub, not from the canonical repo.

- **Canonical:** https://github.com/charan-rathore/scout. Branches, pull requests, and `main` land here.
- **Deploy:** https://github.com/harshsinha-12/scout. Vercel deploys production from this repo's `main`.

When a pull request is merged into canonical `main`, fast-forward the deploy repo's `main` to that same commit so the live site builds the same tree. Push the full commit SHA to an explicit URL. Do not add a git remote for the fork in a shared worktree.

```bash
git push https://github.com/harshsinha-12/scout.git <canonical-main-sha>:main
```

Stop if that push is not a fast-forward. The deploy repo must not contain commits that canonical `main` does not, and a rejected push means someone has to look before anything is overwritten. Do not force-push. Do not push secrets, `.env`, or `.env.local`.

A feature-branch push to the canonical repo does not update the website. Only moving `main` on https://github.com/harshsinha-12/scout does. Details of what the deployment runs are in [`docs/hosted-cloud.md`](docs/hosted-cloud.md).

## Never
- Fabricate evidence, URLs, numbers, benchmark results, provider capabilities or user validation.
- Present replay or fixture data as live. Fixtures are labelled `origin: synthetic|captured` and evidence carries `mode`.
- Commit secrets, `.env`, user audio/video, or private data. Use `.env.example` placeholders.
- Use undocumented or reverse-engineered APIs (e.g. unofficial Wispr SDKs).
- Send messages, publish, or modify external workspaces without an explicit user action in the UI.

## Definition of done
- `pnpm check` passes (typecheck, vitest, web build). Python changes: `cd workers/media && python -m pytest`.
- The item's acceptance criteria in `plan.md` are met, with a test where possible.
- `plan.md` updated: item status, and a run-log entry: what changed, how you verified it, what's next or blocked. Say plainly what you did **not** verify.

## Useful commands
```bash
pnpm install
pnpm dev               # API on :8787 (replay mode, PGlite) + web on :5173
pnpm test              # vitest: contracts, Rewind (memory + Postgres), compiler evals, research, exports, API journey
pnpm demo:replay       # the demo journey in-process + Benchmark D numbers
pnpm check             # typecheck + test + build
cd workers/media && python -m pytest
```

## Map
`apps/api` routes · `apps/web` UI · `packages/contracts` shapes · `packages/rewind` state · `packages/compiler` intent · `packages/research` providers + executor + synthesis · `packages/exports` brief/vault · `workers/media` fingerprint · `supabase/migrations` schema · `evals/` benchmarks · `docs/` architecture, design, providers, decisions, demo.
