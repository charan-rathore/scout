# config

Shared settings that no tool looks for at the repo root, so they live here instead of cluttering it.

| File | Read by | What it sets |
| --- | --- | --- |
| [tsconfig.base.json](tsconfig.base.json) | `tsconfig.json` (root) and `apps/web/tsconfig.json` through `extends` | Strict TypeScript options every package compiles with |
| [vitest.config.ts](vitest.config.ts) | `pnpm test` (pass a file to run one: `pnpm test apps/api/test/feed.test.ts`) | Workspace aliases and which tests run |
| [taste.json](taste.json) | `scripts/taste-lint.mjs` and the Claude Code taste hook | Project rules for the design linter (banned patterns, motion limit) |

## Elsewhere, on purpose

These have to stay where their tools look for them. Moving them would break a tool or a habit.

| Kept at | File | Why |
| --- | --- | --- |
| root | `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml` | pnpm finds the workspace from the root. Prettier settings live in `package.json` under `"prettier"` |
| root | `tsconfig.json` | Editors and `pnpm typecheck` find it at the root |
| root | `vercel.json` | Vercel reads it from the project root |
| root | `docker-compose.yml`, `.env.example` | `docker compose up` works from a fresh clone; `.env` sits next to the compose file |
| root | `.editorconfig`, `.gitattributes`, `.gitignore`, `.prettierignore` | Each tool only looks at the root |
| `deploy/` | `Dockerfile`, `Dockerfile.dockerignore`, `nginx.conf` | Docker reads `Dockerfile.dockerignore` next to the Dockerfile |
| `.github/`, `.claude/`, `.agents/` | community files, CI, agent notes, skills and hooks | Where GitHub and agents look |
