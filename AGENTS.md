<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Pull requests

Every pull request in this repository finishes in the same cycle.

1. Start from `origin/main` on a branch named `type/kebab-case-name`, such as `fix/cron-throughput`.
2. Review the diff. A finding stays only if a command reproduces the error.
3. Run the local CI in this order: `npm ci`, `tsc --noEmit`, `npm run lint`, `npm test`, `npx next build`. GitHub Actions is not the gate.
4. Open the pull request ready for review, never as a draft. The title is `type(scope): summary`, at most 80 characters. The body uses the headings of `.github/pull_request_template.md`, even when a tool or a skill suggests another format.
5. Run `node scripts/repository-standards.mjs label <n>`, then `node scripts/repository-standards.mjs check <n>`. Fix what it reports until it prints `ok`. Run both again after a push or a new title, because the labels come from the title and the changed files.
6. Merge with a GitHub merge commit once the local CI passes, `check` prints `ok` and the owner approves.

One pull request does one thing. When a pull request needs another one first, use that branch as its base and say so under `## Scope`. Stacked pull requests go in from the bottom up, one at a time. No force-push. No direct push to `main`.

### Labels and tags

The release notes and the next version number come from the labels, so a pull request without them is missing from its section. While the version starts with 0, only a very large change moves the middle number; everything else moves the last one.

- `type:` comes from the title, exactly one. Pick the title type by what a user sees: `feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `build`, `ci` or `chore`.
- `area:` comes from the changed files, one or more.
- `breaking` comes from `!` before the colon in the title. Use it when a self-hoster or an API client has to act on upgrade.
- `skip release notes` is the only one you add by hand, for a release pull request.
- To add or rename a label or an area, edit `scripts/repository-standards.mjs` and run its `labels` command.
- A `vX.Y.Z` tag is created only by publishing a release, and the owner approves that first.

Read `.agents/skills/repository-standards/SKILL.md` before you choose between two types, mark something as breaking, or prepare a release.

## What belongs in this repository

This repository is the complete app that a person installs on their own server: every screen under `/app`, the API, the MCP server and the extension. The owner of the install brings their own keys: Google sign-in and Google Business Profile, the AI provider and DataForSEO.

- Everything in the app works here without paying the project. A screen or a tool that works only on openmapseo.com does not belong here.
- Selling belongs to the hosted service: payments, credit packs, plans, trials and locked screens. `src/features/billing/`, `src/features/paywall/` and `/app/purchase` are on their way out of this repository, so change them only to fix a bug and put nothing new there.
- A new outside service comes with a place for the owner's own key: a field in Settings or Connections, or a variable listed in `.env.example`.
- The public website of openmapseo.com is not here either.

## Where code goes

- `src/app/` holds Next.js routes only: `page`, `layout`, `route`, `template`, `not-found`, `opengraph-image`. Anything else a route needs lives in a feature.
- `src/features/<feature>/` holds one product feature: its screens, server actions (`actions.ts`), logic, database access (`store.ts`), styles and tests. Add a new feature as a new folder.
- `src/platform/` holds shared infrastructure (auth, db, i18n, secret encryption, Google Business client, DataForSEO client, email, uploads, config). `src/ui/` holds the app shell, shared UI states and global styles. `src/demo/` holds the browser title helper of the screens. The public website of openmapseo.com is not in this repository; `src/platform/public-site/` tells the app whether an install has one.
- Import with the `@/` alias. A feature may import from `platform/`, `ui/` and other features. Only tests may read files under `src/app/`.
- Put tests next to the code as `*.test.ts` or `*.test.tsx`. `npm test` runs every test under `src/` plus the extension tests, so there is no list to update.

## Which business a screen uses

A screen, its buttons, AI texts, charges and links use one business: the one in the address (`business=<id>`).

- A page under `src/app/app` starts with `businessScreen` or `itemScreen` from `src/features/businesses/business-screen.tsx`, stops when it returns a `notice`, and puts `BusinessSelect` in its header.
- A store or an action takes the business as a required parameter. It never picks one by itself.
- Link to app screens with `@/ui/app/link`, which keeps the open business in the address. Add it yourself to `redirect`, `router.push`, forms and file downloads.
- Give a client component that keeps values of a business in its state `key={business.id}`.
- Only jobs, the API and the setup use the main business of the account. The lint rule `local/main-business` fails anywhere else, and `scripts/main-business-rule.mjs` lists the allowed files with the reason of each one.

## English only

Everything in this repository is written in English. The only exception is user-facing text, which the app ships in English, Portuguese and Spanish.

- Code: variables, functions, parameters, types, interfaces, React components, hooks, constants, enum values, object keys, CSS classes, test names, Prisma models, fields and enums, environment variables, CLI flags and npm scripts.
- Names on disk: folders and files, including routes and URL paths under `src/app`.
- Text that is not shown to users: log lines, thrown error messages, assertion messages, fixtures that are not localized sample data, and anything sent to an LLM as a system prompt unless the prompt asks for output in the user's language.
- Documentation: every Markdown file, skill, script help text and config. `README.pt.md` and `README.es.md` are translations of `README.md` and are the only docs in another language.
- Git and GitHub: branch names, commit messages, pull request titles and descriptions, and review comments.

User-facing text never lives in code. Put it in `messages/en.json`, `messages/pt-BR.json` and `messages/es.json` and read it through the i18n helpers. English is the source; add the key to all three files in the same change.

Database table and column names that are already mapped with `@@map` or `@map` in `prisma/schema.base.prisma` may keep their current names. Renaming them is a data migration and needs its own pull request. The Prisma model and field names in TypeScript must still be English.

Legacy Portuguese names are still being removed. Write all new code in English. When a change touches a Portuguese name, rename it in a dedicated rename pull request instead of mixing the rename into a feature change, so parallel work does not conflict.

## No comments

- No code comments. Not in TypeScript, JavaScript, CSS, Prisma, YAML, shell, HTML or Dockerfiles. That includes JSDoc, TODO and FIXME notes, section dividers and commented-out code. Make the code say it with names and small functions. The only exceptions are tool directives (`eslint-disable…`, `@ts-expect-error`, `/// <reference>`, bundler hints such as `turbopackIgnore`), shebangs and required license notices. `npm run lint` fails on any other comment (`local/no-comments` in `eslint.config.mjs` and `scripts/check-comments.mjs`).

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
