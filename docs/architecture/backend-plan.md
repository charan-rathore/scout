# Backend plan (v2): from a research API to a business-onboarding and reel pipeline

> Status: **proposal with one measured result**, written 2026-11-30. `plan.md` stays the working backlog; this document is the architecture and
> sequencing behind the items tagged `JOBS`, `COST`, `STORE`, `REEL`, `RENDER`, `PHONE`, `AUTH`, `OBS`, `MCP`. Where a number appears it says
> whether it was measured, quoted from a provider, or assumed.

## 0. Decisions already made (by the owner)

| Decision | Consequence |
|---|---|
| **No credit system for now.** Our provider keys pay; pricing comes later. | We still need hard spend caps, per-visitor limits and a usage ledger (section 5), or a public link is an open bill. |
| **The onboarding phone call is capped at 3 minutes.** | `call_terminate: 180`, a fixed short question set, a consent line first (section 8). |
| **A Redis instance can be provided.** | Allowed under `AGENTS.md` with a decision entry; used for the job queue and progress fan-out (section 3). |
| **Gemini key will be added later.** | Images and optional video clips wait for it; everything else does not. |

## 1. What the backend must do now

Scout used to be one request type: *take a spoken instruction, research it, keep revisions.* It now also has to:

1. **Onboard a business** from a website or Google Maps link, plus a short voice interview (built: profile builder, routes; interview and call: todo).
2. **Write a grounded storyboard** from the profile and the research (built: backend; screens todo).
3. **Make media** from it: images, a voice-over, and a 30 to 44 second vertical reel (todo).
4. **Run for people who are not us**: sign-in, separation between users, spend limits, and visibility into what each user costs (todo).

Items 3 and 4 are what change the backend. The first two fit the existing request-response shape.

## 2. Where each piece runs

```
 browser / MCP client / Bolna agent
          |
          v
 Vercel (API: Fastify, one function for /v1/*)  <---- short work: onboarding (~15 s), storyboard (~10 to 20 s), research, webhooks
          |                    |
          |                    +--> render route (own function, maxDuration raised)   <---- long work, phase A (measured, section 4)
          v
 Supabase Postgres (source of truth)   Cloudflare R2 (media)   Redis (queue + pub/sub, phase B)
          ^
          |
 Worker (a container with ffmpeg; phase B only)  <---- video clips, long reels, many at once
```

| Piece | Runs on | Needs its own VM? |
|---|---|---|
| API, onboarding, storyboard, research, MCP server, phone/Bolna webhooks | Vercel | No |
| Database, sign-in | Supabase | No |
| Media storage | Cloudflare R2 (private bucket `scout-media`) | No |
| Short reel render (still images + voice-over, up to about 2 minutes) | A Vercel function with a raised limit (measured, section 4) | **No** |
| Video-model clips, long or many concurrent renders | A worker container fed by a Redis queue | **Yes, a small one (phase B)** |

## 3. Long jobs: what runs them, and the Redis and Inngest question

A "job" is anything that can outlive one request: an image batch, voice-over, a reel render, a call's transcript processing.

**Every job gets a row in Postgres first** (`jobs`: id, kind, owner, idempotency key, status, attempts, heartbeat, progress, result, error). Postgres is the
source of truth; whatever executes the job only reports into it. That makes a restart harmless: a reaper marks jobs whose heartbeat stopped and retries or fails them,
exactly as stale research runs are already closed.

**Phase A (tonight, no new infrastructure): run the job inside a dedicated Vercel function** with its own `maxDuration`. Section 4 shows this works for reels.
The function records progress in the `jobs` row and finishes with `waitUntil` so the request can return at once. **Built (RENDER-01, 2026-11-30):** see `docs/architecture/render.md`; the job table is `render_jobs`.

**Phase B (before the finale, when video clips or concurrency arrive): one worker container plus Redis.**
- *Why Redis now:* the owner can provide one, and it fixes two real weaknesses at once: a **queue** (BullMQ) for the worker, and **pub/sub for progress events**, because Server-Sent Events do not fan out across serverless instances today (a known limit; the web app polls as a fallback).
- *Why not Redis for state:* Redis can lose data on a restart; job state stays in Postgres.
- *Worker host:* a Fly machine, a Render or Railway worker, or a cheap VPS. One 2 vCPU machine is plenty for demo traffic. It is the same Docker image used locally, with ffmpeg.

### 3.1 Redis: measured on the owner's Upstash instance (2026-11-30)

Tested with a throwaway client in a temp directory (unique key prefix, cleaned up; the credentials were held in a mode-600 temp file that was deleted).

