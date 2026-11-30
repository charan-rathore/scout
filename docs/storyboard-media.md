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
