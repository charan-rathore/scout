# Voice regression on production, and what X shows (2026-12-11)

## Voice: spoken by Sarvam, mixed with street noise, heard back by Sarvam (scout-cloud.vercel.app)

Run from inside the production page (the cloud workspace may not reach the site). Noise: pink noise with a slow
"market" swell, at about half the voice's peak and at the voice's full peak.

| Asked (as said) | Heard, loudest noise | Verdict |
|---|---|---|
| Meri mithai ki dukaan hai, Ajanta Sweets, Civil Lines, Bareilly | मेरी मिठाई की दुकान है, Ajanta Sweets, Civil Lines, बरेली। | right; names stay Latin, place in Devanagari |
| Is hafte main kya promote karun? Diwali ke baad sale kam hai | इस हफ़्ते मैं क्या promote करूँ? दिवाली के बाद sale कम है। | right |
| Google Maps ka link kaise milega? | Google Maps का link कैसे मिलेगा? | right; routes to the Maps help |
| मेरी किराना की दुकान है, गुप्ता जनरल स्टोर, लाल बाग़, लखनऊ | मेरी किराना की दुकान है, Gupta General Store, Lal Bagh, Lucknow. | right |
| पास वाली दुकान कौन से ads चला रही है? | (same, half-peak noise) | right |
| My bakery is Theobroma, Colaba, Mumbai. Who runs ads near my shop? | My degree is Theobroma Colaba, Mumbai. Orders at my shop. | **wrong intent** even clean ("My daughter… Aaj Neham") |
| What do my customers complain about the most? | (same) | right |
| Post this reel on my Instagram | (same) | right |

Findings: Hindi and Hinglish survive noise as loud as the voice. Indian English loses intent words ("bakery", "ads")
even clean. Fix shipped: the realtime relay sends keyterms (saaras:v4). Not yet: keyterms on the batch transcribe call.

## X, searched with the owner's account

- Kirana voice agents are crowded and all do operations: KiranaCrew (Gnani), DukaanVaani (Gemini hackathon), Kirana
  Saarthi (WhatsApp storefront), InPrime's agents (126,000+ calls), Paytm "Aaj kitna aaya?". None reads the street or
  makes the marketing. That's Scout's lane, and the pitch should say it in one line.
- Voice-AI news this week: AWS Transcribe Turbo preview, a full-duplex Qwen voice model. Nothing better than Sarvam for
  Hinglish turned up.

## Sarvam's Kivi and Wispr alternatives

- Kivi is Sarvam's desktop dictation app (Mac, HP PCs) on the same realtime model. Like Wispr Flow it pastes text into
  the focused app at the end; no feed a web page can read. Scout uses the engine directly instead (`/v1/ai/listen`).
- Open-source Wispr alternatives (OpenWhispr, FreeFlow, FluidVoice, Handy) are desktop apps too. Same limit.
