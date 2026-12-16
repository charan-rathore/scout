# Scout documentation

**Start with [direction.md](direction.md)**: decisions, the problem as we understand it, and what to pick up next. Then [plan.md](../plan.md) §1, §8 and the latest run-log entries for status and verification. If two docs disagree, those two win.

## Layout

| Folder | What's in it | Start with |
| --- | --- | --- |
| [product/](product) | What we're building for the finale and how the features map together | [finale-plan.md](product/finale-plan.md), [feature-map.md](product/feature-map.md) |
| [architecture/](architecture) | How Scout works inside, and why: decisions, backend, rendering, reels, Rewind and voice memory | [architecture.md](architecture/architecture.md), [decisions.md](architecture/decisions.md) |
| [voice/](voice) | Voice in the browser, phone calls through Bolna, call turn-taking | [voice-and-integrations.md](voice/voice-and-integrations.md), [phone.md](voice/phone.md) |
| [operations/](operations) | Running, deploying and verifying Scout; accounts and sign-in; providers and licences | [run-locally.md](operations/run-locally.md), [hosted-cloud.md](operations/hosted-cloud.md) |
| [design/](design) | The design system and the running design-taste log. The rules themselves are in [DESIGN.md](../DESIGN.md) | [design-system.md](design/design-system.md) |
| [research/](research) | Dated evidence: shop owners, WhatsApp, competition, deep research | [2026-12-07-deep-research.md](research/2026-12-07-deep-research.md) |
| [deck/](deck) | Pitch decks (PDF, PPTX) and their HTML sources | [Scout-Round2-Deck.pdf](deck/Scout-Round2-Deck.pdf) |
| [assets/](assets) | Diagrams, screenshots, art and media used by the README and docs | — |
| [archive/](archive) | Superseded plans and the original brief, kept for history | [brief.md](archive/brief.md) |

Dated owner briefs go in `roadmap/` and reviews in `reviews/` (`YYYY-MM-DD-topic.md`).

## Elsewhere in the repo

- [README](../README.md): the product story, the provider APIs and the `/v1` surface · [AGENTS.md](../AGENTS.md): rules for every agent · [CHANGELOG.md](CHANGELOG.md): what changed, by release
- Community files, where GitHub looks for them: [CONTRIBUTING.md](../.github/CONTRIBUTING.md): PR checks · [SECURITY.md](../.github/SECURITY.md): how to report a vulnerability · [CODE_OF_CONDUCT.md](../.github/CODE_OF_CONDUCT.md)
- Settings: [.env.example](../.env.example) · Shared config: [config/](../config/README.md) (TypeScript base, design-lint rules; what stays at the root and why) · Containers: [deploy/Dockerfile](../deploy/Dockerfile), [docker-compose.yml](../docker-compose.yml) · Vercel: [vercel.json](../vercel.json)
- Evaluations: [evals/](../evals) (intent benchmark, voice, agent context, [agnost](../evals/agnost)) · Film tools: [scripts/film](../scripts/film)
- The [Round 2 submission](../Scout-Pitch-Deck.pdf) stays at the repo root until judging ends, because the submission links to it.

## Adding a doc

Put it in the folder for its purpose, add a line to this index if it's a starting point, and link it from [direction.md](direction.md) if agents should read it. Don't start a new status ledger: status lives in [plan.md](../plan.md).
