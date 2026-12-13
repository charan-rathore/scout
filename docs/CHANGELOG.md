# Changelog

Notable changes, newest first. Day-to-day detail, and how each change was verified, is in the [plan.md run log](../plan.md#16-run-log).

## Unreleased

- Root tidy: `tsconfig.base.json` and `.taste.json` moved to [`config/`](../config/README.md) (as `taste.json`), Prettier settings moved into `package.json`, and `.dockerignore` became `deploy/Dockerfile.dockerignore`. Fixed doc links to `plan.md` and `DESIGN.md` that broke when those moved to the root. README rewritten for the current product.
- Repository layout: docs grouped by purpose (`docs/product`, `architecture`, `voice`, `operations`, `design`, `research`, `archive`, `assets`); `agnost-evals/` moved to `evals/agnost/`; `film/` moved to `scripts/film/`.
- Shared editor and formatting settings (`.editorconfig`, Prettier settings, `.nvmrc`), `.gitattributes`, issue forms, a code of conduct, and a README for each app and package.

## Round 2 (30 Nov 2026)

- Voice-first research in English, Hindi and Hinglish with sourced findings and free "change your mind" revisions (Rewind).
- Business profile from a website or Google Maps link; Bolna onboarding interview; storyboards and reels.
- One-command keyless start with `docker compose up` in replay mode.
