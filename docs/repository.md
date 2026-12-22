# Repository layout

A pnpm monorepo: two apps, seven domain packages, one Python media worker.

```text
scout/
├── apps/
│   ├── web/            React 19 + Vite: landing, workspace, public feed, voice capture and playback
│   └── api/            Fastify 5: routes, auth, provider adapters, memory, render jobs
├── packages/
│   ├── contracts/      Zod schemas: the typed boundary every package and app shares
│   ├── compiler/       Spoken or typed words → validated research operations
│   ├── research/       Providers, executor (budget, cache, retries), normalisation, synthesis
│   ├── rewind/         Revisions, task planning, applicability, SQL and PGlite stores
│   ├── onboarding/     Shop lookup, Gali Report, weekly move, profile, outreach
│   ├── creative/       Storyboards, craft rules, claim checks, reel planning
│   └── exports/        Briefs, spoken summaries, memory pages
├── workers/media/      Python: FFmpeg, transcription, segment fingerprints
├── supabase/           SQL migrations, with row-level security
├── evals/              Intent, voice and agent-context benchmarks, replay fixtures
├── scripts/            Build, replay, browser checks, design lint, film tools, PIN-code index
├── config/             Shared TypeScript base, test config and design-lint rules
├── deploy/             Dockerfile, its ignore file, nginx
└── docs/               Product, architecture, voice, operations, design, research
```

Each app and package has its own README. Files that stay at the root (`package.json`, `tsconfig.json`, `vercel.json`, `docker-compose.yml`, dotfiles) are there because their tools only look there. [`config/README.md`](../config/README.md) explains each one.

Apps depend on packages, and packages share types through `contracts`. `pnpm lint` ([`check-workspace-imports.mjs`](../scripts/check-workspace-imports.mjs)) rejects reaching into another workspace's files, importing paths a package doesn't export, and using a workspace package without declaring it.
