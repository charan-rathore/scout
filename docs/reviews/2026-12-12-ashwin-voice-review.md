# Ashwin comparison: voice, responsiveness and repository presentation

Source-only review, 12 December 2026; Scout baseline [5db1e6b](https://github.com/charan-rathore/scout/commit/5db1e6baf4bc5334b05862db2dce730c40884767). Reference: [Ashwin at ef85fcc](https://github.com/soumikbaksi18/Ashwin/tree/ef85fcc). No live audio, performance or hardware testing in this review; no claim of relative measured speed. Adopt principles, not third-party code (licence not established here).

## What is already different

| Layer | Ashwin (observed source) | Scout (observed source) | Decision |
| --- | --- | --- | --- |
| Capture | 16 kHz mono WAV, MediaRecorder, acoustic VAD defaults to 1.5 s silence and 25 s max | AudioWorklet PCM relay with 16 kHz, Sarvam realtime codemix, 900 ms provider silence; browser and rolling fallback | Keep Scout cascade; measure actual hosted capability and end-to-end turn completion |
| Transport | Whole-turn upload, NDJSON messages before audio; dashboard polls | WebSocket speech relay; streaming/replay research and separate speech path | Keep transports; standardize ordered lifecycle events, do not migrate to polling |
| Turn ownership | Two explicit speaker controls, per-session asyncio lock | Session epoch guard, speech generation guard, typed operations, Rewind | Keep ownership, test cancellation and old callbacks at every stage |
| Speech | Mic closed during playback; chunked parallel synthesis waits for joined WAV | Speech queue, prefetch and watchdog; tuned Kavya persona | Preserve persona; benchmark first-sentence playback and optional subsequent-chunk prefetch |
| Intake | Multi-field extraction, deterministic read-back, explicit unclear state | Profile and memory plus typed intent | Extract once, ask only what changes the decision; confirm critical values |
| Translation | Masks up to 10 spans, then segment fallback | Structured scope, claims, evidence and typed corrections | Prefer typed facts plus validation over brittle masks |

## Proposed follow-up (coordinate with VF-AUDIT and existing voice PRs)

1. Instrument a single turn ID across microphone permission, capture, end-of-turn, STT final, intent, first verified evidence, TTS request, first playback and stop. Record monotonic durations locally or sanitized traces; no raw audio, transcripts or coordinates in metrics. Report p50/p95, provider calls and failures separately by mode and device.
2. Compare real speech paths on authorized test devices (Android Chrome, iOS Safari, desktop), including deployed relay unavailable, browser fallback, Hindi/Hinglish names and fillers, noise, denied permissions and reconnect. No provider calls without approval. A 900 ms provider setting is not a measured latency or a guarantee of semantic completion.
3. Frontend owns microphone lifecycle, immediate acknowledgment, captions, playback and accessible UI. API owns authorization, typed state transitions, budgets, evidence and durable approvals. Tie each reply to turn ID + workspace + revision. Verify stale events cannot play audio, update UI or dispatch actions.
4. Release a short verified answer first. Stream actual evidence progress; do not speak every event. If chunking TTS, preserve sentence order, cap concurrency, cancel on interruption, and never cache owner-private speech across tenants. Compare against current prefetch before adding a new pipeline.
5. Separate owner-stated facts from inferred facts. Example: “40 kurtis, ₹1,200, weekend” yields quantity, price and deadline; ask about the one decision-critical missing detail. Preserve values in translation, speech and creative output using typed facts, exact amount/unit validation, and explicit confirmation before side effects. Do not use uncalibrated confidence as a probability.
6. Companion motion follows real states: permission requested, listening (measured energy), thinking (actual stage), speaking (playback), interruption, uncertainty and completion. Keep the chosen Kavya voice, honor mute/reduced motion, and never reopen a microphone after cancel or route change. Use short context-aware utterances rather than repeated filler. Typed queries stay quiet by default.

## Acceptance tests

- Duplicate final and out-of-order events lead to one logical operation; old revision results never overwrite the current turn.
- Cancel during permission, STT, research, TTS and playback; no stale speech or unintended action.
- Provider timeout or partial failure produces a useful, labelled fallback and clears busy state.
- Multi-fact input does not trigger redundant questions; ambiguous price/quantity is confirmed; creative and spoken output preserve confirmed values.
- Capture actual end-of-turn to first audio and interruption-to-stop distributions; compare like-for-like, not source-code defaults.

## Source pointers

- Ashwin: [audio.ts](https://github.com/soumikbaksi18/Ashwin/blob/ef85fcc/frontend/src/lib/audio.ts), [agent.py](https://github.com/soumikbaksi18/Ashwin/blob/ef85fcc/backend/app/services/agent.py), [intake.py](https://github.com/soumikbaksi18/Ashwin/blob/ef85fcc/backend/app/services/intake.py), [interpret.py](https://github.com/soumikbaksi18/Ashwin/blob/ef85fcc/backend/app/services/interpret.py), [sarvam.py](https://github.com/soumikbaksi18/Ashwin/blob/ef85fcc/backend/app/services/sarvam.py).
- Scout: [live-listen](../../apps/web/src/lib/live-listen.ts), [voice-session](../../apps/web/src/lib/voice-session.ts), [voice](../../apps/web/src/lib/voice.ts), [speech queue](../../apps/web/src/lib/speech-queue.ts), [relay](../../apps/api/src/listen-relay.ts), [persona](../product/scout-persona.md), [voice memory](../architecture/voice-memory-and-agency.md).

No production code, settings, dependencies or deployment changes in this documentation pass. Existing root paths remain stable.
