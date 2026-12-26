# What an owner can do, and where it lives

| Surface | What the owner gets | Where |
| --- | --- | --- |
| **Free shop lookup** (no sign-in) | Name and area, an address or a Maps link → the shop on a live map, its street, review themes and this week's move | `/` · [`street.ts`](../../packages/onboarding/src/street.ts), [`move.ts`](../../packages/onboarding/src/move.ts) |
| **Talk to Scout** | A spoken request becomes sourced research: comparable ads, customer discussions, prices and search trends | `/app` · [`compiler`](../../packages/compiler), [`research`](../../packages/research) |
| **Change your mind** | Every correction is a new revision. Unaffected evidence is reused. Any revision can be restored | `/app` · [`rewind`](../../packages/rewind) |
| **Guided setup** | Three steps (photos, a short call, details), with Scout's voice working the screen | `/app/onboarding` · [`useGuide.ts`](../../apps/web/src/app/useGuide.ts), [`onboarding`](../../packages/onboarding) |
| **Storyboard → reel** | Hook choices, one consistent presenter, shots built on the owner's photos, claim checks, then a rendered reel | `/app/storyboard` · [`creative`](../../packages/creative), [`render.ts`](../../apps/api/src/render.ts) |
| **Share and measure** | Download, share, post to Instagram (via Composio), a public business page, and owner-recorded outcomes | `/feed`, `/b/:handle` · [`instagram.ts`](../../apps/api/src/instagram.ts), [`feed.ts`](../../apps/api/src/feed.ts) |
| **Scout's memory** | What the owner said, asked and got made, as linked pages they can read, download or make Scout forget | `/app#memory` · [`user-memory.ts`](../../apps/api/src/user-memory.ts) |
| **Calls** | A three-minute onboarding call, "Scout, call me" about the weekly move, and B2B outreach calls (test phones only) | [`bolna.ts`](../../apps/api/src/bolna.ts), [`outreach.ts`](../../packages/onboarding/src/outreach.ts) |

> **Live, replay and planned are different things.** Provider support in code, configuration on the hosted site and verified runtime behaviour are checked separately. Every result says whether it came from live providers or labelled replay data. See the [feature map](feature-map.md) and the [run log](../plan.md#16-run-log) for what has been verified. Promotional messaging to customers and inbound WhatsApp voice notes are **not shipped**.
