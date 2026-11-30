# Storyboard media

## Generate one still

Run the API locally with a private environment file containing `GEMINI_API_KEY`. For one real business profile and storyboard, include `TREG_TOKEN` and `SARVAM_API_KEY` as well. This command uses a local database and opts in to image generation.

```sh
SCOUT_MODE=live SCOUT_STORYBOARD_IMAGES=on DATABASE_URL= SCOUT_API_KEY= HOST=127.0.0.1 \
  pnpm --filter @scout/api exec tsx --env-file=/absolute/path/to/.env.local src/server.ts
```

In a second terminal, run `pnpm dev:web`. Create or open a local storyboard and click **Generate image** on one shot. Check the visual, reload, and use **Download storyboard**. The ZIP contains the saved draft as `storyboard.json` and the ready `shot-N` images. It can also be used with business-owned photographs named for each shot.

Scout requests one portrait 1K still using Gemini 3.1 Flash Image. It keeps generated stills separate from the source evidence and labels them. The default reservation cap permits one request per UTC day. To enable more during an approved manual run, set `GEMINI_IMAGE_DAILY_CAP_MICRO_USD` in increments of `100000`. This is a reservation estimate, and provider billing can differ. Each saved draft has one immutable still per shot. A repeat request for a saved shot reuses the bytes, and concurrent requests for the same shot share one generation slot.

The hosted app has an independent project and database. Its storyboard links use the project saved in the original browser. Keep paid generation local until sign-in and project membership checks are in place.

## Assemble a captioned reel

Unzip the storyboard download. Keep `storyboard.json` and add one still per shot (`shot-1.png`, `shot-2.jpg`, and so on). Record or add a narration file per shot (`shot-1.wav`, `shot-2.mp3`, or `.m4a`). Install FFmpeg and ffprobe with the libass subtitles filter and a font that supports the storyboard's language. For Hindi, install a font with Devanagari glyphs.

```sh
pnpm reel:render ./unpacked-storyboard ./reel-output
```

To synthesize just the missing narration, add `--voice-api http://127.0.0.1:8787` while the local Scout API has a speech provider configured. Generation can use your provider balance. The renderer saves each narration file to the storyboard folder so later renders reuse it.

The renderer measures the audio, gives each shot enough time to finish speaking, and extends short reels to 30 seconds. If the measured timeline exceeds 44 seconds, shorten the narration or planned shot holds. Replace the saved narration for any shot whose voice-over you edit. The new output directory contains `reel.mp4` (vertical 720p with burned-in captions), `poster.jpg`, `captions.srt`, and `timeline.json`. Caption phrases are timed evenly within each shot's narration. Review the timing and on-screen text before sharing. Hosted rendering and AI-generated motion clips are future steps.
