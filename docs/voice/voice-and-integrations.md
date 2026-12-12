# Voice and integrations

This guide preserves the detailed operational explanation from the product README. See [voice research](../archive/voice-research.md) for proposed improvements and [the plan](../plan.md) for verified status.

## Wispr Flow

Focus the Scout research input, activate the installed Flow client on a supported device, dictate, and submit the text. Scout does not call a proprietary Wispr ASR API or fine-tune Canto. The real-device test is tracked separately as WEB-03.

## AI

Scout is AI-native and still starts with no keys. Each AI feature is served from the first tier that works:

| Tier | When | Serves |
|---|---|---|
| **Own key** | `SARVAM_API_KEY` is set | Saaras v4 speech to text, Bulbul speech, Sarvam-105B understanding, called directly |
| **Scout cloud** | no key, `SCOUT_AI_GATEWAY_URL` set | the same calls, forwarded to a hosted Scout API that holds the keys (rate-limited, audio not stored) |
| **Offline** | neither, or both unreachable | browser speech, the rule compiler, recorded replay data |

A badge next to the mic shows the live tier (*AI · Sarvam*, *AI · Scout cloud*, *Offline mode*). A failing tier is skipped for 30 seconds and the next one takes over, to support fallback during the demo. Server speech requires microphone capture support and a reachable provider; browser speech is tested in Chrome/Edge.

`docker compose up` points a keyless install at the hosted Scout cloud by default (the badge reads *AI · Scout cloud*; audio is sent there, rate-limited and not stored). To disable the hosted AI gateway, run `SCOUT_AI_GATEWAY_URL= docker compose up`; browser speech may still use its vendor's online service. Or use your own key: `SARVAM_API_KEY=… docker compose up --build`. How the cloud is run: [hosted-cloud.md](../operations/hosted-cloud.md).

## Voice

| | |
|---|---|
| **Speech in** | With AI available: Sarvam Saaras v4 on a recorded clip (stops when you stop speaking, live level meter; requires compatible microphone capture). Otherwise the browser's SpeechRecognition (Chrome/Edge) with live transcript. Hindi (`hi-IN`) or Indian English (`en-IN`) switch; optional *send when I stop*. |
| **Hindi understanding** | Devanagari is normalised before parsing: Hindi digits and number words (*पाँच सौ* = 500, *डेढ़ हज़ार* = 1500), *से कम* (under) vs *कम से कम* (at least), and the verb *दो* (give) is never read as the number two. Known gap: brand names in Devanagari are not transliterated yet. |
| **Speech out** | Sarvam audio when AI is available (Scout's final voice is Bulbul v4 Flash, `kavya_hi_conversational` with a bright birdish lift and per-language tuning for `hi-IN` and `en-IN`, alongside selectable presets in the voice dropdown; reel voice-overs stay on the adult Bulbul v3 voice), otherwise the device voice via speechSynthesis, pitched up where the device has one. It reads a short summary (counts, what was reused), speaks clarifying questions and options, and says out loud when data is recorded replay. Toggle off any time. |
| **When voice fails** | Blocked mic, nothing heard, offline, or an unsupported browser each show a plain message; typing and Wispr Flow still work. |
| **Privacy** | Scout stores no audio. With server speech the clip goes to Sarvam (directly, or through the Scout cloud, which does not keep it); with browser speech, Chrome streams audio to the browser vendor's speech service. |

## Phone

Scout can take a phone call: a Bolna voice agent (Sarvam speech, Sarvam-105B) talks to the caller and calls `POST /v1/phone/ask` mid-call. Sessions are signed per call, there is no public "create session" endpoint, and the call script is a dry run that refuses to dial between 22:00 and 08:00 IST. Setup and safety: [phone.md](phone.md).



## Verification boundaries

Browser speech mocks and recorded replay test the application flow, not human word error rate. Real Wispr interaction, phone calls and hosted rendering have separate gates. Do not enter private data or expose paid integrations without authorization and cost limits.
