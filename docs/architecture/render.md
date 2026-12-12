# Video rendering: owner setup guide

Approving a storyboard unlocks **Generate video**. The video is made by a background job inside the Scout API (no separate service yet): it records a voice-over for each shot, builds one scene per shot, burns in captions, evens out the sound, and stores a vertical 720x1280 reel of 30 to 44 seconds in your private R2 bucket.

Shots hand over to each other instead of cutting: each one opens with a third-of-a-second dissolve (or a slide, into the product and offer shots) from the one before, and a still pushes in or pulls back slowly while it is on screen. The blend sits inside the incoming shot, so lengths, captions and voice-over do not move. A music bed (`SCOUT_REEL_MUSIC=on`) also helps the reel feel like one piece. The page shows progress, then plays the video and offers a download.

## What you need first

| Need | Why | Check |
|---|---|---|
| A database (`DATABASE_URL`) | job and approval rows | already set on Vercel |
| Private R2 storage (`CLOUDFLARE_S3_ENDPOINT`, `CLOUDFLARE_ACCESS_KEY`, `CLOUDFLARE_SECRET_ACCESS_KEY`) | finished reels live there; without it a hosted server says "Video rendering isn't set up" | `/v1/health` says `media: r2` (see `docs/architecture/storyboard-media.md`) |
| A voice provider (`SARVAM_API_KEY`) | the voice-over. Without one, only the replay sample renders, with silent audio | already set on Vercel |
| A Gemini key and image generation on (`SCOUT_STORYBOARD_IMAGES=on`) | approval needs a still for every shot | see `docs/architecture/storyboard-media.md` |

## Set it up on Vercel (about 10 minutes)

1. **Add one build variable.** Project **Settings → Environment Variables**: add `SCOUT_BUNDLE_FFMPEG` = `1` for **Production**, and make sure it is available at **build time**. On the next build, `scripts/vercel-build.mjs` downloads a pinned static ffmpeg (6.1.1, from the `eugeneware/ffmpeg-static` release `b6.1.1`), checks its SHA-256 against the hash in the script, and puts it next to the function (about 76 MB). If the hash does not match, the build fails on purpose.
2. **Check the function time limit.** The build sets the function's `maxDuration` to 300 seconds. Under **Settings → Functions**, make sure **Fluid Compute** is on (it is what lets a Hobby project run past 60 seconds). A render takes about a minute, so anything above 90 seconds is enough.
3. **Optional: set the region next to the database.** In **Settings → Functions → Function Region**, pick the region closest to your Supabase database (Tokyo, `hnd1`). It is not required.
4. **Optional: tune the daily caps** with `RENDER_PER_PROJECT_PER_DAY` (default 3) and `RENDER_PER_DAY` (default 10, all visitors together). Each render makes one voice-over call per shot.
5. **Apply the database migration** (optional; the server also creates the two tables on first use): `pnpm db:migrate` with the session pooler URL. This applies `0009_render_jobs.sql`.
6. **Merge, then redeploy** the canonical `main` to the deploy repo as described in `AGENTS.md`. Watch the build log for `bundled ffmpeg 6.1.1 (linux x64) into the function`. If you see `ffmpeg not bundled`, the variable was not set for the build.

## AI motion clips (a real video, not a slideshow)

By default the video holds each image while the voice-over plays. Switch on **AI motion** and every shot is turned into a short generated clip (Gemini Omni, `gemini-omni-1.2-flash`, image to video, 9:16), which is then joined with your voice-over and captions. Omni's own audio is thrown away. Your Gemini key lists the Omni models and no Veo models, which is why Omni is used.

Set these on Vercel (Production), then redeploy:

| Variable | Value | Why |
|---|---|---|
| `SCOUT_VIDEO_CLIPS` | `on` | turns AI motion on |
| `GEMINI_VIDEO_DAILY_CAP_MICRO_USD` | `6000000` | all visitors together, per UTC day, in micro-USD. The default is 3,000,000 ($3). One 30 second video at 720p is about $2.10, so 6,000,000 lets you make two a day. `0` means no cap. The same `0` works for `GEMINI_IMAGE_DAILY_CAP_MICRO_USD`, `RENDER_PER_PROJECT_PER_DAY` and `RENDER_PER_DAY` |
| `GEMINI_VIDEO_RESOLUTION` | `720p` (default) | `360p` costs about a third (about $0.70 for 30 seconds), useful while testing |

