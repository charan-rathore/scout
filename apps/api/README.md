# @scout/api

Scout's HTTP API: one Fastify app that runs as a local server, in Docker and as a single Vercel function at `/v1/*`.

- `src/app.ts` builds the routes; `src/bootstrap.ts` wires stores and providers from `src/config.ts` (environment, validated with Zod).
- Accounts and sign-in: `account-routes.ts`, `accounts.ts`. Calls: `bolna.ts`, `interview*.ts`, `outreach.ts`, `phone.ts`. Reels: `render*.ts`, `storyboard-images.ts`, `voyager.ts`. AI gateway (Sarvam): `ai/`.
- Tests in `test/` run against PGlite (real Postgres in-process), with providers faked.

```sh
pnpm dev:api          # http://localhost:8787, replay mode without keys
pnpm db:migrate       # apply supabase/migrations to DATABASE_URL
```

Settings: [`.env.example`](../../.env.example). Running and deploying: [docs/operations](../../docs/operations/).
