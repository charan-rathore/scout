# Next tracks: live interpreting for sellers, and Rewind as "GitHub for what you said"

Written 2026-11-30 after the owner's brief. Specs for Codex/ChatGPT to build; each section ends in backlog items (plan.md §8).

## 1. Speak your language, they hear theirs (LANG-01…04)

**What we learned from Cicada** (github.com/wquguru/cicada, Apache-2.0, Swift):
- It is a macOS menu-bar app that captures system audio directly, so no bot joins the call.
- Speech recognition runs on the device.
- To answer, you hold a key and speak. The translated voice goes back into the meeting through the BlackHole 2ch virtual microphone, which it installs with one click.
- Push-to-talk is the right right-hand-Option key, or a ⌃/⌘ combination you set yourself.
- It keeps no server of its own and does no analytics; records stay on the Mac.

**Our version for Indian sellers.** A kirana supplier in Tamil Nadu, a buyer in Delhi, an exporter talking to a client in Tokyo. The seller speaks Hindi or Hinglish; the other side hears Tamil, English or Japanese, and the reverse.

- **Pieces we can use today:**
  - **Sarvam Saaras v3:** speech-to-text across 22 Indian languages plus English, auto-detects the language, handles code-mixing, streams over WebSocket. A realtime variant (`saaras:v3-realtime`) is in beta.
  - **Sarvam translation:** Mayura and Sarvam-Translate cover the 22 languages.
  - **Bulbul v3:** Indian-language TTS with 30+ voices.
  - **Bolna:** an orchestration layer that can pick a different model per call, and it already supports Sarvam's saaras:v3 and bulbul:v3. Bolna says OpenAI Realtime beat competing models on Hindi, Tamil and Telugu in its July 2026 tests. Its per-minute pricing has been reported at ₹7 a minute, falling to ₹3 at volume.
- **Honest limits:**
  - A web page cannot capture another app's audio or install a virtual microphone. Live interpreting inside Zoom needs a desktop helper (Tauri, BlackHole-style routing), so it is a separate app, not a landing-page widget.
  - Machine interpretation misses nuance. Prices and contract terms must be confirmed in writing.

**Backlog**
- **LANG-01:** `POST /v1/translate-speech` (audio chunk in, text and TTS audio out). Sarvam STT → translate → Bulbul TTS. Audio stays in memory only. Stub-tested.
- **LANG-02:** Web "talk mode". Hold a key, speak, and the other person's language plays back. Both sides' captions show, with the source language marked.
- **LANG-03:** Bolna phone bridge for sellers without a laptop. They call a number, speak their language, and the buyer hears theirs. Consent prompt at the start of every call.
- **LANG-04:** Desktop helper spike (Tauri): menu-bar item ("Scout is listening"), global push-to-talk, virtual-mic routing. Study Cicada's approach (Apache-2.0).

## 2. Rewind as "GitHub for what you said" (RW-GIT-01…05)

Every spoken instruction is already a commit: an immutable revision with a parent, a diff of what changed (retained, refreshed, added, set aside) and a receipt. The missing part is making that visible and useful for marketing.

| Git idea | Scout, by voice | Why a seller cares |
|---|---|---|
| commit | each thing you said becomes a revision, with the exact words as its message | you never lose a line of thinking |
| diff | "what changed since Monday": evidence added and removed, plus the reason | brief your agency in one screen |
| blame | for any line in the brief, which sentence you said produced it | defend a decision with its source |
| branch | "try this for the Diwali audience" forks without touching the main line | test two creative angles side by side |
| merge | keep the customer research from branch A and the ads from branch B | combine without redoing paid searches |
| tag | "v-final for the shoot" marks a revision | share a stable link with the team |
| revert | "go back to before the price cap" restores for free | undo with confidence |

**Backlog**
- **RW-GIT-01:** blame. Each brief sentence carries `revisionId` and `utterance`, and the UI shows "said at 0:42" on hover. This depends on EVD-WHY, which already links sentences to the evidence behind them.
- **RW-GIT-02:** timeline view. Revisions drawn as a vertical graph (the landing's revision tape, made real), with the spoken line as each node's label.
- **RW-GIT-03:** branch and merge in the engine. Fork a revision into a named branch, and merge per task kind. A merge must not re-run tasks whose cache key is unchanged (tests on both stores).
- **RW-GIT-04:** compare. A side-by-side of two revisions' briefs, with evidence diffs.
- **RW-GIT-05:** tags and shareable read-only links.

## 3. What the best product pages do that we should keep doing

- **Put one idea on the screen at a time.** A teardown of Linear argues that its strength is what it leaves out, and that the glow imitators copy is just atmosphere. Our version: each band says one thing (searches saved, tabs → sentence, receipts).
- **Make the product the hero.** Linear puts a two-line value proposition with the product interface directly beneath it. We do this with the peek window; keep it real, with real numbers and labelled replay.
- **Let the product do the work.** Linear rebuilt its homepage around live widgets that bring each step of its workflow to life. Our equivalents are the live board, the revision tape and the tabs machine. Every motion must show product behaviour, not decoration.
- **Keep icons as punctuation.** On Linear, icons live inside screenshots doing real UI work, and the copy still sells with the screenshots covered.
