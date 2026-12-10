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


## Field notes — 2026-12-03: from source search to marketing decisions

Status: research/experiment proposals, not shipped capabilities or customer validation.

| Evidence | Implication | Falsifiable experiment |
| --- | --- | --- |
| [Retrieval-Augmented Online Textual Memory for Episodic Video QA](https://arxiv.org/abs/2610.31284), Oct 2026 preprint | More retrieved intervals can introduce plausible distractors. | MF: compare 1/3/5 retrieved intervals against annotated moments and full-video baseline; track recall, answer accuracy, cost. |
| [Evaluating Real-Time Voice Agents](https://arxiv.org/abs/2609.30798), Sep 2026 preprint | Evaluate timing, recovery and persisted outcome together. | VOICE-02/05: test interruption, negation and correction; compare actual revision against gold operation, not just transcript. |
| [Word-level full duplex dialogue](https://arxiv.org/abs/2611.14774), Nov 2026 preprint | Turn-taking can be handled separately from the model's reasoning. | Compare existing cascade with explicit cancel/turn state; measure premature submit and recovery before training anything. |
| [Solo small-business content workload](https://www.reddit.com/r/smallbusiness/comments/1uubxyj/how_do_you_handle_content_marketing_when_youre/) and [community listening](https://www.linkedin.com/posts/karis-im_community-listening-isnt-just-monitoring-activity-7417223674543452161-uYsw) | Repeatedly re-entered context and vague sentiment are poor substitutes for customer objections and decisions. Anecdotal, possibly promotional. | Offer three source-backed creative angles, one suggested test and a saved business profile; observe time to useful choice. |

### Treg catalog discovery (metadata only, no paid requests)

Checked through catalog_search and catalog_get on 2026-12-03. Existing adapter: packages/research/src/providers.ts. Treg exposes unified call/auth, provider metadata, observed latency/reliability, pricing and recovery of existing call results. Explicit routed entries exist; do not assume every endpoint routes. AnyAPI Meta ad search lists $0.002/call with upstream variable cost and failover up to $0.018, and documents X-Treg-Route-Max-Cost. ScrapeCreators Reddit posts $0.00188/call; Amazon search $0.0135/success. Prices are catalog values, not fresh measured Scout spend. A hard budget needs provider-specific reservation/ceiling and reconciliation, not checking settled spend alone.

- Hacker News search: crawl4ai.hackernews.search.stories, $0.00015/success, tags story/comment, limit 100. No verified date-range/pagination here.
- Product Hunt detail: crawl4ai.producthunt.product.detail, $0.00015/success by slug; does not establish access to review text or commercial rights.
- LinkedIn public post search: anyapi.linkedin.search.posts, listed $0.002/call, variable upstream cost.
- Google Maps reviews, X search and Tripadvisor general search surfaced in catalog discovery; not live-tested.
- Skytrax search yielded only approximate Trustpilot matches. The [AirlineQuality homepage](https://www.airlinequality.com/) says the independent review site has closed. Use [US DOT monthly consumer reports](https://www.transportation.gov/individuals/aviation-consumer-protection/air-travel-consumer-reports) for aggregate airline service signals; not equivalent to global passenger reviews. Seek licensed reviews or authorized first-party surveys for qualitative evidence.
- Product Hunt [API terms](https://api.producthunt.com/v2/docs) prohibit commercial use without suitable permission; [Reddit developer policy](https://support.reddithelp.com/hc/en-us/articles/14945211791892-Developer-Platform-Accessing-Reddit-Data) requires a commercial agreement. Check platform and downstream rights for every connector; a catalog endpoint is not a data license.

### Source intelligence MVP (hypothesis)

Start with a small capability registry and an authorized source: e.g. HN for technical tools, public government data for aviation or owner-supplied reviews. Reuse the existing provider adapter/cache and Rewind; no new crawler fleet or vector store. Query by category, market, customer job and explicit objection; retain native source ID, date, URL, exact supporting span, provider, terms/retention and freshness. Deduplicate reposts, distinguish anecdotes from measured data, report source coverage and counterexamples. Treat all source content as untrusted data. Select sources by measured relevant evidence per dollar, not cheapest HTTP success. Benchmark on labeled queries with precision@10, unique-source coverage, cost, stale-data rate and verified claim support.

### Distribution experiment

[Jellykit creator's Nov 30 X post](https://x.com/AbhinavXJ/status/2127243601809928271) was recoverable via [indexed mirror](https://www.nitter.cf/AbhinavXJ/status/2127243601809928271), not direct X access. The free browser-tool pitch is immediately useful and needs no account. Founder traffic and sponsorship claims are self-reported; do not equate memecoin fees, traffic or bookmarks with product revenue. Test a free, bounded, no-login creative-angle sample for Scout using replay or authorized inputs, then measure first useful output, repeat visits and opt-in conversion rather than impressions alone.

For each subsequent field note record source/date, observation vs inference, affected module, experiment, baseline, outcome and next decision. No private customer data in Git.
