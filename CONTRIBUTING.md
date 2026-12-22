# Contributing

Thanks for helping. This file covers how to run the project, what a good pull request looks like, and what we will not merge.

## Setup

Requires Node.js 22.22.2 or newer.

```bash
npm install
npm install --prefix extension
npm run dev
```

`npm run dev` creates the SQLite database in `dados/` when it is missing. A `.env` file is optional: copy `.env.example` to change a default.

The home, feature, docs, blog, tools and legal pages are Astro pages in `site/`. `npm run dev` builds them once and serves them behind the app. To edit them with live reload, run `npm run site:dev` in a second terminal and open the address it prints.

You do not need a Monid key or Stripe to work on most screens: without them the app shows sample data and refuses paid calls.

## Before you open a pull request

Run the same checks the CI runs (`.github/workflows/ci.yml`), in this order:

```bash
npm ci
npm ci --prefix extension
npm run typecheck
npm run lint
npm test
npx next build
```

Some tests need the `sqlite3` and `pdftotext` (poppler-utils) binaries. The extension tests run in Node with jsdom, which `npm ci --prefix extension` installs.

A good pull request:

- does one thing, and says what and why in the description;
- adds or updates a test when it changes behavior;
- keeps user-facing text in `messages/en.json`, `messages/pt-BR.json` and `messages/es.json`, with the same keys in all three;
- touches credit balances, the ledger or Stripe events only with a test that covers concurrent writes (the ledger decisions are in `src/features/gbp/ledger.ts`);
- does not add a dependency without a reason in the description.

Name the branch `type/short-name` and the pull request `type(scope): summary`, such as `fix/cron-throughput` and `fix(cron): run a few jobs at a time`. The types are `feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `build`, `ci` and `chore`. Put `!` before the colon when a self-hoster or an API client has to change something on upgrade. Maintainers add the labels.

Code has no comments: `npm run lint` rejects them, except tool directives and license notices. Commit messages, PR titles and PR descriptions are in English.

## What we will not merge

- Code, images or text copied from other products without a compatible license.
- Scrapers that log in as the user, scroll their browser or send whole pages to the server.
- Anything that publishes to Google or a social network without an explicit approval step.
- Secrets, real customer data or real business data that is not public.

## Reporting bugs and ideas

Open an issue with the steps to reproduce, what you expected and what happened. For security problems, follow [`SECURITY.md`](SECURITY.md) instead.

By contributing, you agree that your contribution is licensed under the GNU AGPL-3.0 in [`LICENSE`](LICENSE).
