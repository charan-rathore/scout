# Research notes: what Scout borrows, and from where (RES-01)

Scout does three hard things: it **reuses research when you change your mind** (Rewind), it **pays per external call** (Treg), and it **keeps every claim tied to its source** (evidence). Each one has decades of computer-science work behind it. This page lists the work we drew on, what each source actually says, what Scout already does, and what we should do next. Backlog IDs refer to plan.md §8.

Last reviewed: 2026-11-29. Paraphrased throughout; follow the links for the originals.

## 1. Rewind is a small build system

| Source | The idea | In Scout today | Next |
|---|---|---|---|
| Mokhov, Mitchell, Peyton Jones, *Build Systems à la Carte*, ICFP 2018; expanded in JFP 2020 ([paper](https://www.microsoft.com/en-us/research/uploads/prod/2018/03/build-systems-a-la-carte.pdf), [JFP](https://doi.org/10.1017/S0956796820000088)) | A build system is split into a **scheduler** (what order) and a **rebuilder** (whether to redo a task). The paper sorts real systems by static or dynamic dependencies, early cutoff and what they persist between builds. | Static dependencies: `TASK_DEPENDENCIES` maps each scope field to the tasks it invalidates; `taskCacheKey` is the rebuilder's "verifying trace". | **Early cutoff** (REW-EC, proposed): if a rerun task returns the same normalised evidence hash as before, mark its downstream synthesis as reused instead of redoing it. |
| Hammer, Khoo, Hicks, Foster, *Adapton: Composable, Demand-Driven Incremental Computation*, PLDI 2014 ([paper](https://people.mpi-sws.org/~hammer/adapton-pldi2014.pdf)) | Recompute only what an **observer demands**, and keep inner computations reusable outside the context that first produced them. | Every task in the plan runs when a revision is made, whether or not anyone looks at its section. | **Demand-driven tasks** (proposed): price checks run only when the brief or the price card is opened. That saves paid calls on revisions the user never exports. |
| Salsa, the incremental engine inside rust-analyzer ([durability post](https://rust-analyzer.github.io/blog/2023/07/24/durable-incrementality.html), [overview](https://docs.rs/crate/salsa/0.26.1/source/book/src/overview.md)) | Red–green revalidation against one global revision counter, plus early cutoff and **durability**: inputs that rarely change are checked less often. | `research_cache` uses one TTL for everything. | **Per-endpoint durability**: marketplace prices short TTL, ad-library results medium, Reddit threads long. One table in `packages/research`. |

Why this matters for the demo: the claim "a spoken revision made 2 calls where starting over makes 3" is exactly the rebuilder doing its job. Early cutoff and demand-driven tasks are how that ratio improves without cutting what the user sees.

## 2. Evidence is provenance

| Source | The idea | In Scout today | Next |
|---|---|---|---|
| Cheney, Chiticariu, Tan, *Provenance in Databases: Why, How, and Where*, Foundations and Trends in Databases, 2009 ([PDF](https://homepages.inf.ed.ac.uk/jcheney/publications/provdbsurvey.pdf)) | Three questions about an output: *where* it was copied from, *why* it is there (which inputs witness it) and *how* it was derived. | **Where-provenance** is complete: each finding keeps URL, provider, call id, retrieval time and live vs replay. | **Why-provenance in the brief**: every sentence in the export lists the evidence ids that support it, the smallest set that does. A sentence with no witnesses is labelled *hypothesis*, which matches our four evidence kinds. |

## 3. Paying for calls: caching and what Treg is

**Treg.** An open-source gateway from Superdesign that puts thousands of paid data endpoints behind one token. You call `/call/<endpoint-id>`, the price is shown before the call, and billing is per call, result or success at the provider's own rate with no markup ([AI Agent Index](https://theaiagentindex.com/agents/treg-to), [mcpservers.org](https://mcpservers.org/servers/treg-mcp)). Bring-your-own-key calls are not metered. When several providers can do the same job, Treg shows them side by side with success rate, speed and price. It does not quietly choose one or fail over to another ([EveryDev](https://www.everydev.ai/tools/treg/llms.txt)). A third-party code tour describes a FastAPI service with CLI and MCP front doors, a `/call` router, and provider secrets encrypted with Fernet ([PyShine](https://pyshine.com/Treg-OpenRouter-For-Agent-Tools/)). We have not checked that tour against the repository ourselves. The hosted service is in early access and has no uptime SLA ([AI Agent Index](https://theaiagentindex.com/agents/treg-to)).

What that means for Scout:
- **Pick providers ourselves and record the choice.** Treg won't fail over silently, so Scout's executor owns retries and fallbacks and records which endpoint answered. That is already true: endpoint ids live in config, and each evidence row stores the provider and call id.
- **Use Treg's numbers for receipts.** `X-Treg-Cost-Micro` and `X-Treg-Call-Id` feed the run receipt. The one live call measured so far cost $0.0019.
- **Plan for no SLA.** Replay mode and the response cache are the demo's insurance. Keep them labelled.

**Caching.** GPTCache ([NLP-OSS 2023](https://aclanthology.org/2023.nlposs-1.24.pdf)) and *GPT Semantic Cache* ([arXiv 2411.05276](https://arxiv.org/abs/2411.05276)) reuse answers for queries that *mean* the same thing by comparing embeddings. The second paper reports hit rates of about 62–69% on repetitive chatbot queries. It also names its own limits: one similarity threshold doesn't fit every use, and TTL is a poor freshness rule for data that changes fast. Scout's cache is deliberately **exact-key** (`taskCacheKey`), because a "similar" ad search for a different price band is a wrong answer, not a cheaper one. Our cheaper version is **canonicalisation before the key**: lower-case, sort brand lists, round price bands. That gets most of the hits with none of the false matches.

## 4. Deep-research agents, and where Scout differs

Surveys ([Huang et al., arXiv 2506.18096](https://arxiv.org/abs/2506.18096); [Zhang et al., arXiv 2508.12752](https://arxiv.org/abs/2508.12752)) describe a common pipeline: plan, develop questions, explore the web, write the report. Scout maps onto it as compiler → plan → executor → synthesis. Scout makes three choices that these systems usually don't:

1. **Bounded by default.** Every run has a call cap, a cost cap and a timeout, and the user can lower them. Open-ended agents spend until they feel done.
2. **Revision-aware.** A follow-up is compiled into a typed change to scope, not a new chat turn. That is what makes reuse (section 1) possible at all.
3. **Small, auditable tool set.** Three Treg endpoints, chosen ahead of time, instead of an agent browsing freely. Less coverage, but every number can be traced.

## 5. Safety: fetched text is data, not instructions

Greshake, Abdelnabi et al., *Not What You've Signed Up For*, AISec @ CCS 2023 ([arXiv 2302.12173](https://arxiv.org/abs/2302.12173)), shows that once a model reads retrieved content, an attacker can plant instructions in that content. Retrieval blurs the line between data and instructions. Scout reads ad copy and Reddit posts written by strangers. Today synthesis is rule-based, so planted text can't steer it. LLM-01 adds a model, which changes that. **EV-04** must land before LLM-01 is switched on for live data: an eval with injected instructions in fixtures that fails if any of them reach the plan or the brief.

## Proposed backlog from this review

| ID | Item | Source |
|---|---|---|
| REW-EC | Early cutoff on identical evidence hashes | Build Systems à la Carte; Salsa |
| REW-DD | Demand-driven tasks (run on open or export) | Adapton |
| RES-TTL | Per-endpoint durability (TTL table) | Salsa durability |
| EVD-WHY | Why-provenance: witnesses per brief sentence | Cheney et al. |
| RES-CANON | Canonicalise queries before the cache key | GPTCache / semantic-cache limits |
| EV-04 | Prompt-injection eval (already in §8, now a gate for LLM-01) | Greshake et al. |
