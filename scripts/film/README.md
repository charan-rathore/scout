# The demo scripts/film: how the 2-minute cut is built

Everything here re-makes the Round 2 demo scripts/film from the original export (`demo.mov`, 1920×1080, 30 fps). Nothing in the product depends on it.

| Step | Script | What it does |
|---|---|---|
| 1 | `separate.py` | Splits the mix into voice and bed with librosa REPET-SIM (no model needed). Masks are normalised so voice + bed equals the original exactly. |
| 2 | ffmpeg voice chain (below) | Deepens and clears the voice only: high-pass 75 Hz, +3.5 dB at 135 Hz, −1.5 dB at 330 Hz, +1.8 dB at 3.1 kHz, −2 dB at 7.8 kHz, de-ess, 3:1 compression; the bed is ducked under the voice. |
| 3 | `dewhoosh.py` | Clamps the harsh full-band transition whooshes above 1 kHz to the level around them, and removes the old thin chirp (2.4–5.6 kHz at 117.0 s). |
| 4 | `edl.py`, `edit_audio.py` | One edit list for sound and picture. Dead air is cut in whole beats (124 BPM, 30 ms before a kick) so the music never stumbles; 6 beats are added under the 3D scene from a music-only beat at 63.7 s. Sample-exact length. |
| 5 | `sfx.py` | New, synthesized sound design: warm whooshes, a rounder Scout chirp (1.1–1.9 kHz with body), marimba plucks in G on every landing in the dock scene, typing ticks, a click, a chime. |
| 6 | `scout-dock.html` | The 3D workflow scene (three.js, `seek(t)` page): furry Scout (shell-textured fur) hops on the beat across a macOS-style glass dock: Wispr Flow, Bolna, Maps → Treg → Ad Library, Reddit, Amazon.in → a computer-use window → Gemini, Bulbul, Instagram. Render with simcraft's `motion-graphics/scripts/render.mjs`. Tiles use neutral glyphs and the service names; official logo files can be dropped in. |
| 7 | `render_video.py` | Picture pass: directed camera (eased push-ins, arcs between posts, motion blur on fast moves), ORB-tracked highlights (haldi marker on news headlines, glowing underline on Reddit titles, spotlight), a lean-in on each transition, captions and the progress bar pasted back unmoved, and the 3D scene cut in. |

Voice chain: `highpass=f=75:p=2,equalizer=f=135:t=q:w=0.9:g=3.5,equalizer=f=330:t=q:w=1.3:g=-1.5,equalizer=f=3100:t=q:w=1.1:g=1.8,equalizer=f=7800:t=q:w=1:g=-2,deesser=i=0.45:m=0.5:f=0.5:s=o,acompressor=threshold=-26dB:ratio=3:attack=6:release=160:makeup=2.5:knee=5`, bed `volume=-2dB` then `sidechaincompress=threshold=0.025:ratio=2.2:attack=25:release=280` keyed by the voice. Master: two-pass `loudnorm` to −14 LUFS, −1 dBTP.

Paths in the scripts point at the working folders used for the first cut (`/home/claude/vid/...`); change them at the top of each file. Skills used: [simcraft](https://github.com/dotslashsimran/simcraft) `reverse-engineer-video` (shot and beat map), `clean-audio` (chain order), `motion-graphics` (render loop), `rough-cut` (cut rules: snap to sound, never inside a word).
