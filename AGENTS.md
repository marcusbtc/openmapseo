# Open Map SEO

The complete local SEO app that a person installs on their own server: Next.js, React, Prisma, a Chrome extension and an MCP server. `CONTRIBUTING.md` takes you from a clone to a pull request, `docs/architecture.md` explains how the code works, `docs/app-screens.md` says what each screen is for, and `DESIGN.md` has the look.

## Commands

| Command | What it does |
| --- | --- |
| `npm ci` and `npm ci --prefix extension` | Install the app and the extension tools |
| `npm run dev` | Creates the SQLite database in `dados/` when it is missing and serves `http://localhost:3000` |
| `npm run db` | Applies a change of `prisma/schema.base.prisma` or `prisma/models/` to the client and the database. Run it after you merge `dev` too, or tests of new tables fail |
| `npm run typecheck` | Types of the app and the extension |
| `npm run lint` | ESLint, the comment check, the file size limits and the main business rule |
| `npm test` | Every test. `npm test -- src/features/grid/model.test.ts` runs one file |
| `npx next build` | The production build |
| `npm run speed` | Opens the main screens of that build with invented data, and fails when one is over its limit in `src/features/speed-budget/budget.ts` |
| `ACCOUNT_API_DOCS=write npm test -- src/features/account-api/tools.test.ts` | Writes `docs/account-api.md` again after a change in an API tool |
| `node scripts/repository-standards.mjs check <n>` | Checks a pull request. `check-issue <n>` checks an issue, and `batch` lists what waits in `dev` |

## What belongs in this repository

This repository is the complete app that a person installs on their own server: every screen under `/app`, the API, the MCP server and the extension. The owner of the install brings their own keys: Google sign-in and Google Business Profile, the AI provider and DataForSEO.

- Everything in the app works here without paying the project. A screen or a tool that works only on openmapseo.com does not belong here.
- Selling belongs to the hosted service: payments, credit packs, plans, trials, discounts and locked screens. This app counts credits and sells none. The rule is under "Nothing here sells" below.
- A new outside service comes with a place for the owner's own key: a field in Settings or Connections, or a variable listed in `.env.example`.
- The public website of openmapseo.com is not here either.

## Where code goes

- `src/app/` holds Next.js routes only: `page`, `layout`, `route`, `template`, `not-found`, `opengraph-image`. Anything else a route needs lives in a feature.
- `src/features/<feature>/` holds one product feature: its screens, server actions (`actions.ts`), logic, database access (`store.ts`), styles and tests. Add a new feature as a new folder.
- `src/platform/` holds shared infrastructure (auth, db, i18n, secret encryption, Google Business client, DataForSEO client, sign-in rules, email, uploads, config). `src/ui/` holds the shared pieces of a screen (links, icons, page header, mobile tabs), shared UI states and global styles. The app shell with the sidebar and the top bar is the feature `src/features/shell/`. `src/demo/` holds the browser title helper of the screens. The public website of openmapseo.com is not in this repository; `src/platform/public-site/` tells the app whether an install has one.
- Import with the `@/` alias. Imports point down: `app/`, then `features/`, then `ui/`, then `platform/`. A feature may import from `platform/`, `ui/` and other features. `platform/` and `ui/` never import from `features/`, and the lint rule `local/layers` fails when they do, tests included. When shared code needs something of a feature, move that part down, or move the file up into the feature. Only tests may read files under `src/app/`.
- Put tests next to the code as `*.test.ts` or `*.test.tsx`. `npm test` runs every test under `src/` plus the extension tests, so there is no list to update.

### Nothing here sells

- Code that needs to know about sales asks `src/platform/selling/`: whether an account is locked, has paid, is on hold or has a live plan, and which discount runs. Here every answer is neutral. openmapseo.com replaces those files, and also `src/features/account-api/tools/purchase-tools.ts`, `src/features/mcp-auth/instructions.ts`, `src/app/app/purchase/page.tsx` and `src/app/activate/page.tsx`.
- Do not add an export to one of those files before openmapseo.com has it in its own copy. The owner does that.
- What counts credits is `src/platform/credits/`, `src/features/credits/` and `src/features/gbp/`. openmapseo.com uses these files as they are.
- The lint rule `local/no-selling` fails on an import of `stripe`, on a file in `src/features/billing/` or `src/features/paywall/`, and on a `STRIPE_` variable outside `src/platform/selling/account.ts`. `scripts/no-selling-rule.mjs` holds it, and it has no list of exceptions.
- The tables of past sales stay in `prisma/models/billing.prisma`. An install that sold credits before has rows in them, and a model that leaves the schema drops its table.

### Every action answers

Use `useWork`, `useAnswer`, `ActionForm` and `PendingButton` from `src/ui/state/` instead of `useTransition`, `useActionState` and a plain `<form action={...}>`. They show that an action is running and keep the screen when the connection drops. The lint rule `local/answers` fails otherwise. "Every action answers" in `DESIGN.md` explains each piece.

A button that writes goes inside `WriterOnly` from `src/ui/app/writer.tsx`, so a person who can only look does not see it. "A person who can only look" in `DESIGN.md` explains it.

### File size

`npm run lint` stops a source file over 400 lines, a function over 150 lines and a test file over 600 lines. Split by subject, and name each file after what it holds. When a feature folder has several subjects, give each one a subfolder, as `src/features/account-api/tools/` does. Do not raise a limit or turn the rule off.

Move files in a pull request that only moves files. openmapseo.com replaces some files of this repository by path, so name the moved paths under `## Blast radius`.

## Which business a screen uses

A screen, its buttons, AI texts, charges and links use one business: the one in the address (`business=<id>`).

