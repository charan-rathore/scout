# Feature map: runtime verification

This map names user-visible journeys and the reusable checks for them. A listed check is not evidence of a passing run. Use a disposable replay project, never the public demo or real customer data.

| Feature | User-visible acceptance | Existing driver / proposed coverage |
| --- | --- | --- |
| Landing and workspace | Desktop and mobile open the app, complete a replay investigation, and show labelled results without page errors. | `scripts/e2e-vercel.py` (existing CI) |
| Voice investigation | Hindi and English scripted speech reach the compiler; the reply uses the chosen language and identifies replay data. | `scripts/e2e-voice.py` (proposed Compose CI gate) |
| Change mind / restore | Revision history advances; retained research remains; restoring creates a new revision. | `scripts/e2e-voice.py`, rewind tests |
| Microphone failure | Permission denial and unsupported speech expose useful feedback; typing still works. | `scripts/e2e-voice.py` |
| Cancel / stale response | An old run or reply cannot replace newer intent. | Rewind and speech-playback tests; future browser scenario |
| Evidence and privacy | Sources are real and scoped, replay is distinct from live; no cross-project read or write. | Research and API tests; deployed authenticated A/B isolation remains separate |
| Storyboard and publish | Images/render use the chosen revision; publishing requires explicit action. | API tests; future browser scenario |

Run existing keyless Compose and browser checks using the commands in [verification.md](../operations/verification.md). The scripted speech driver substitutes browser recognition and synthesis. It cannot establish physical microphone, live speech-provider, recognition accuracy, real billing, or production authorization correctness.

For a defect, keep the smallest meaningful failing reproducer, verify the fix, and attach CI output and screenshots from the same commit. Do not weaken assertions merely to obtain green CI.
