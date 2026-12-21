---
trigger: always_on
description: pstack per-role model choices (overrides skill defaults)
---
# pstack model configuration. One line per role. Delete a line to fall back to the skill default.
# `inherit-parent` or `auto` as a value: the role runs on the parent chat model (omit Task `model` and spawn `generalPurpose`). Alias entries in a panel list still count toward its fan-out.
# When running in T3 Code, run `claude-opus-5-5-*` roles via `delegate_task` on a `claudeAgent` provider with `model: "claude-opus-5-5"` and `options.effort` set to the slug's effort token (`high` or `medium`).
# defaults: 3
# budget: medium (high)
feature, refactoring: claude-opus-5-5-high
bug-fix: claude-opus-5-5-high
perf-issue: claude-opus-5-5-high
hillclimb: claude-opus-5-5-high
judgment and prose: claude-opus-5-5-high
arena runners: gemini-4-neon-high, gemini-4-carbon-medium, gemini-helium-medium
arena cross-judge pool: claude-opus-5-5-medium, gemini-4-neon-high
swarm workers: claude-opus-5-5-high
interrogate reviewers: gemini-4-neon-high, gemini-4-carbon-medium, gemini-helium-medium
