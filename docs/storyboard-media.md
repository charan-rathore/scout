# Storyboard media

## Generate one still

Run from the repository root after `pnpm install --frozen-lockfile`. Use a private environment file containing `GEMINI_API_KEY`. This starts a fresh local database, uses replay for the profile and storyboard, and enables one Gemini image reservation.

```sh
SCOUT_MODE=replay SCOUT_STORYBOARD_IMAGES=on GEMINI_IMAGE_DAILY_CAP_MICRO_USD=100000 \
  DATABASE_URL= SCOUT_API_KEY= SARVAM_API_KEY= SCOUT_AI_GATEWAY_URL= HOST=127.0.0.1 PORT=8787 \
  PGLITE_DIR="$(mktemp -d)" \
  pnpm --filter @scout/api exec tsx --env-file=/absolute/path/to/.env.local src/server.ts
```

In a second terminal, run `VITE_SCOUT_API= SCOUT_API_URL=http://127.0.0.1:8787 pnpm dev:web --host 127.0.0.1`. Open `http://127.0.0.1:5173/app/profile`, choose **Use sample business**, and confirm the profile. Start a research investigation for café ads, open its storyboard, then choose **Write storyboard**. Click **Generate image** on one shot once. Check that the vertical still appears, survives a reload, and is included with `storyboard.json` in **Download storyboard**. Stop after that one request.

Scout requests one portrait 1K still using Gemini 3.1 Flash Image. It keeps generated stills separate from the source evidence and labels them. The default reservation cap permits one request per UTC day. To enable more during an approved manual run, set `GEMINI_IMAGE_DAILY_CAP_MICRO_USD` in increments of `100000`, or to `0` for no cap at all. Every attempt reserves its estimate and a failed attempt is not refunded, so retries count against the cap. This is a reservation estimate, and provider billing can differ. Each saved draft has one immutable still per shot. A repeat request for a saved shot reuses the bytes, and concurrent requests for the same shot share one generation slot.

## Where stills are stored

Without R2 settings, each still is saved as bytes in the `storyboard_images` table. With `CLOUDFLARE_S3_ENDPOINT`, `CLOUDFLARE_ACCESS_KEY` and `CLOUDFLARE_SECRET_ACCESS_KEY` from `.env.example` (and a database; the bucket defaults to `scout-media`), new stills are uploaded to a private R2 bucket, and the table keeps only the pointer and the generation lease. Stills saved earlier in Postgres stay readable and are copied across the first time they are read. If an upload fails, Scout keeps that image in Postgres so a paid generation is not lost. `GET /v1/health` reports `media` as `r2`, `postgres` or `memory`.

Keep the bucket private, with no `r2.dev` URL and no custom domain, and scope the S3 token to that one bucket: Scout serves each image through its own API after checking the project. Set the three variables together or not at all, because a partial set stops the server at startup. `CLOUDFLARE_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are not used.

## Export a saved hosted storyboard

Open the saved revision in the same browser and profile used to create it. Once the media update is deployed, choose **Download storyboard**. The ZIP download works with paid generation off. Unzip it locally.

To export before the update is deployed, open the browser's **Network** panel and reload the storyboard page. Select the successful `GET /v1/investigations/<id>/storyboard` request with the matching `revision` query parameter. Copy its **Response** JSON into a local file named `storyboard.json`. The response is the storyboard object. Check its top-level `revision` and `shots` before rendering. Keep the file and its project ID private.

The test database above is separate from the hosted database. Use images of the actual business for the saved hosted storyboard. Keep paid generation local until sign-in and project membership checks are in place.

## Assemble a captioned reel

In the folder with `storyboard.json`, add one still per shot (`shot-1.png`, `shot-2.jpg`, and so on). Record or add a narration file per shot (`shot-1.wav`, `shot-2.mp3`, or `.m4a`). Install FFmpeg and ffprobe with the libass subtitles filter and a font that supports the storyboard's language. For Hindi, install a font with Devanagari glyphs.

```sh
pnpm reel:render ./unpacked-storyboard ./reel-output
```

To synthesize just the missing narration, add `--voice-api http://127.0.0.1:8787` while the local Scout API has a speech provider configured. Generation can use your provider balance. The renderer saves each narration file to the storyboard folder so later renders reuse it.

The renderer measures the audio, gives each shot enough time to finish speaking, and extends short reels to 30 seconds. If the measured timeline exceeds 44 seconds, shorten the narration or planned shot holds. Replace the saved narration for any shot whose voice-over you edit. The new output directory contains `reel.mp4` (vertical 720p with burned-in captions), `poster.jpg`, `captions.srt`, and `timeline.json`. Caption phrases are timed evenly within each shot's narration. Review the timing and on-screen text before sharing. Hosted rendering and AI-generated motion clips are future steps.
