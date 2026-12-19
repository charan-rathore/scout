# Scout

**Bolo. Scout banayega.**

A voice-first business and marketing companion for India's small shops. Tell Scout about your shop in Hindi, Hinglish or English. It investigates the local market, explains what it found, and helps turn a business opportunity into a reel.

[Live site](https://scout-cloud.vercel.app) · [Pitch deck](Scout-Pitch-Deck.pdf) · [Architecture](docs/architecture/architecture.md) · [Run locally](docs/operations/run-locally.md)

![Scout's voice-to-reel journey](docs/assets/diagram/scout.png)

## Try it

1. Search for a shop by name and area or a Maps link.
2. Talk to Scout about your business and inspect the sources behind its findings.
3. Try a correction: *“Actually, only under ₹500; keep the customer research.”*
4. Open the storyboard and review the creative. Hosted rendering and live integrations depend on availability and configuration.

For a local, labelled replay demo:

```bash
git clone https://github.com/charan-rathore/scout.git
cd scout
docker compose up --build
```

Open [localhost:8080](http://localhost:8080) when healthy. No keys are required; the hosted AI gateway may still be used. Disable it with `SCOUT_AI_GATEWAY_URL= docker compose up --build`; browser speech may still need connectivity. Video rendering and real calls are not included in the default Compose setup. Bind to a trusted network only. See [setup and feature compatibility](docs/operations/run-locally.md).

## Why it is more than a voice wrapper

| System | What Scout builds beyond the providers |
| --- | --- |
| Voice | Conversation state, multilingual intent, cancellation and fallback paths |
| Market intelligence | Local shop identity, targeted research, evidence receipts, bounded provider calls |
| Rewind | Versioned decisions and dependency-aware recomputation; reuse unaffected evidence |
| Creative | Evidence-grounded storyboard, approval, media generation and rendering |
| Business context | Owner-confirmed profile, shop memory and outcome feedback |

Live, replay and planned capabilities are distinct. See the [feature map](docs/product/feature-map.md) and [current plan](plan.md) for status and the verification log.

## Architecture

![Scout system architecture](docs/assets/diagram/architecture.png)

React/Vite → Fastify → typed contracts, compiler, research and Rewind → creative pipeline. Sarvam and browser voice, Treg, Bolna and Gemini are provider integrations; Postgres/Supabase persists state and R2 stores rendered media when configured.

## Repository

| Path | Responsibility |
| --- | --- |
| [apps/web](apps/web) | UI, voice capture, playback and interaction |
| [apps/api](apps/api) | Auth, API, provider orchestration and render endpoints |
| [packages](packages) | Contracts, compiler, research, Rewind, onboarding and creative logic |
| [workers/media](workers/media) | Media processing |
| [supabase](supabase) | Database migrations |
| [evals](evals) · [scripts](scripts) | Evaluations, build and verification |
| [docs](docs/README.md) | Design, product, architecture and operations |

Root build, agent, deployment and submission files intentionally stay where their tools and existing links expect them.

## Review and contribute

[Voice timing and replay checks](docs/reviews/2026-12-12-ashwin-voice-review.md) · [Voice architecture](docs/architecture/voice-memory-and-agency.md) · [Design system](docs/design/design-system.md) · [Verification](docs/operations/verification.md) · [Direction](docs/direction.md) · [Contributing](.github/CONTRIBUTING.md)

Team: Charan Rathore, Harsh Sinha and Dhruv — Scaler × Wispr Flow, Livelihoods and Small Business. [MIT licence](LICENSE).
