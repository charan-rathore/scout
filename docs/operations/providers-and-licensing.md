# Providers and licensing

Status words: **verified** = we ran it or read it in the provider's own source/docs; **unverified** = believed from docs, not yet run.

## Integration plan

### Wispr Flow (voice)
- **How Scout uses it:** the Wispr Flow desktop/mobile app dictates into any focused text field. Scout's ask box is a plain `<textarea>`, so Hinglish dictation works with no SDK. ⌘/Ctrl+Enter sends.
- **Developer API:** Wispr documents a REST and WebSocket transcription API (audio as base64 16 kHz PCM WAV, keys from `platform.wisprflow.ai`). Access is **by approval**; we don't have it. If granted, it would let Scout transcribe in-app recordings server-side and keep word timings for dual-timeline grounding (P2).
- **Not used:** unofficial or reverse-engineered Wispr SDKs.
- **Verify on demo day (WEB-03):** dictate the two demo sentences into `/app` on a real machine; record a clip.

### Treg (research data)
- **Verified from source** (github.com/superdesigndev/treg, Apache-2.0): catalogue endpoints are called as `https://treg.to/call/<endpoint-id>` with header `X-Treg-Token`; responses carry `X-Treg-Cost-Micro` and `X-Treg-Call-Id`. A team without a provider key is served on Treg's own key, billed per call from a prepaid balance (`$1` free to start per the homepage).
- **Endpoints Scout uses** (override with `TREG_*_ENDPOINT`):
  - `anyapi.facebook.ads_search` (POST `{query, country, adType}`): Meta Ad Library search with advertiser, text, CTA, dates.
  - `scrapecreators.reddit.search.posts` (GET `query, sort=relevance, timeframe`): Reddit posts.
  - `crawl4ai.amazon.search.products` (POST `{keywords, country: "in", limit}`): listings with price.
- **Important caveat from Treg's catalogue notes:** Meta's *official* Ad Library API returns commercial ads only for UK/EU delivery. India commercial ads come from UI-scraping providers, which can break when Meta changes its page. An ad being present says nothing about its performance.
- **Unverified:** India coverage per endpoint, real prices, rate limits. PROV-01.

### WhisperX (media)
- **Verified:** licence BSD-2-Clause (repo `LICENSE`). Default alignment model for Hindi in `whisperx/alignment.py`: `theainerd/Wav2Vec2-large-xlsr-hindi`.
- Pipeline: FFmpeg → 16 kHz mono WAV → batched faster-whisper transcription → wav2vec2 forced alignment → word timestamps → Scout segmentation. Not a streaming engine; run offline.
- **Unverified:** CPU time per 30 s ad on our laptops; Hindi/Hinglish alignment quality. MF-02.

### Composio (delivery)
- **From Composio docs:** `GOOGLEDOCS_CREATE_DOCUMENT_MARKDOWN` takes `title` and `markdown_text`. Scout calls `POST {COMPOSIO_BASE_URL}/api/v3/tools/execute/GOOGLEDOCS_CREATE_DOCUMENT_MARKDOWN` with `x-api-key` and `{user_id, arguments}`. Users link their own Google account in Composio; Scout never sees Google tokens.
- **Unverified:** live call and response shape. On any failure the brief is returned as Markdown with the reason. PROV-04.

### Supabase (state)
- Postgres via `DATABASE_URL`. `0001_core.sql` is portable (tested on PGlite). `0002_supabase_rls.sql` uses `auth.uid()` and runs only on Supabase.

### Obsidian (portable knowledge)
- Files only: Markdown with YAML frontmatter (each note carries `scout_id`, investigation and revision), a brief, and `Research Map.canvas` in JSON Canvas 1.0. No plugin, no sync.

## Licences

| Component | Licence | Notes |
|---|---|---|
| Scout | MIT | chosen by the repo owner |
| React, React DOM, Vite, Fastify, @fastify/cors, Zod, pg, Vitest, tsx, TypeScript | MIT / Apache-2.0 | standard permissive |
| @electric-sql/pglite | Apache-2.0 (+ PostgreSQL licence) | dev/test database |
| Bricolage Grotesque, Geist, Mukta (via Fontsource) | SIL OFL 1.1 | bundled in the web build; OFL allows this |
| Treg (service) | code Apache-2.0; usage under Treg's terms and each upstream provider's terms | check terms before storing/redistributing retrieved posts |
| WhisperX | BSD-2-Clause | optional `[asr]` extra |
| faster-whisper / CTranslate2 | MIT | via WhisperX |
| Whisper model weights (OpenAI) | MIT | |
| `theainerd/Wav2Vec2-large-xlsr-hindi` | **unverified** | check the model card before shipping (LIC-01) |
| pyannote (diarisation) | not used | gated models; avoid unless needed |
| FFmpeg | LGPL/GPL depending on build | invoked as an external binary, not linked |

## Data and content rules
- Store only public metadata and short snippets with links. Don't republish full posts or ad media.
- A media fingerprint is not permission to copy the media.
- Replay fixtures committed to the repo are either synthetic (invented brands, `.invalid` URLs) or captured and reviewed for provider terms.
