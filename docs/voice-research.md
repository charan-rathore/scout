# Voice research and adoption roadmap (2026-11-30)

This is a proposal, not a claim of implemented integrations or benchmark results. Existing Sarvam/browser/Wispr input and Rewind remain the baseline. Coordinate with VOICE-02, VOICE-03, VOICE-05, WEB-03 and PHONE-02 in plan.md.

| Source | Transferable idea | Scout experiment |
|---|---|---|
| [Wispr Canto-2](https://wisprflow.ai/canto-2) | Rare-term recognition and contextual vocabulary | Generate a small business glossary from confirmed profile and explicit corrections; user can add terms in Flow. No verified public weights or fine-tuning API. |
| [Bolna Syl](https://www.bolna.ai/syl) | Short utterances on calls | Evaluate confirmations, negations, amounts and restores in the existing phone channel if supported; API availability and cost unverified. |
| [How to Recognize New Words](https://arxiv.org/abs/2608.05759) | Context biasing vs speech LLMs | Compare glossary-assisted and baseline recognition; count false substitutions as well as correct terms. |
| [FD-VAD](https://arxiv.org/abs/2609.35791) and [HiThink Turn](https://arxiv.org/abs/2609.34096) | Semantic endpoints and selective interruption | Compare explicit send with silence-based send; measure premature submission and interruption recovery. Do not train a new model before the baseline. |
| [SquadStack streaming ASR benchmark](https://huggingface.co/datasets/Squadstack/conversational-streaming-asr-benchmark) | Realistic Hindi-English call evaluation | Check licence and suitability before use; separate word error from critical field accuracy and end-of-turn latency. |

## Product acceptance

Record consented representative business instructions across Hindi, English and Hinglish, including brand names, unknown names, negation, price bounds, preserve, restore, hesitation and self-correction. Keep recordings out of public git. Freeze human reference transcripts and intended operations before testing. Report provider and model versions, script normalization, critical-field exact match, false substitutions, premature turns, p50/p95 latency, and cost. Compare paired utterances; a 20-utterance pilot is not population evidence. Never infer approval or emotion from prosody. Explicitly confirm ambiguous consequential changes; no automatic action from acoustic similarity.

## Adoption loop

Wispr's [launch retrospective](https://www.producthunt.com/stories/go-with-the-flow) and [case studies](https://wisprflow.ai/case-studies) suggest showing a familiar task becoming easier and collecting real user stories. These are company/customer reports, not Scout outcomes. Make the first experience one spoken observation, real source inspection and a visible revision receipt. Show a shareable brief only after approval, with source and revision links; distinguish replay/live and hypotheses. Measure time to first useful finding, successful spoken revisions, active minutes vs equivalent typed workflow, repeat investigations and voluntary sharing. No fabricated savings or paid adoption claims.

Adjacent award reference: [Hero MotoCorp Dealer Creative Studio](https://ackodrive.com/awards/2026/best-use-of-ai-in-marketing-sales/) illustrates practical local-business creative delivery; it is a marketing award, not a hackathon winner. [SerpApi India hackathon](https://serpapi.github.io/serpapi-india-hackathon-2026/) and [Agora Bengaluru](https://buildwithagora.knotic.co/) are relevant winner-list leads, but detailed implementations were inaccessible during this review. Do not claim their architectures were inspected.
