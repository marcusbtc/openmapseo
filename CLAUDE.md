@AGENTS.md

## Pull requests go into dev, not main

Start from `origin/dev` and open every pull request into `dev`. About 20 of them go to `main` in one pull request, so GitHub runs the checks once and the site deploys once. Only that batch and an urgent fix the owner asked for go into `main`. The steps are under "Many pull requests, one merge to main" in `AGENTS.md`.

## Before you hand over a pull request

`node scripts/repository-standards.mjs check <n>` prints `ok`, and `## Verification` in the description has the commands you ran with their results.

`.claude/skills/repository-standards` is a link to the skill in `.agents/skills/`. Edit it there.
