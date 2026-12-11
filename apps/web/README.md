# @scout/web

Scout's web app (React + Vite): the landing page at `/`, the workspace under `/app`, and the public feed at `/feed` and `/b/:handle`.

- `src/main.tsx` picks the page from the path; the workspace pages load as their own chunks.
- `src/landing/` landing sections · `src/app/` workspace screens (research, profile, storyboard, calls) · `src/feed/` public pages · `src/lib/` API client, voice, motion and shortcuts · `src/styles/` tokens and page styles.
- Before changing UI read [DESIGN.md](../../docs/design/DESIGN.md); `node scripts/taste-lint.mjs` checks it.

```sh
pnpm dev:web          # http://localhost:5173, proxies /v1 to the API
pnpm --filter @scout/web typecheck
```
