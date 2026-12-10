# Voice memory, easy going back, and Scout acting on its own screens (2026-12-01)

The owner asked for five things that belong together: Scout should **act on the app itself** (computer use), **remember what people said with version control** (the memoRABLE layer), make **going back trivially easy**, use **voice signals** to understand people who don't use tech much, and make **storyboards and music** that feel real and on-trend. This doc is the research and the design. Backlog IDs are in `plan.md` §8 (AGENT-*, VMEM-*, REEL-*). Nothing here is built unless the run log says so.

## 1. What the research says

| Source | Finding | What Scout takes from it |
|---|---|---|
| Cuadra et al., *My Bad! Repairing Intelligent Voice Assistant Errors Improves Interaction* (CSCW 2021) | Self-repair greatly improves how people rate an assistant after a real mistake, but can hurt ratings when no correction was needed. | Scout offers "go back" only when something changed, never as a reflexive "did I get that right?" after every turn. |
| Xu et al., *Voice Agents: From Auditory Intelligence to Auditory Agency* (arXiv 2611.29465) | A correction mid-utterance can change the goal or a pending call, so repair must reach the task state, not just the dialogue. Proposing, authorising, executing and verifying stay separate; provenance lets corrections invalidate decisions built on superseded speech; check before dispatch, after the result, and before reporting success. | Every spoken decision is an event with a parent and the exact words. Anything derived from a superseded event is marked stale, never silently kept. Scout's UI actions are verified by reading the screen back after acting. |
| Galbraith, *An Analysis of Dialogue Repair in Voice Assistants* (Frontiers in Robotics and AI, 2024) | Assistants use ten repair strategies but can't handle the human "huh?". | "Kya?", "phir se", "huh?" replay Scout's last line slowly; they never count as a new instruction. |
| *First Impressions from Comparing Form-Based and Conversational Interfaces for Public Service Access in India* (HCI+NLP 2025, 15 low-income participants) | Voice-first conversational access improved access, inclusion and trust for users excluded from form-based apps. | The whole onboarding can be said, not typed (shipped: role by voice; next: links by voice and WhatsApp). |
| IBM Research, *Contextualized spoken web browser for low literate users* (62 users, rural India); Patel et al., *Avaaj Otalo* (CHI 2010) | Persona, storytelling and direct-interaction browsers beat a plain IVR. Avaaj Otalo users preferred numeric input over speech for navigation. | Scout keeps a persona (the bird that speaks), shows big tappable choices beside every spoken question, and accepts "1 / 2 / 3" by voice or keypad on Bolna calls. |
| ProsodyLM (arXiv 2507.20091) and prosody patents | Pitch, duration and energy carry emphasis and emotion; adding prosody does not hurt intent accuracy. | Use prosody to **draw** (level meter, emphasis underlines in the transcript, a calmer voice reply when the owner sounds rushed). Never to decide approval, sentiment or consent (see `docs/archive/voice-research.md`). |
| MMBench-GUI (CVPR 2026), UI-Vision, ScaleCUA, GUI-Knowledge Bench | GUI agents work from screenshots, accessibility trees or HTML; grounding (finding the right element) is still the weak link. | Scout acts on **its own** app through a typed action registry plus the accessibility tree, not pixels. Pixels are only for capturing what the owner is looking at elsewhere. |
| Instagram Platform, Audio API (Meta, Jun 2026) | `GET /ig_audio` with no search query returns trending music or original sounds. An `audio_id` is attached when the Reel container is created (`audio_configuration`); there is no preview, no start-time control, volume 0–100, only third-party-authorised tracks, and no download (preview links expire in about 1.5 days). Needs a Business or Creator account through Facebook Login. | Trending music cannot be mixed into Scout's MP4. Scout cuts to its own Lyria bed for the preview, then swaps to a chosen trending `audio_id` at publish time (REEL-03). |

## 2. Voice memory with version control (VMEM)

Scout already has Rewind for research: immutable revisions, retained / refreshed / set-aside evidence, free restore. VMEM generalises it to **everything the owner says** (profile corrections, call answers, storyboard notes, music and caption choices), using memoRABLE's model: an append-only event log that every view is replayed from.

```
utterance ──► event { id, parent, surface, op, said (exact words, language), at, actor: owner|scout }
                 │
                 ├─► projection: what is true now (profile, storyboard, reel settings)
                 ├─► timeline: one row per thing said, newest first, with a "go back here" button
                 └─► stale marks: anything derived from a superseded event (e.g. shots written from an old audience)
```

- **Event kinds:** `set` (a field took a value), `choose` (picked one of N), `supersede` (replaces an earlier event), `revert` (points back to an event), `tag` ("final for the shoot").
- **Going back is a button and a few fixed words, not semantic guessing.** The timeline shows every spoken change as a chip with the exact words; tapping one restores it. By voice, a short closed list works in every language: *undo / wapas / pehle wala / go back / पहले जैसा*, *undo two*, *go back to "<quoted words>"*. Anything outside the list goes to the normal understanding path, which must then **show** the restore it intends and wait for "haan / yes" before applying it. No silent reverts.
- **Restores are free and lossless:** a revert is a new event, so "redo" is just going back to the later event. Paid work (research calls, images, renders) is reused by cache key, as Rewind already does.
- **Memory across sessions:** each confirmed fact keeps its source event, so the next call can say "Last time you said Diwali boxes are your bestseller. Still true?" Facts resurface on a schedule (memoRABLE uses FSRS) with *still true / not sure / changed*, and *changed* opens a new event instead of editing the old one.
- **Storage:** a `voice_events` table (project-scoped, RLS like the other 12 tables). Audio is never stored; only the transcript the owner sent, as today.

