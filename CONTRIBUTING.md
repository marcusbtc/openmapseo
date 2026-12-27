# Contributing

Thanks for helping. This file covers how to run the project, what a good pull request looks like, and what we will not merge.

## Setup

Requires `git` and Node.js 22.23.4 or newer. `.nvmrc` has the version that the CI uses.

```bash
git clone https://github.com/marcusbtc/openmapseo.git
cd openmapseo
npm ci
npm ci --prefix extension
npm run dev
```

Open `http://localhost:3000`. An empty install sends you to `/setup`, which signs you in with Google. The steps to create the Google keys are in `README.md`.

`npm run dev` creates the SQLite database in `dados/` when it is missing. A `.env` file is optional: copy `.env.example` to change a default.

You do not need a DataForSEO account to work on most screens: without it the app shows sample data and refuses paid calls. Set `BILLING="off"` in `.env` to see the screens of an install that counts no credits.

## Find your way

- [`AGENTS.md`](AGENTS.md) has the commands, the folders and the rules of the code. It is written for people and for AI agents.
- [`docs/architecture.md`](docs/architecture.md) explains how the app works, from the providers to the credits.
- [`docs/app-screens.md`](docs/app-screens.md) says which question each screen answers.
- [`DESIGN.md`](DESIGN.md) has the colors, the type and the components.

Pick an open issue with a checklist under "Done when", and say in a comment that you are taking it. For a large change, open an issue first, so nobody writes code that will not be merged.

## Before you open a pull request

Start your branch from `dev` and open the pull request into `dev`. `main` is what people install, and it receives about 20 pull requests at a time.

Run the checks on your computer, in this order. The CI (`.github/workflows/ci.yml`) runs them only when `dev` goes to `main`:

```bash
npm run typecheck
npm run lint
npm test
npx next build
npm run speed
```

`npm run speed` opens the main screens of the build with invented data. When a screen is over its limit, make it lighter. Raise the limit in `src/features/speed-budget/budget.ts` only when the new weight is worth the wait, and say why in the pull request.

Some tests need the `sqlite3` and `pdftotext` (poppler-utils) binaries. The extension tests run in Node with jsdom, which `npm ci --prefix extension` installs.

A good pull request:

- does one thing, and says what and why in the description;
- adds or updates a test when it changes behavior;
- keeps user-facing text in `messages/en/`, `messages/pt-BR/` and `messages/es/`, with the same files and keys in all three;
- touches credit balances or the ledger only with a test that covers concurrent writes (the ledger decisions are in `src/features/gbp/ledger.ts`);
- sells nothing: payments, plans and locked screens belong to openmapseo.com. `npm run lint` rejects an import of Stripe;
- does not add a dependency without a reason in the description.

Name the branch `type/short-name` and the pull request `type(scope): summary`, such as `fix/cron-throughput` and `fix(cron): run a few jobs at a time`. The types are `feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `build`, `ci` and `chore`. Put `!` before the colon when a self-hoster or an API client has to change something on upgrade. On a branch of this repository the labels are added by themselves. On a fork, the owner adds them.

GitHub runs `standards` on your pull request. It looks at the branch, the title and the description, and its log says what to correct. It skips forks. The owner, `marcusbtc`, reviews and merges pull requests from forks, and approves everything that goes into `main`. People with write access merge their own finished pull requests into `dev`. The full rules, and when a pull request or an issue is finished, are in the [`repository-standards` skill](.agents/skills/repository-standards/SKILL.md).

Code has no comments: `npm run lint` rejects them, except tool directives and license notices. Commit messages, PR titles and PR descriptions are in English.

## What we will not merge

- Code, images or text copied from other products without a compatible license.
- Scrapers that log in as the user, scroll their browser or send whole pages to the server.
- Anything that publishes to Google or a social network without an explicit approval step.
- Secrets, real customer data or real business data that is not public.

## Reporting bugs and ideas

Open an issue and choose a form: Bug, Improvement or Task. Issues are public, so leave out keys and customer data. For security problems, follow [`SECURITY.md`](SECURITY.md) instead.

By contributing, you agree that your contribution is licensed under the GNU AGPL-3.0 in [`LICENSE`](LICENSE).
