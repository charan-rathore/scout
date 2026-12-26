# Services Scout calls

Every paid API stays off until its variable is set. With none of them, `docker compose up` runs on labelled replay fixtures. Names, defaults and the "leave this blank" behaviour are in [`.env.example`](../../.env.example).

| API | What Scout uses it for | How it is called | On when |
| --- | --- | --- | --- |
| **[Treg](https://treg.to)** | Maps listings, reviews, listing photos, image search, Meta ads, Reddit, Amazon.in prices, Google Trends, a page's text | `GET` or `POST https://treg.to/call/<endpoint>` with `X-Treg-Token`. Cost returns in `X-Treg-Cost-Micro`, the call id in `X-Treg-Call-Id` | `TREG_TOKEN`. Research also needs `SCOUT_MODE=live` |
| **[Sarvam](https://docs.sarvam.ai)** | Speech to text (`saaras:v4`), Scout's voice (`bulbul:v4-flash`, Kavya), reel narration (`bulbul:v3`), fallback chat (`sarvam-105b-conversations`) | `sarvamai` SDK, server-side. `/v1/ai/listen` relays mic PCM so the key never reaches the browser | `SARVAM_API_KEY`, otherwise the hosted gateway |
| **[OpenAI](https://platform.openai.com)** | Talk to Scout (`gpt-realtime-2.1`, captions via `gpt-4o-mini-transcribe`). Storyboards, shot prompts and intent (`gpt-6.2-sol`). Photo ranking and review notes (`gpt-6-luna`) | `POST https://api.openai.com/v1/responses` and `POST /v1/realtime/client_secrets` | `OPENAI_API_KEY` |
| **[OpenRouter](https://openrouter.ai)** | First stop for understanding and JSON tasks (profile, interview notes, structured writes) when a key is set. Speech does not go here | `POST https://openrouter.ai/api/v1/chat/completions` | `OPENROUTER_API_KEY` |
| **[Gemini](https://ai.google.dev)** | Storyboard stills (`gemini-nano-banana-3`). Omni clips (`GEMINI_VIDEO_MODEL`, default `gemini-omni-1.2-flash`; the beat-synced path uses `gemini-omni-1.1-flash`). Optional Lyria bed (`lyria-3-clip-preview`) | `generativelanguage.googleapis.com` | `GEMINI_API_KEY`, plus `SCOUT_STORYBOARD_IMAGES`, `SCOUT_VIDEO_CLIPS` or `SCOUT_REEL_MUSIC` |
| **[Voyager](https://voyager.so)** | Optional replacement for those stills and clips (default image `nano-banana-2.1`, video `seedance-2.0`) | `POST https://api.voyager.so/v1/jobs` | `SCOUT_MEDIA_PROVIDER=voyager` and `VOYAGER_API_KEY` |
| **[Bolna](https://www.bolna.ai)** | The setup call (phone or in the browser), "Scout, call me" on the weekly move, and B2B test calls. Real outreach dials only `OUTREACH_TEST_NUMBERS` | `https://api.bolna.ai` | `BOLNA_API_KEY` and that call's agent id |
| **[Composio](https://composio.dev)** | A Google Doc of the brief (`GOOGLEDOCS_CREATE_DOCUMENT_MARKDOWN`). Instagram connect, publish and insights, one Composio user per workspace | Session API at `https://backend.composio.dev` | `COMPOSIO_API_KEY` |
| **[Firecrawl](https://www.firecrawl.dev)** | The street report reads the shop's site, listings and Instagram | `https://api.firecrawl.dev` | `FIRECRAWL_API_KEY` |
| **[Tavily](https://tavily.com)** | More pages, products and photos of the same shop | `POST https://api.tavily.com/search` | `TAVILY_API_KEY` |
| **Supabase** | Postgres, and Google or email-password sign-in | `DATABASE_URL` (session pooler) and Supabase Auth. Google's screen can name Scout when `GOOGLE_OAUTH_CLIENT_ID` is set | Database URL, and the three auth origins together |
| **Cloudflare R2** | Private stills, clips and finished reels. The API checks the workspace, then serves the file | S3 API. The bucket has no public URL | `CLOUDFLARE_S3_ENDPOINT` and both keys |
| **OpenStreetMap** | The report map, shops near the owner, and what sits around the shop (schools, stops, markets) | Leaflet in the browser. Nominatim for a reverse geocode. Overpass for nearby places. A Google embed is the fallback when a listing has no coordinates | No key |
| **FFmpeg** | Assembles the 9:16 reel: stills, clips, captions, voice-over | On `PATH` locally, or bundled into the Vercel function with `SCOUT_BUNDLE_FFMPEG=1` | A render is requested |

Treg catalogue ids. Each one can be overridden because the catalogue moves; the defaults live next to the callers in [`packages/research/src/providers.ts`](../../packages/research/src/providers.ts) and [`packages/onboarding/src/tools.ts`](../../packages/onboarding/src/tools.ts).

| Job | Endpoint |
| --- | --- |
| Google Maps search | `treg.google.serp.maps` |
| Maps reviews | `crawl4ai.google.maps.reviews` |
| Listing photos | `litescrape.google.serp.maps` |
| Google Images | `serper.google.serp.images` |
| Meta Ad Library | `anyapi.facebook.ads_search` |
| Reddit discussions | `scrapecreators.reddit.search.posts` |
| Amazon.in prices | `crawl4ai.amazon.search.products` |
| Google Trends, country level, last 3 months | `serpapi.x.google-trends` |
| A page's text | `treg.web.extract` |

Wispr Flow is the dictation app an owner may already run. It types into Scout's fields. Its REST API is approval-gated, and Scout does not depend on it.

Agnost (`AGNOST_PROJECT_ID`) can record spoken-instruction turns for local tests. It stays off unless that id is set, and it is not for a deployed environment.

## What we build and what we rent

We rent commodity capabilities: speech models, foundation models, public data and media generation. We own how they combine, what they may do, and what their results mean.

| Layer | Rented | Built by Scout |
| --- | --- | --- |
| Voice | Sarvam Saaras and Bulbul, OpenAI Realtime, Wispr Flow, Bolna | Turn state, interruption and cancellation, spoken repairs (*wapas, phir se*), language handling, truthful listening status |
| Understanding | Sarvam and OpenAI models | Typed operations, rule validation that keeps negation, prices and constraints, a clarifying question instead of a guess |
| Local intelligence | Treg (Maps, Meta Ad Library, Reddit, Amazon.in, Google Trends), OpenStreetMap, Tavily | Shop identity, scoped rivals, review themes, the weekly move, evidence with provenance |
| Research engine | — | Rewind: immutable revisions, dependency-aware planning, priced and bounded execution, free restore |
| Creative | Gemini, Voyager, FFmpeg | Craft rules, hooks, a consistent cast, claim checks, beat-aware assembly |
| Business context | Supabase | Owner-confirmed profile, shop facts, user memory with provenance and forgetting |
| Safety and cost | — | Tenant isolation, daily spend caps that fail closed, explicit approval before anything leaves Scout |
