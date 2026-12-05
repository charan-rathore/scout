# Scout agent context evaluation

The harness tests whether repository instructions improve a real change. The default registration replays VOICE-03 against a commit where the behavior is missing. Update the task, baseline, treatments, probes and rubric, then commit them before starting a new experiment. Keep private inputs out of the registration and the model prompts.

```sh
scout_benchmark_dir=$(mktemp -d)
python3 evals/agent-context/run.py prepare "$scout_benchmark_dir/runs" --registration <protocol-commit>
python3 evals/agent-context/run.py solve "$scout_benchmark_dir/runs" --jobs 3
python3 evals/agent-context/run.py score "$scout_benchmark_dir/runs" --jobs 3
python3 evals/agent-context/run.py judge "$scout_benchmark_dir/runs" --jobs 3
python3 evals/agent-context/report.py "$scout_benchmark_dir/runs" /path/to/report.html --review /path/to/access-review.json
```

Use Python 3.12+, `pnpm`, and a signed-in Codex CLI with access to the registered models. Prime the package cache with `pnpm install --frozen-lockfile`. Worker and judge calls use the signed-in model account. Run scoring with network access blocked because it executes compiler code produced by the trials.

Each worker starts in a fresh one-commit checkout with an identical executable tree. Global plugins, memory, network tools and user skill discovery entries are disabled for the comparison. The worker event stream remains in the private scratch directory. Review command inputs and outputs for supplemental document reads, erased information boundaries and external paths. Record `reviewed` with all audited sample IDs, `invalid` with any contaminated sample IDs, and `notes` with your audit basis. Add a `reads` map only to make evidence-backed corrections to detected document reads.

The judge receives the task, a diff limited to compiler code and tests, and compiled probe outputs. Inspect the report for both the frozen prune decision and its scope. A single compiler task can support a change to default agent context. Product specs, rollout runbooks and historical evidence have separate audiences and need separate evaluation before deletion.

The [first scorecard](results.json) records all nine runs. Medians were 9 full, 10 domain-only, and 3 minimal. The registered rule selected domain-only guidance for VOICE-03. Aggregate input tokens include tool output and cached input, so the smaller root does not establish a reduction in total usage.

The inventory classifies paragraphs, list items, table rows and examples with source ranges. The judgment bucket includes claims that lack a verified executable counterpart. Treat the generated classification as a triage pass and verify its cited code before removing prose.

Run `pnpm exec tsx --tsconfig tsconfig.json evals/agent-context/follow-up-probes.ts` when implementing VOICE-03 to verify that a negation applies only to the brand in its clause. This probe was added after the blind comparison and is outside the registered score.

The workflow draws on [Poteto’s pstack](https://github.com/cursor/plugins/tree/main/pstack), [Matt Pocock’s engineering skills](https://github.com/mattpocock/skills), [Addy Osmani’s production engineering skills](https://github.com/addyosmani/agent-skills), and [Meta RAM’s harness optimization](https://facebookresearch.github.io/RAM/blogs/self_improving_memory/).
