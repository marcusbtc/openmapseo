<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Pull requests

Every pull request in this repository finishes in the same cycle.

1. Review the diff. A finding stays only if a command reproduces the error.
2. Run the local CI in this order: `npm ci`, `npm ci --prefix extension`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run site:build`, `npx next build`. GitHub Actions is not the gate.
3. Open the pull request ready for review, never as a draft.
4. Merge with a GitHub merge commit once the local CI passes and the owner approves.

Stacked pull requests go in from the bottom up, one at a time. No force-push. No direct push to `main`.

Before you name a branch, open or label a pull request, or cut a release, read `.agents/skills/repository-standards/SKILL.md`.

## Where code goes

- `src/app/` holds Next.js routes only: `page`, `layout`, `route`, `template`, `not-found`, `opengraph-image`. Anything else a route needs lives in a feature.
- `src/features/<feature>/` holds one product feature: its screens, server actions (`actions.ts`), logic, database access (`store.ts`), styles and tests. Add a new feature as a new folder.
- `src/platform/` holds shared infrastructure (auth, db, i18n, secret encryption, Google Business client, DataForSEO client, email, uploads, config). `src/ui/` holds the app shell, shared UI states and global styles. `src/demo/` holds the public demo sample data.
- `site/` holds the Astro public site that production serves. It may import from `src/`; nothing in `src/` imports from it, except tests. `prisma/models/` holds the database schema, one file per domain.
- Keep files small. `npm run lint` fails on a source file over 400 lines, a function over 150 or a test file over 600. Split by screen section or by responsibility, and do not add an exception.
- Import with the `@/` alias. A feature may import from `platform/`, `ui/` and other features. Only tests may read files under `src/app/`.
- Put tests next to the code as `*.test.ts` or `*.test.tsx`. `npm test` runs every test under `src/` plus the extension tests, so there is no list to update. `npm test -- <file>` runs only the files you name.

## English only

Everything in this repository is written in English. The only exception is user-facing text, which the app ships in English, Portuguese and Spanish.

- Code: variables, functions, parameters, types, interfaces, React components, hooks, constants, enum values, object keys, CSS classes, test names, Prisma models, fields and enums, environment variables, CLI flags and npm scripts.
- Names on disk: folders and files, including routes and URL paths under `src/app`.
- Text that is not shown to users: log lines, thrown error messages, assertion messages, fixtures that are not localized sample data, and anything sent to an LLM as a system prompt unless the prompt asks for output in the user's language.
- Documentation: every Markdown file, skill, script help text and config. `README.pt.md` and `README.es.md` are translations of `README.md` and are the only docs in another language.
- Git and GitHub: branch names, commit messages, pull request titles and descriptions, and review comments.

User-facing text never lives in code. Put it in `messages/en.json`, `messages/pt-BR.json` and `messages/es.json` and read it through the i18n helpers. English is the source; add the key to all three files in the same change.

Database table and column names that are already mapped with `@@map` or `@map` in `prisma/models/` may keep their current names. Renaming them is a data migration and needs its own pull request. The Prisma model and field names in TypeScript must still be English.

Legacy Portuguese names are still being removed. Write all new code in English. When a change touches a Portuguese name, rename it in a dedicated rename pull request instead of mixing the rename into a feature change, so parallel work does not conflict.

## No comments

- No code comments. Not in TypeScript, JavaScript, CSS, Prisma, YAML, shell, HTML or Dockerfiles. That includes JSDoc, TODO and FIXME notes, section dividers and commented-out code. Make the code say it with names and small functions. The only exceptions are tool directives (`eslint-disable…`, `@ts-expect-error`, `/// <reference>`, bundler hints such as `turbopackIgnore`), shebangs and required license notices. `npm run lint` fails on any other comment (`local/no-comments` in `eslint.config.mjs` and `scripts/check-comments.mjs`).
