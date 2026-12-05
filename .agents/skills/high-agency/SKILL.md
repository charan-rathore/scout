---
name: high-agency
description: Use for Scout engineering changes that need impact analysis, regression evidence, or an audit of agent instructions.
---

Map the affected contracts, callers and state before choosing a change. Use Poteto's `how` skill for unfamiliar paths when installed. Define a failing black-box example at the nearest stable seam, following Matt Pocock's `tdd` workflow. For critical changes, test the likeliest failure and use Addy Osmani's `doubt-driven-development` skill when available.

Turn recurring failures into executable checks before adding instructions. For an instruction or memory change, freeze the baseline and scoring rule, run the [blinded ablation](../../../evals/agent-context/README.md), then record the observed result in the living plan. Keep guidance only where the evidence supports it. This follows Meta RAM's evaluate-before-retaining loop.
