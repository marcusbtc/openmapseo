# Third party

Open Map SEO is distributed under the AGPL-3.0-only (`LICENSE`) by Meridian AI Labs, LLC. See also `NOTICE`.

## Geist (font)

- Source: npm package `geist` 1.4.2 (Vercel)
- License: SIL Open Font License 1.1
- Copy in `public/fonts/geist/variable.woff2`, with the license in `public/fonts/geist/LICENSE.txt`. It is the text font of the app and the site.

## Other fonts

- Bricolage Grotesque (`public/fonts/bricolage-grotesque/800-normal.woff2`), Geist Mono (`public/fonts/geist-mono/400-normal.woff2`), Inter (`public/fonts/inter/`) and Source Sans 3 (`public/fonts/source-sans-3/400-normal.woff2`)
- License: SIL Open Font License 1.1. Each folder carries its license file: `bricolage-grotesque/LICENSE.txt`, `geist-mono/LICENSE.txt`, `inter/LICENSE.txt`, `source-sans-3/LICENSE.md`.

## Images made by the project owner

`public/site/hero-cidade.jpg` and the images under `public/app/background-*` were generated with AI by the project owner. They carry no third-party rights.

## Agent icons: Lobe Icons

- Source: https://github.com/lobehub/lobe-icons, from the npm package `@lobehub/icons-static-svg` 1.107.0
- License: MIT
- Copyright: Copyright (c) 2023 LobeHub
- The paths of ten one-color icons are in `site/src/lib/agent-icons.ts`: Claude Code, Cursor, OpenAI, Grok, Codex, Gemini CLI, Perplexity, Manus, OpenClaw and Hermes. The Hermes path has its coordinates rounded to one decimal place. The names and logos belong to their owners and are shown only to say which agents can connect.

## npm packages

`npm install` downloads these runtime dependencies from `package.json`. They are not copied into this repository, and each keeps its own license.

- MIT: `better-sqlite3`, `next`, `next-intl`, `pg`, `qrcode`, `react`, `react-dom`, `react-markdown`, `server-only`, `sonner`, `stripe`, `zod`
- Apache-2.0: `@prisma/adapter-better-sqlite3`, `@prisma/adapter-pg`, `@prisma/client`, `sharp`
- ISC: `lucide-react`

## OpenStreetMap

The ranking grid and the competitors map load tiles from `tile.openstreetmap.org`. Map data is © OpenStreetMap contributors, under the Open Database License. The screens show that credit with a link.

## Claude Code skills: unslop

- Source: https://github.com/MohamedAbdallah-14/unslop/blob/0cf9e9e4c5a73dfef6484574cee4e52fb03603b8/skills/unslop/SKILL.md
- License: MIT
- Copyright: Copyright (c) 2026 Mohamed Abdallah
- Copy in `.claude/skills/unslop`, with `LICENSE` in the folder. Only `SKILL.md` (instructions). The Python scripts, hooks and plugin from the original repository were not copied.

## Claude Code skills: UI Skills

- Source: https://github.com/ibelick/skills/tree/9cbc21ecaadc099e4ba6478b051b615cbe9d066a/skills
- License: MIT
- Copyright: Copyright (c) 2026 Julien Thibeaut
- Copies of `ui-skills-root`, `baseline-ui`, `fixing-accessibility` and `improve-ui` in `.claude/skills/`, each with its `LICENSE`. `ui-skills-root` has an extra section at the end, "Local copy in this repository", written here.

## Antigravity plugin: pstack

- Source: https://github.com/cursor/plugins/tree/6e5454d/pstack (version 0.15.51)
- License: MIT
- Copyright: Copyright (c) 2026 Lauren Tan
- Copy in `.agents/plugins/pstack`, with `LICENSE` in the folder: skills, agents, docs, images and helper scripts. Two local changes in `agents/poteto-agent.md`: `model` is `inherit` instead of a Cursor-only model name, and the plugin lookup also searches `.agents/plugins/` and `~/.gemini/config/plugins/`. The model choices in `.agents/rules/pstack-models.md` were written here.

## What this repository does not include

The My Business Q&A API was discontinued on 2025-11-03. There is no client for it here. `src/platform/google-business/index.ts` reads the account, profile and reviews, and does not call `/questions`.