- A page under `src/app/app` starts with `businessScreen` or `itemScreen` from `src/features/businesses/business-screen.tsx`, stops when it returns a `notice`, and puts `BusinessSelect` in its header.
- A store or an action takes the business as a required parameter. It never picks one by itself.
- Link to app screens with `@/ui/app/link`, which keeps the open business in the address. Add it yourself to `redirect`, `router.push`, forms and file downloads.
- Give a client component that keeps values of a business in its state `key={business.id}`.
- Only jobs, the API and the setup use the main business of the account. The lint rule `local/main-business` fails anywhere else, and `scripts/main-business-rule.mjs` lists the allowed files with the reason of each one.

## Pull requests and issues

The `repository-standards` skill in `.agents/skills/repository-standards/SKILL.md` says how to name a branch, a pull request and an issue, and when each one is finished. Read it before you open or close one. The short version:

1. Start from `origin/dev` on a branch named `type/kebab-case-name`, such as `fix/cron-throughput`. A Claude cloud session keeps the `claude/...` branch it was given.
2. Review the diff. A finding stays only if a command reproduces the error.
3. Run `npm run typecheck`, `npm run lint`, `npm test` and `npx next build`. GitHub does not run them on a pull request into `dev`, so your run is the only one until the batch.
4. Open the pull request into `dev`, ready for review, never as a draft. The title is `type(scope): summary`, at most 80 characters. The body uses the headings of `.github/pull_request_template.md`, even when a tool or a skill suggests another format.
5. Run `node scripts/repository-standards.mjs label <n>`, then `check <n>`, until it prints `ok`. Run both again after a push or a new title.
6. When `check` prints `ok` and there is no conflict, merge it into `dev` with a merge commit. That needs no approval. A merge into `main`, and a pull request from a fork, wait for the owner.

One pull request does one thing. When it needs another one first, use that branch as its base and say so under `## Scope`. No force-push and no direct push to `main`. Write "fixes #N" only for an issue that the merge finishes.

### Many pull requests, one merge to main

Every merge to `main` runs the checks on GitHub and deploys openmapseo.com. So work collects in `dev`, and one pull request takes about 20 of them to `main` together.

- Never open a pull request into `main`, except the batch and an urgent fix that the owner asked to publish alone. The urgent one has the label `urgent`.
- `node scripts/repository-standards.mjs batch` prints how many pull requests wait in `dev`. At 20, or when the owner asks, open the batch: copy `dev` with `git fetch origin dev && git push origin origin/dev:refs/heads/release/$(date +%F)`, and open the pull request from that branch into `main`, with the description that the command prints.
- Never open the batch from `dev` itself. GitHub deletes the branch of a merged pull request, and `dev` would go with it.
- After the batch or an urgent fix is merged, bring `main` back into `dev`: `git fetch origin main dev && git switch --detach origin/dev && git merge --no-edit origin/main && git push origin HEAD:dev`.
- Never delete `dev`.

### When several people work at once

- Merge `origin/dev` into your branch before you ask for a review. Do not rebase a branch that is already on GitHub.
- `messages/<locale>/` changes in almost every pull request. Put a new key next to the keys of its feature, and never sort or reformat a file.
- When `docs/account-api.md` or `package-lock.json` has a conflict, take the version of `dev` and generate it again, with the command above or with `npm install`.
- Both sides of a conflict are somebody's work. Keep both, then run the tests of the feature.

## English only

Everything in this repository is written in English. The only exception is user-facing text, which the app ships in English, Portuguese and Spanish.

- Code: variables, functions, parameters, types, interfaces, React components, hooks, constants, enum values, object keys, CSS classes, test names, Prisma models, fields and enums, environment variables, CLI flags and npm scripts.
- Names on disk: folders and files, including routes and URL paths under `src/app`.
- Text that is not shown to users: log lines, thrown error messages, assertion messages, fixtures that are not localized sample data, and anything sent to an LLM as a system prompt unless the prompt asks for output in the user's language.
- Documentation: every Markdown file, skill, script help text and config. `README.pt.md` and `README.es.md` are translations of `README.md` and are the only docs in another language.
- Git and GitHub: branch names, commit messages, pull request titles and descriptions, and review comments.

User-facing text never lives in code. Put it in the file of its subject in `messages/en/`, `messages/pt-BR/` and `messages/es/`, such as `messages/en/reviews.json`, and read it through the i18n helpers. English is the source; add the key to the three languages in the same change. `scripts/messages.mjs` joins the files of a language into `messages/<locale>.json`, which is generated and not in git: never edit it. The tests, the type check, the build and `npm run dev` generate it, and `npm run dev` does it again after each edit.

Database table and column names that are already mapped with `@@map` or `@map` in `prisma/schema.base.prisma` and `prisma/models/` may keep their current names. Renaming them is a data migration and needs its own pull request. The Prisma model and field names in TypeScript must still be English.

Legacy Portuguese names are still being removed. Write all new code in English. When a change touches a Portuguese name, rename it in a dedicated rename pull request instead of mixing the rename into a feature change, so parallel work does not conflict.

## No comments

- No code comments. Not in TypeScript, JavaScript, CSS, Prisma, YAML, shell, HTML or Dockerfiles. That includes JSDoc, TODO and FIXME notes, section dividers and commented-out code. Make the code say it with names and small functions. The only exceptions are tool directives (`eslint-disable…`, `@ts-expect-error`, `/// <reference>`, bundler hints such as `turbopackIgnore`), shebangs and required license notices. `npm run lint` fails on any other comment (`local/no-comments` in `eslint.config.mjs` and `scripts/check-comments.mjs`).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
