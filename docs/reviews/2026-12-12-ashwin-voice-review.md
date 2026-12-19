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

## Local verification, 13 December (VF-PLAY / VF-TRACE)

Run [the replay check](../../scripts/e2e-answer-audio.py) with the web app on 127.0.0.1 port 5273 and a replay API. Set CHROME_PATH if necessary. Browser recognition and audio are simulated. The first spoken search uses a real local HTTP handler. Each row is **one sample**, with a synthetic 100 ms playback delay.

| Chromium viewport | Result to TTS request before | After | Recognition end to answer playing after | Stop handler to local cleanup |
| --- | ---: | ---: | ---: | ---: |
| 390 × 844 | 1573 ms | 550 ms | 739 ms | 0.2 ms |
| 1440 × 900 | 1576 ms | 579 ms | 734 ms | 0.2 ms |

The 1200 ms answer delay overlapped a separate idle gate. Use 200 ms and retain the idle gate. The browser's playing event and synchronous stop cleanup cannot measure sound at the speaker. A cached result can skip intermediate steps.

Observe `window.addEventListener("scout:turn", e => console.table(e.detail))`. Group by tab-local turn and sequence. Each mark is the first occurrence in milliseconds since input start. Intent marks local routing, research includes API work, evidence marks first observed data and result marks completion. Acknowledgment and answer have separate marks. Missing stages stay absent. No persistent store or content logging. Offline Vosk and provider-internal timings remain unmeasured.

## Acceptance tests

- Duplicate final and out-of-order events lead to one logical operation; old revision results never overwrite the current turn.
- Cancel during permission, STT, research, TTS and playback; no stale speech or unintended action.
- Provider timeout or partial failure produces a useful, labelled fallback and clears busy state.
- Multi-fact input does not trigger redundant questions; ambiguous price/quantity is confirmed; creative and spoken output preserve confirmed values.
- Capture actual end-of-turn to first audio and interruption-to-stop distributions; compare like-for-like, not source-code defaults.

## Source pointers

- Ashwin: [audio.ts](https://github.com/soumikbaksi18/Ashwin/blob/ef85fcc/frontend/src/lib/audio.ts), [agent.py](https://github.com/soumikbaksi18/Ashwin/blob/ef85fcc/backend/app/services/agent.py), [intake.py](https://github.com/soumikbaksi18/Ashwin/blob/ef85fcc/backend/app/services/intake.py), [interpret.py](https://github.com/soumikbaksi18/Ashwin/blob/ef85fcc/backend/app/services/interpret.py), [sarvam.py](https://github.com/soumikbaksi18/Ashwin/blob/ef85fcc/backend/app/services/sarvam.py).
- Scout: [live-listen](../../apps/web/src/lib/live-listen.ts), [voice-session](../../apps/web/src/lib/voice-session.ts), [voice](../../apps/web/src/lib/voice.ts), [speech queue](../../apps/web/src/lib/speech-queue.ts), [relay](../../apps/api/src/listen-relay.ts), [persona](../product/scout-persona.md), [voice memory](../architecture/voice-memory-and-agency.md).