What to expect: after you approve, the page shows "Each shot will be animated by AI… costs about $X" before you press **Generate video**. Rendering then takes a few minutes: clips are made three at a time, a 3 second 360p clip took about 22 seconds in a real test, and longer, higher-resolution clips take longer. A clip is saved the moment it arrives, so if a render is cut off (the function limit is 300 seconds) or fails, **Try again** reuses the clips already made and does not pay for them twice. If one clip fails (for example the image is blocked by the provider's safety rules), that shot keeps its still image, the video still finishes, and the page says how many shots stayed as images. If the daily cap is reached, the render stops with a clear message.

Time budget: the function lives 300 seconds, and all optional media (music, clips) together may use only the first 200 seconds of a render, so assembly always has time. Once that is spent, the remaining shots keep their still images and the page says how many. Finished clips are kept, so **Try again** fills in the rest.

Limits to know: Omni clips are 3 to 15 seconds each; a shot's clip is held on its last frame if its scene runs longer. Provider rules apply to the input images (for example, recognisable real people and minors can be refused), and every generated clip carries Google's SynthID watermark.

Two settings can animate shots, and they do not stack. `SCOUT_VIDEO_CLIPS=on` (above) animates **every** shot, with clip caching, a spend cap and a fallback to the still. `SCOUT_REEL_MOTION_SHOTS` (see `docs/architecture/reel-playbook.md`) is the lighter option that animates only the hook and the proof, up front, with no cap or cache. If `SCOUT_VIDEO_CLIPS` is on it takes over and `SCOUT_REEL_MOTION_SHOTS` is ignored, so a shot is never animated, or paid for, twice. `SCOUT_REEL_MUSIC` (the Lyria music bed and beat-synced cuts) works with either.

## Check it works

1. Open a storyboard whose shots all have images. The **Video** section should offer **Approve storyboard**. If it says "Video rendering isn't set up on this server yet" after approving, one of the needs above is missing (usually R2, or the build variable).
2. Approve, then **Generate video**. Progress moves through "Recording voice-over", "Building scene", "Adding captions and sound", "Finishing". Expect about a minute for a real storyboard (about 5 seconds for the synthetic test).
3. The video plays in the page. **Download video** saves `scout-reel.mp4`.
4. A narration-only render calls the voice provider once per shot and uses CPU for assembly. A retry currently synthesizes earlier successful lines again. Optional music or motion can add separate provider charges.

## If something goes wrong

| What you see | Likely cause |
|---|---|
| "Video rendering isn't set up on this server." | no R2 settings, or the build ran without `SCOUT_BUNDLE_FFMPEG=1` |
| "Voice-over needs the AI … and it isn't available right now." | no `SARVAM_API_KEY` (live mode never falls back to silence) |
| "The voice-over and shot holds need N seconds. Shorten the storyboard to fit 44 seconds." | the script is too long; write a shorter storyboard |
| "The video took too long or was interrupted." | the function was stopped (limit or cold start); press **Try again**. If it repeats, raise the memory or check the function logs |
| "This server's ffmpeg can't draw captions" | the ffmpeg in use has no subtitles filter; the pinned build has one |
| "You've used today's video renders" | the daily caps; raise `RENDER_*` or wait |

Function logs (Vercel → Logs, filter `Video render failed`) hold the underlying error; the page only shows a plain message.

## Running it on your machine

Install ffmpeg with the `subtitles` filter (`brew install ffmpeg`), start the API as in `docs/architecture/storyboard-media.md` with image generation on, and the same buttons work. With no database, reels are kept in memory and disappear on restart. Set `FFMPEG_BIN` to use a specific binary. In replay mode with no voice provider, the completed job explicitly labels how many shots have silent narration. For a live reel, a missing voice, empty provider response, or audio that FFmpeg cannot decode fails the job before the reel is uploaded.

## What is not verified yet

- AI motion with real photos and a real 720p storyboard: only a 3 second 360p clip from a test image was generated for real, and the same clip was used to check that the video composes correctly. A render of six or more shots may need more than one try inside the 300 second function limit (finished clips are kept).
- The Linux ffmpeg running inside a Vercel function. It was checked by reading its build configuration (libass, fontconfig, freetype, x264) and by rendering on macOS with the same code and the same bundled font, not by running it on Vercel.
- Real Sarvam voice-over, real photos (expect between 1x and 2x the synthetic render time), a full 44 second reel, and two renders at once on the single vCPU.
- The signed R2 links against your real bucket (they are tested against a local S3-compatible server).
- The bundled ffmpeg is a GPL build: fine for this project, but note it before redistributing the function.

## Later

When renders queue up, or video clips arrive, the same `renderReel` code moves to a worker container with Redis (see `docs/architecture/backend-plan.md`, Phase B). Nothing in the page changes.
