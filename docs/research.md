# Research behind Scout’s scale and evidence choices

Scout has two kinds of reuse. Rewind preserves evidence for an immutable revision when a user changes their ask. The provider response cache can avoid paying for a fresh request for the same canonical inputs. Their validity checks are different. A saved revision should reopen with its original sources and timestamps. A new marketplace search needs a price response within the configured freshness policy.

## Dependency tracking before early cutoff

`packages/rewind/src/scope.ts` projects the normalized scope into each task's cache key. The provider query and the code that normalizes its results must agree with this projection. If an input can change the request or the evidence generated, changing it should invalidate the appropriate task. RES-CANON found a concrete example in the angle used by marketplace searches. A request/key regression should accompany provider changes. [Heydon, Levin and Yu, *Caching Function Calls Using Precise Dependencies*, PLDI 2000](https://doi.org/10.1145/349299.349341)

For REW-EC, evaluate result-level early cutoff only after this invariant is covered. A refreshed provider call can return the same inputs to deterministic synthesis. Compute the comparison from exactly what a derived computation reads, such as the scope angles, applicable evidence, matched topics and price-join facts. Version the projection when derivation rules change. Carry the current evidence IDs into the receipt each time, even if the summary computation can be reused. Compare the candidate against full recomputation across changes to price cap, scope angle, applicability, returned listings, evidence order and source URLs. [Mokhov, Mitchell and Peyton Jones, *Build Systems à la Carte*, ICFP 2018](https://www.microsoft.com/en-us/research/publication/build-systems-la-carte/)

For a larger corpus, demand-driven work is worth testing on an explicitly optional task. A price check requested in the user’s ask should still run immediately. For an optional price section, compare eager execution with execution when the user opens the section or requests a brief. Measure provider calls saved and additional wait at the point of use. This can use the existing task plan and budget before considering a separate scheduler. [Hammer et al., *Adapton*, PLDI 2014](https://matthewhammer.org/adapton/)

## Evidence that supports the claim

A receipt shows where a finding came from. The claim’s evidence basis should also show why it was derived. `packages/research/src/synthesis.ts` already returns evidence IDs, and `packages/exports/src/index.ts` turns them into citations. For EVD-WHY, test that a claim such as “four of six posts” can be recomputed from its cited corpus, including denominator evidence, and that a price copied from a listing names both the ad and that listing. Keep observations, inferred counts and experiments distinguishable in the same exported brief. [Buneman, Khanna and Tan, *Why and Where*, ICDT 2001](https://homepages.inf.ed.ac.uk/opb/papers/ICDT2001.pdf)

## Media Fingerprint and voice evaluation

The offline worker in `workers/media/scout_media` has a separate purpose from voice command input. It indexes authorized source media so a user can inspect the relevant moment. WhisperX combines voice-activity segmentation with forced alignment to obtain word timestamps. Start with MF-02’s authorized clip and annotate reference timestamps before running the worker. Report timestamp error and misses separately from intent accuracy, CPU time and media retrieval quality. Keep the media itself outside the repository. [Bain et al., *WhisperX*, Interspeech 2023](https://doi.org/10.21437/Interspeech.2023-78)

## Measurements before a larger rollout

- **Replay baseline.** Use `pnpm demo:replay` for the current deterministic scenario. Extend it with repeated, revised and independent tasks and report provider calls, cache hits, time to first evidence and time to completed brief. Clearly label fixture data.
- **Correctness control.** Compare a cached incremental run with the same normalized scope recomputed from the same fixed inputs. Require scope, evidence membership and per-claim provenance parity. Exercise cancellation and failed tasks separately.
- **Controlled live evaluation.** With a fixed provider budget and consented inputs, track response age, genuine provider calls, latency percentiles and terminal state. Compare against the replay baseline separately.
- **Customer evaluation.** Time the first investigation, spoken correction and opening a source receipt. Record where the participant needs help and whether Scout heard the price, category and constraints correctly. Keep original recordings out of the repository.
