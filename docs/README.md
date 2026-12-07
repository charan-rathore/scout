# Scout documentation

**Start with [direction.md](direction.md)**: the single entry point, with a doc map of everything below. Then the [product README](../README.md), [agent instructions](../AGENTS.md) and [living plan](../plan.md). The plan is the source of truth for task ownership and verification; the original brief is retained for context, not current implementation authority.

| Area | Read |
| --- | --- |
| Product context | [Original brief](brief.md), [demo script](demo.md), [handoff](handoff.md) |
| Architecture | [Architecture](architecture.md), [backend plan](backend-plan.md), [decisions](decisions.md), [future tracks](next-tracks.md), [Scout 2.0 proposed roadmap](scout-v2-plan.md), [finale plan](finale-plan.md) |
| Experience | [Design system](design-system.md), [voice and integrations](voice-and-integrations.md), [voice research](voice-research.md), [voice memory and Scout acting on its own app](voice-memory-and-agency.md), [GitHub for what you said](voice-git.md) |
| Research and correctness | [Research foundations](research.md), [verification](verification.md), [intent cases](../evals/intent/cases.json) |
| Deployment and accounts | [Run locally](run-locally.md), [Hosted cloud](hosted-cloud.md), [shared deployment](shared-deployment.md), [accounts](accounts.md), [environment settings](../.env.example) |
| Optional integrations | [Providers and licensing](providers-and-licensing.md), [phone](phone.md), [voice calls v2](voice-calls-v2.md), [storyboard media](storyboard-media.md), [render](render.md), [reel playbook](reel-playbook.md) |
| Presentation | [Round 2 deck](deck/Scout-Round2-Deck.pdf) · [Submission compatibility link](../Scout-Pitch-Deck.pdf) |
| Deployment files | [Container recipe](../deploy/Dockerfile) · [Compose entry point](../docker-compose.yml) · [Vercel config](../vercel.json) |
| Design assets | [Skater art](art/skater/README.md) |

Do not move existing runbooks or the root plan while contributors rely on their paths. New subsystem documentation belongs in docs; update this index and the living plan rather than creating a competing status ledger.