## 3. Scout acting on its own app (AGENT)

The owner wants to say "Scout, make it warmer and use the Diwali photo" and watch Scout do it, while still being able to click everything themselves.

1. **Action registry, not pixel clicking.** Each screen registers typed actions (`profile.set(field, value)`, `storyboard.reorder(shot, to)`, `storyboard.regenerate(shot, note)`, `reel.setMusic(id)`, `nav.go(page)`). The model proposes an action; rules validate it against the registry and the current state; the UI performs it through the same code path as a click.
2. **Visible hands.** While Scout acts, a soft cursor (the bird's beak colour) moves to the control, the control highlights, and the change animates in, so the owner sees cause and effect. Every action also writes a VMEM event, so it can be undone by voice.
3. **Verify by reading back.** After acting, Scout reads the accessibility tree (and app state) and checks that the intended value is now shown before saying "done" (Xu et al.'s three checks).
4. **Confirmation tiers:** reversible edits run directly; anything that costs money (research, images, video) or leaves Scout (posting, sending, calling a number) asks once, out loud and on screen.

**Screen capture (AGENT-03, EXT-01).** For pages outside Scout (a rival's reel, an Amazon listing), the browser side panel captures the frame the owner was looking at with `getDisplayMedia` / tab capture, freezes it, and binds the spoken sentence to it. The frame goes to a vision model for "what is on screen" (ad text, brand, price, hook) and becomes the capture context Rewind already supports. Capture is per-action and visible, never continuous.

## 4. Storyboards that read real, and music that is on trend (REEL)

- **Real people and products, not generated faces.** Shots are built around the shop's own photos (from Maps, the website and uploads) as image references; generated people stay out of frame or are shown as hands, silhouettes or over-the-shoulder. Prompts name camera, lens, light and place ("handheld, 35 mm, warm tungsten, steel counter in a Lucknow sweet shop at 7 pm"), and ban text, logos and extra fingers. Each shot carries the review line or fact it proves, as `reel-plan.ts` does today.
- **Emotion first.** The storyboard asks one question up front: what should a viewer feel (*craving, trust, nostalgia, festive rush*). That word chooses hook type, pace (BPM), colour grade and the music search terms.
- **Trending music:** `GET /ig_audio?audio_type=music` (no query) gives the trending list for the connected account; Scout filters it by the emotion word and BPM range and shows three choices with their names. The rendered preview uses the Lyria bed cut to the same BPM; at publish, the Reel container gets the chosen `audio_id` and `video_volume`/`audio_volume` so the voice-over stays audible. Without a connected Instagram Business account, the Lyria bed is the music.

## 5. Bolna call tuning (PHONE-04)

- Keep the call to the three-minute promise: five questions, one at a time, each answerable in a word (what you sell, who buys, your best day, who you compete with, which language your customers use).
- Read back each answer in the caller's language and accept *haan / nahin / phir se / 1 / 2* (Avaaj Otalo: numeric input is a real preference).
- Each answer is a VMEM event with `actor: owner, surface: call`, so a later "no, our bestseller is kaju katli" supersedes it rather than overwriting it.
- Settings to try in Bolna (verify against the agent config before changing): shorter endpointing for one-word answers, interruption on, Hindi and English transcriber with the business glossary from the confirmed profile.

## Sources

- Cuadra, Li, Lee, Cho, Ju. My Bad! Repairing Intelligent Voice Assistant Errors Improves Interaction. PACM HCI 5 (CSCW1), 2021. https://doi.org/10.1145/3449101
- Xu, Xu, Liu, Wang. Voice Agents: From Auditory Intelligence to Auditory Agency. arXiv 2611.29465. https://arxiv.org/pdf/2611.29465
- Galbraith. An Analysis of Dialogue Repair in Virtual Assistants. Frontiers in Robotics and AI, 2024. https://doi.org/10.3389/frobt.2024.1356847
- Chaitra C R et al. First Impressions from Comparing Form-Based and Conversational Interfaces for Public Service Access in India. HCI+NLP 2025. https://preview.aclanthology.org/ingest-emnlp/2025.hcinlp-1.6.pdf
- IBM Research. Contextualized spoken web browser for low literate users. https://researcher.draco.res.ibm.com/publications/contextualized-spoken-web-browser-for-low-literate-users
- Patel et al. Avaaj Otalo: A Field Study of an Interactive Voice Forum for Small Farmers in Rural India. CHI 2010.
- ProsodyLM: Uncovering the Emerging Prosody Processing Capabilities in Speech Language Models. arXiv 2507.20091. https://arxiv.org/pdf/2507.20091
- MMBench-GUI: Hierarchical Multi-Platform Evaluation Framework for GUI Agents. arXiv 2507.19478. https://arxiv.org/abs/2507.19478
- ScaleCUA: Scaling Open-Source Computer Use Agents with Cross-Platform Data. arXiv 2509.15221. https://arxiv.org/pdf/2509.15221
- Meta. Instagram Platform: Audio API. https://developers.facebook.com/docs/instagram-platform/content-publishing/audio-api/
- memoRABLE (event log, supersede, look back, FSRS resurfacing). https://github.com/charan-rathore/memoRABLE
