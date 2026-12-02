# Demo film v3

How the v3 cut is built, so any agent (Claude, Codex, ChatGPT) can rebuild or change it. Media is not in the repo.

| Step | Script | What it does |
|---|---|---|
| Transcript | Cardboard `transcribe_media` | Word timings (`asr/words.txt`, `asr/rest.txt`); fillers show as `uh`/`um`. |
| Edit list | `edl3.py` | `VCUTS`: voice/picture cuts (fillers, the `He he` stutter, dead air, the old sunscreen line, the old montage). `out_time()` maps source → film time. |
| Audio | `audio3.py`, `voice3.py`, `sfx3.py` | Voice cut freely with 12 ms crossfades; music bed cut only in whole beats (124 BPM) so it stays in groove; Dhruv's section EQ-matched to Charan (LTAS, ±6 dB) with a light gate; the original chirp stays in the bed. Then chain + ducking, SFX, limiter, two-pass loudnorm to −14 LUFS / −1 dBTP. |
| Real app | `cap.py`, `take1.py` | Records the real web app (local API in replay with the Ajanta Sweets fixture captured from the live run) in slow motion over CDP screencast at 2x, then retimes to real speed. |
| App section | `ui_comp.py` | Places the recording in a browser window on the wallpaper, directs the camera, adds a cursor and the Wispr Flow pill. |
| 3D bird | `bird3d.js` | Scout from the owner's logo, live three.js. Used by `dock.html` (Mac Dock with the official app icons) and `work.html` ("Scout at work": the live run's real steps, then the reel on a phone). Render with `render.py page.html seconds out.mp4`. |
| Picture | `render_v3.py` | Source film follows the voice edit; the new sections cut in with dissolves and karaoke captions (`captions.py`). |

Every claim on screen comes from the live Ajanta Sweets run (30 Nov 2026): evidence titles, profile, storyboard. Nothing in the film is labelled as made by a tool that did not make it.

## v4 (2 Dec 2026)

- `bird3d.js`: Scout modelled on the owner's logo (big eyes with one catch-light, diamond beak, pink cheeks, single tuft, legs with toes); smooth painted body with a fine shell-fur coat and longer wisps on the silhouette; no fur on the orange face.
- `flow.html`: the "how Scout flows" map (Listens → Investigates via Treg → Creates, plus Memory and Connects) with colour logos on light chips, drawn links, travelling signals and a camera that visits each group. Bolna, Treg, Sarvam and Composio use name chips until their official logos are supplied.
- `reel.html`: the Ajanta Diwali reel on a phone with a real Reels layout. Six stills generated with Gemini 3.1 Flash Image (via Figma) from Scout's live storyboard; each claim pinned to its source.
- `end.html`: आपकी आवाज़। आपकी कहानी। आपका पंछी। / Scout / Turn what you notice into what you know. / links.
- Timeline: 8 music beats inserted after "...decide what to create" so the map breathes; the old Masala & Co montage keeps its music, loses its voice, and carries the reel. 1:49.