| Check | Result |
|---|---|
| Connection | TCP (`rediss://`) and REST both work; Redis 8.4.0 |
| Latency | about 22 ms round trip from an Indian connection (so probably an Indian region); the Vercel function that serves the API runs in `iad1` and the database is in `ap-northeast-1` (Tokyo), so **three regions are involved: keep Redis calls off the hot path** (one enqueue per request is fine) and consider setting the function region |
| Lua scripts, `BLPOP`, `BZPOPMIN`, streams, pub/sub | all supported; pub/sub delivered in about 24 ms |
| BullMQ (real queue and worker) | works: 4 jobs queued and processed in 1.7 s, about 3 client commands per job |
| **Idle cost** | an idle BullMQ worker sends about 22 commands/minute (about 950,000 a month); with `drainDelay: 30` and `stalledInterval: 120000` it drops to about 4 per minute (about 173,000 a month) and jobs still finish in 1.7 s. Upstash bills per command, so use the tuned settings (check the plan's free allowance in the Upstash console) |
| Not checked | `maxmemory-policy` (the instance does not expose it; BullMQ wants `noeviction`: confirm in the console), behaviour under load, the plan's command allowance |

**Security:** the Redis URL and tokens were pasted into a chat. Treat them as exposed: **rotate them in the Upstash console**, then put the new `REDIS_URL` in the worker's and Vercel's environment only.

**Where Redis is and is not used:** pub/sub for progress events, the BullMQ queue, and (optionally) fast rate-limit counters. Job state, spend counters and the usage ledger stay in Postgres.

### 3.2 The worker: one small container, not five lanes

Scalio's five lanes on 8 vCPU / 32 GB machines are sized for a product with paying users. Ours is sized from measurements: a render peaks at 134 to 221 MB of memory and needs about one vCPU for 21 to 58 s; image and voice-over calls are network-bound (the process mostly waits), and call post-processing is a short model call. So:

- **One process, one container, three BullMQ queues:** `render` (concurrency 1 to 2, the only CPU-heavy one), `media` (images and voice, concurrency 4 to 6), `call` (concurrency 2). Queues are cheap and give priority and isolation without separate machines or services.
- **Size:** 1 vCPU / 2 GB is the floor; **2 vCPU / 4 GB** is comfortable for demo traffic (two renders at once). Scale by running a second identical container later, not by growing the machine.
- **Where:** a VM you provide, with Docker, `restart: unless-stopped`, a health endpoint and graceful shutdown (finish the running job on SIGTERM). Put it near Redis. It reads and writes Postgres (Tokyo) and storage, so a region near both is better than a far one.
- **What we supply:** a Dockerfile (Node and a pinned ffmpeg), a compose file and a one-command deploy. No SSH access to your machine is needed.

**Inngest, answered.** Inngest is two things: a **coordinator** (stores events and schedules steps) and **your functions** (the code that runs each step). Your functions always run on your own compute. The coordinator can be Inngest's hosted cloud (nothing for us to run) or self-hosted. Scalio self-hosts it: a coordinator on a private 2 vCPU / 8 GB VM, five worker "lanes" (image, analysis, media for ffmpeg, video, core) on 8 vCPU / 32 GB workers, and Remotion renders on AWS Lambda (900 s, 3 GB). That is an operations team's setup; we do not need it. Inngest would not remove the need for compute to run ffmpeg, so for us the choice is: **Postgres job rows now, Redis queue plus one worker later.** Revisit Inngest only if we need its scheduling or fan-out features.

Decision entry for the Redis addition is in `docs/architecture/decisions.md`.

## 4. Measured: can a Vercel function render a reel? (yes)

A probe (`scripts/render-probe/`, reproducible) ran a realistic assemble inside a function on the project's plan: a Linux x64 static ffmpeg 7.0.2 bundled with the function (80 MB), per-shot stills with a slow zoom (`zoompan`), a voice-like track per shot, normalise, join, then one loudness pass and an end-on-video pad. Inputs were **synthetic** (generated stills and tones), outputs were downloaded and checked with `ffprobe` (dimensions and duration verified every time).

| Reel | Result (measured 2026-11-30) | ffmpeg memory | `/tmp` |
|---|---|---|---|
| 30 s, 6 shots, 720x1280 | **about 21 s**, cold and warm the same | 134 MB | 15 MB |
| 44 s, 8 shots, 720x1280 | **about 29 s** | 134 MB | 21 MB |
| 44 s, 8 shots, 1080x1920 | **about 58 s** | 221 MB | 29 MB |
| 120 s, 20 shots, 720x1280 | **78.6 s**, proving the raised limit is honored past 60 s | n/a | n/a |
| 30 s, 6 shots, parallel encode | about 21 s (no gain) | 221 MB | 15 MB |

Platform facts seen: **1 vCPU, about 2.3 GB RAM**, Node 22, copying the 80 MB binary to `/tmp` costs about 70 ms per instance, a 1-second 720x1280 x264 encode takes about 170 ms.

**Caveats, stated plainly:**
- Inputs were synthetic and simple; real photos cost more to encode. Expect somewhere between 1x and 2x the times above. Re-measure on real stills before relying on it.
- One vCPU means parallel encodes do not help, and several renders at once would compete for it. This is fine for a demo and not for a busy product (phase B).
- The limit was proven to 79 s and configured to 300 s; it was not tested to the ceiling.
- A response body is capped at about 4.5 MB, so a finished reel must be uploaded to storage, not returned.
- The bundled binary is a **GPL** build (`ffmpeg-static`): fine for this project, but note it before redistributing; a container with an LGPL or system ffmpeg is the long-term answer.

**Two bugs this found (both would have shipped):**
1. **`apad` + `-shortest` + `-c:v copy` never terminates on ffmpeg 7.0.2** (it works on 7.1.1 on a laptop). It is a common idiom to make audio end exactly on the last video frame, and it is in the Scalio assembler. Use a bounded pad instead: `apad=whole_dur=D` with `-t D`, where `D` is known from the plan. **Pin one ffmpeg version and run the same binary in CI.**
2. A shared clamp in the probe's own query parser silently turned a 720x1280 request into 120x120, which made the first "success" meaningless. Every result above reports the real output size for that reason.

## 5. Cost control without credits

No credit system does not mean no limits. Three layers, all reusing what already exists:

1. **Spend caps per provider per day** (the shared Postgres counter used for Treg, extended): Treg research (cap set), image generation, voice (Sarvam), video clips, call minutes. Each call reserves a price first and settles to the reported cost; if the counter is unreachable the call is refused. Starting caps (assumptions, to be tuned): Treg $0.50, images $2, voice $1, video $3, calls 30 minutes per day.
2. **Per-visitor limits** (exist for research and AI; extend to profile, storyboard, image, reel, call).
3. **A kill switch per provider** (an environment variable that turns the feature off with a plain message).

**A usage ledger** records every paid call: when, provider, units, micro-USD, user or project, job. It is not a credit balance. It is what makes pricing a measurement later: the real cost of a profile, a storyboard and a reel.

## 6. Media storage

Provider URLs expire (Treg says it never stores generated media), so every image, voice line and reel is copied to a **private Cloudflare R2 bucket** (`scout-media`, S3 API), and Postgres keeps the pointer. The API serves each object after its project check; signed URLs come when reels need ranged playback. A retention rule deletes media for projects with no activity. Stills are done (STORE-01); audio, reels and thumbnails are not.

## 7. The reel pipeline (voice-over first)

Informed by how Scalio assembles 30 to 44 second reels (read-only study, 2026-11-30) and by what went wrong for them: they cannot control a video model's speaking speed, so lines get cut off and voices drift between clips. We control the voice, so:

1. **Plan:** the storyboard's shots (2 to 8, typically 6 to 8 for 30 to 44 s).
2. **Voice:** synthesise each shot's line (Sarvam Bulbul); measure each file's real duration.
3. **Timeline:** shot length = max(visual minimum, voice length + a short pause). The total is known exactly before any image is made.
4. **Visuals:** one image per shot (Gemini once the key is added, a Treg image model meanwhile), each carrying the storyboard's single style description and the business's real product photos as references. Optional later: a video-model clip for one hero shot.
5. **Assemble** (the fixed, non-model step): re-encode every shot to one format (720x1280, 30 fps, 48 kHz stereo), join with hard cuts, loudness once at the end, bounded audio pad, captions burned from the voice timing, poster frame.
6. **Store and report:** upload to Storage, write the job result, emit progress.

Rules learned: probe the *normalised* clips and fail loudly if a duration cannot be read (never treat 0 as a duration); normalise loudness once, not per clip; never run a render without a kill timer.

## 8. Phone onboarding (Bolna)

- **No number needs to be bought.** The owner's number is only the *recipient*. A call also needs a *caller*, and Bolna supplies one: its API quickstart says *"Omit `from_phone_number` to use Bolna's default number, or set it to one of your purchased numbers."* (an earlier version of this plan wrongly called the empty purchased-number list a blocker; the account's own list is empty, but the default number works). Buying or connecting your own number (Twilio, Plivo, Exotel, Vobiz, or a SIP trunk) is optional and only buys a caller ID you control; Indian 140/160-series numbers need a DLT registration (Bolna's FAQ quotes a ₹5,900 fee plus KYC), which a demo does not need. An API can never call "from" a personal mobile (that is caller-ID spoofing). The browser voice interview needs no telephony at all.
- **The agent:** a separate onboarding agent (the research-demo agent stays as is), `call_terminate: 180`, one purpose, a consent and recording line first, and a fixed short question set (what you sell, who buys, price range, what competitors do, what customers complain about, languages).
- **After the call:** a Bolna webhook (authenticated with a shared secret) delivers the transcript; a named structured task turns it into profile fields marked `interview`; the owner confirms them on screen.
- **Status:** built for phone and browser calls and verified in replay; see `docs/voice/phone.md` (PHONE-02). No real call has been placed yet.
- **Limits:** the account allows 2 calls at once; wallet is per minute; quiet hours 22:00 to 08:00 IST stay enforced; consent is required before recording (India's DPDP Act), and the transcript is retained only as long as needed.

## 9. Auth and tenancy

Scout currently remembers an anonymous project in the browser and sends it as `x-scout-project`. The public app has no account login. Google Docs export uses a separate Google connection and does not sign anyone into Scout.

1. **Sign in and choose how you work.** Use Google sign-in through Supabase Auth with a PKCE callback. An email sign-in option can use the same accounts and memberships. Ask whether the person is onboarding their own business, working as an independent marketer, or setting up an agency. Use that answer to choose which fields to show.
2. **Set up the first business workspace.** For a business account, capture its name, website or Maps link, preferred language, and marketing goal. For a marketer or agency, start with the first client and capture those same business details. Agencies can name their team, invite teammates, and switch between client workspaces. Reuse the existing profile editor to confirm imported and interview-derived fields.

Verify the signed-in session and membership on the server before granting access to a workspace. Store profiles, investigations, storyboards and media under that workspace, with row-level policies as a second check. Account type changes the onboarding form. Membership roles determine what a user can read, edit or invite. Test two users accessing separate businesses, an agency member switching between authorized clients, and a forged workspace ID being denied. Give existing users an explicit way to bring drafts from the original browser into a signed-in workspace after verifying control of that anonymous project.

Bolna onboarding can fill the profile after a consented interview and owner review. Give MCP clients credentials scoped to the signed-in user and the selected workspace. Live interpreting should share the same identity and workspace, with consent and a separate retention setting. Keep raw audio, transcripts and personal details out of Langfuse traces. Track model, latency, cost and outcome there.

## 10. Observability

Structured request and error logs are on (Vercel). Add **Langfuse** around every model call (intent, profile, storyboard, verifier): cost, latency, prompt version, with Benchmark A as a tracked eval; a job dashboard (queued, running, failed, retried); spend alerts when a provider passes 80% of its cap. Do not send audio, phone numbers or reviewer identities to a tracing vendor.

## 11. Security and privacy checklist

Links are https-only public hosts and Maps short links hop only between Google hosts (built). Webhooks verify a secret. Phone numbers and call transcripts are personal data: store minimal, encrypt at rest (Supabase), show a consent notice, delete on request. Reviewer names are dropped on fetch (built). Generated media is labelled AI-generated. Never copy or name competitors' creative.

## 12. Sequencing

| When | What | Notes |
|---|---|---|
| **Tonight (submission)** | Real capture path, similarity-aware search, the onboarding and storyboard screens, a reel from still images and voice-over rendered in a long Vercel function, the Wispr clip, the video | Reel on stills only; no worker, no Redis |
| **This week** | `jobs` table and reaper (JOBS-01), usage ledger and per-provider caps (COST-01), Storage (STORE-01), browser voice interview, MCP server, Langfuse | Needs: Gemini key, Langfuse keys |
| **Before the finale (13 Dec)** | Redis queue and a worker container, video clips, auth and roles, the 3-minute Bolna agent and webhook | Needs: a worker host (Redis is provided: section 3.1) |

## 13. Open questions for the owner

1. ~~Redis~~ provided (Upstash); put the URL in the environment, never in chat, and rotate the tokens that were pasted into the conversation.
2. **Worker host:** a small VM with Docker (2 vCPU / 4 GB is plenty; section 3.2), ideally in the same region as Redis.
3. ~~Calling number~~ resolved: Bolna's default number is used; nothing to buy.
4. **Gemini and Langfuse keys:** when ready, as environment variables.

## Appendix: re-running the render probe

```bash
# a Linux x64 ffmpeg (the function runs on Linux); do this in a throwaway directory
mkdir /tmp/ff-linux && cd /tmp/ff-linux && npm init -y && npm_config_platform=linux npm_config_arch=x64 npm install ffmpeg-static
# locally (uses the ffmpeg on your PATH):  node scripts/render-probe/local.mjs 30 6
# deployable bundle in a temp project dir, linked to your Vercel project:
node scripts/render-probe/build.mjs /tmp/render-spike /tmp/ff-linux/node_modules/ffmpeg-static/ffmpeg 300
cd /tmp/render-spike && vercel deploy --prebuilt --yes          # a preview, never --prod
vercel curl '/render?seconds=30&shots=6' --deployment <url> -- --max-time 200
# modes: ?mode=echo | version | diag | reel (download the video). Remove the preview afterwards with `vercel remove`.
```
