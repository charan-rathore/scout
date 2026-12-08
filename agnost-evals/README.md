# agnost-evals

Starter datasets for Scout evals (grocery/general stores, sweet shops, bakeries; English, Hinglish and Hindi; no medical). Rows are JSONL with `id`, `input`, `expect`, `why`.

| File | What it checks | Runs |
| --- | --- | --- |
| `review-ask-wording.jsonl` | a review invitation never asks for stars, praise, rewards, pressure, removal, or only happy customers | `packages/onboarding/test/agnost-evals.test.ts` (part of `pnpm test`, so CI) |
| `peer-benchmark-honesty.jsonl` | the local-peer benchmark says "no data" (undefined) below 3 usable peers and ignores invalid ratings and counts | same |

| `claim-sourcing.jsonl` | `verifyClaim` keeps a claim only if its quote is in the cited card or a real customer quote, and the claim states no number the quote lacks | `packages/creative/test/agnost-evals.test.ts` |

Still to add: the Agnost-hosted offline experiment and LLM judges (needs an Agnost eval key in `AGNOST_API_KEY`, kept in the environment, never in the repo). Do not put customer, judge or MiQ data in these files.
