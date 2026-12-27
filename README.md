<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-escuro.svg">
    <img src="docs/logo.svg" alt="Open Map SEO" width="360">
  </picture>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-blue" alt="License: AGPL-3.0"></a>
  <a href="https://openmapseo.com"><img src="https://img.shields.io/badge/cloud-openmapseo.com-2f6fed" alt="Open Map SEO Cloud"></a>
  <a href="https://openmapseo.com/docs/self-host"><img src="https://img.shields.io/badge/self--host-Docker-0db7ed" alt="Self-host with Docker"></a>
</p>

<p align="center"><b>Local SEO for Google Maps, as open source.</b><br>See where a Google Business Profile ranks, why, and what each read costs before you spend a credit.</p>

<p align="center">
  <a href="https://openmapseo.com"><b>Try the cloud</b></a> ·
  <a href="https://openmapseo.com/demo">Live demo</a> ·
  <a href="https://openmapseo.com/docs">Docs</a> ·
  <a href="#self-hosting">Self-host</a>
</p>

<p align="center"><img src="docs/screenshots/rank-grid.webp" alt="Rank grid of a sample dentist in Austin: 49 points on the map, green where the business is in the top 3" width="900"></p>

<p align="center"><b>English</b> · <a href="README.pt.md">Português</a> · <a href="README.es.md">Español</a></p>

# Open Map SEO

Open Map SEO is an open source alternative to GBP Check, BrightLocal and Local Falcon. It reads public Google Maps data, scores a business profile against its nearby competitors, tracks rankings on a map grid and drafts the work: review replies, posts and monthly client reports. Nothing is published without your approval, except review replies if you turn on auto reply.

**Open Map SEO Cloud** at [openmapseo.com](https://openmapseo.com) is the hosted version: no server, no data provider account, and every read paid with prepaid credits. The same app is open source under the AGPL-3.0, so you can also [run it on your own server](#self-hosting) with your own keys.

Open Map SEO is not affiliated with, endorsed by, or connected to Google, GBP Check, BrightLocal or Local Falcon. Product names belong to their owners.

## Why Open Map SEO?

- **Pay for data, not seats.** No monthly seat whether you run one read or a thousand. In the cloud you buy credits; self-hosted you pay for each data call from your own DataForSEO balance.
- **Every cost up front.** Each paid read shows its price before it runs and lands in a ledger you can audit.
- **Nothing goes out without you.** Review replies, posts and profile edits stay drafts until you approve them. Auto reply is the one exception, and you turn it on.
- **Built for agencies.** Team roles, a white-label brand and client reports with a private link and PDF.
- **Agent ready.** The account's tools are available over MCP and a REST API.
- **Your data stays yours.** Delete the whole account any time, or keep everything on your own server.

## Feature overview

| Feature | What it does |
| --- | --- |
| **Profile health** | Connect a business by name or Maps link and score its profile against nearby competitors. |
| **Ranking grid** | The position for a keyword on a map grid around the business, once or on a schedule. |
| **Categories and keywords** | Category analysis from the top results, local keyword volume from Google Ads and the keyword gap with competitors. |
| **Rank tracking** | Organic Google positions for the business website. |
| **Reviews and posts** | Reply drafts in the brand's voice and a monthly post calendar. |
| **Profile alerts** | New or negative reviews, listing edits and suspensions, by email. |
| **Site audit and Search Console** | Page speed, on-page checks and search performance for the business website. |
| **Lead finder** | Businesses on Maps for a search and city, with a link to a pre-analysis of each one. |
| **Agencies** | Locations, team roles, white-label brand and monthly client reports. |
| **Chrome extension** | Quick or full analysis of a business, in one click from Google Search or Google Maps. |
| **MCP and API** | Call the same tools from Claude, another agent or your own code. |

### Screenshots

<table>
  <tr>
    <td width="50%" valign="top"><a href="docs/screenshots/competitors.webp"><img src="docs/screenshots/competitors.webp" alt="Competitors"></a><br><b>Competitors</b><br>Who ranks around you, with ratings and review counts.</td>
    <td width="50%" valign="top"><a href="docs/screenshots/posts.webp"><img src="docs/screenshots/posts.webp" alt="Post calendar"></a><br><b>Post calendar</b><br>The month of Google posts, from draft to published.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><a href="docs/screenshots/ai-overview.webp"><img src="docs/screenshots/ai-overview.webp" alt="AI overview"></a><br><b>AI overview</b><br>Whether AI answers name the business, and who else they name.</td>
    <td width="50%" valign="top"><a href="docs/screenshots/client-report.webp"><img src="docs/screenshots/client-report.webp" alt="Client report"></a><br><b>Client report</b><br>A monthly page and PDF with your agency's name, ready to share.</td>
  </tr>
</table>

<p align="center"><sub>The app with sample data. Maps © OpenStreetMap contributors.</sub></p>

A tour with sample data runs at [openmapseo.com/demo](https://openmapseo.com/demo). The full list is at [openmapseo.com/features](https://openmapseo.com/features).

## Quick start

1. Create an account at [openmapseo.com](https://openmapseo.com).
2. Connect your business by name or Google Maps link. Connecting costs no credits.
3. Run a health read or a ranking grid. The button shows the credit cost before anything runs.

Self-hosting instead? Jump to [Self-hosting](#self-hosting).

## Power your agent

Open Map SEO speaks the [Model Context Protocol](https://modelcontextprotocol.io). In the app, open **Connections → API and MCP** and create a key. It starts with `oms_` and is shown once. The same screen shows a ready command for Claude and a JSON block for other MCP clients.

```bash
curl -X POST https://openmapseo.com/api/account/mcp \
  -H "Authorization: Bearer $OPENMAPSEO_KEY" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

The tools are the account actions the key's scope allows, such as `get_account`, `list_profiles`, `get_credits`, `run_grid` and `run_health`. A key has scopes: `read` for stored data, `write` to change it, `run` for reads that spend credits. The same names work as a REST API on `/api/account/v1`. A key reaches only its own account. On openmapseo.com an agent can also [prepare a purchase of credits](https://openmapseo.com/docs/buy-credits). On a self-hosted install, use your own domain instead of `openmapseo.com`.

## Self-hosting

Requires [Docker](https://docs.docker.com/get-docker/).

```bash
git clone https://github.com/marcusbtc/openmapseo openmapseo && cd openmapseo
docker compose up -d
```

Open http://localhost:3000 and create the owner account. That is all: the database, the encryption secret and the scheduled jobs (ranking runs, profile alerts, client reports) are set up for you inside the containers. Add your DataForSEO login and password and the other keys in a `.env` file next to `docker-compose.yml` (copy [`.env.example`](.env.example)) and run `docker compose up -d` again.

Map, ranking and keyword data comes from [DataForSEO](https://dataforseo.com), which bills each call from a prepaid balance: create an account, add funds and put the API login and password from its dashboard in `DATAFORSEO_LOGIN` and `DATAFORSEO_PASSWORD`. There is no subscription to sign.

A self-hosted install sells nothing and needs no account with us. Docker starts with `BILLING=off`: every read costs 0 credits, and you pay DataForSEO and Google directly with your own keys.

Prefer no provider accounts? Connect an openmapseo.com account in **Settings → openmapseo.com account** and choose what runs on it: map and search data, AI texts or AI images. Those reads spend the prepaid credits of that account at the cloud prices, shown before each click. The rest stays on your own keys. This needs `BILLING=off`.

### Without Docker

Requires [Node.js 22.23.4 or newer](https://nodejs.org). Clone the repository as above and run these steps inside its folder.

1. Install the dependencies.

```bash
npm install
```

2. Create the `.env` file.

```bash
cp .env.example .env
```

The defaults use a SQLite file at `dados/app.db` and [count credits](#count-credits). A new account has none, so it cannot run a paid read. Open `.env` and set `BILLING="off"` to make every read free in the app, as Docker does.

3. Create the database and build the app.

```bash
npm run build
```

4. Start it.

```bash
npm start
```

Open http://localhost:3000. On a new install `/` and `/login` go to `/setup`, which creates the owner account with "Continue with Google", so set `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` first (redirect URI `APP_URL` + `/api/auth/callback/google`). To use another port, run `npm start -- -p 3143`. Without DataForSEO credentials no paid read runs, and screens such as the ranking grid and profile health show sample data, so you can look around for free.

To work on the code, run `npm run dev` instead of steps 3 and 4. `npm run setup` is an interactive alternative to step 2: it asks for SQLite or Postgres and the public address, writes `.env` with a new `APP_SECRET` and creates the database. When there is a `.env` already, it changes only the answers you give, and keeps the secret in use and every other line.

### Configuration

Every variable is documented in [`.env.example`](.env.example). The ones that matter first:

| Variable | What for |
| --- | --- |
| `DATABASE_URL` | `file:./dados/app.db` (SQLite, default) or `postgresql://…` |
| `APP_SECRET` | Encrypts saved keys and tokens. 32+ random characters. Empty: the app writes a random one to `dados/.segredo`. |
| `APP_URL` | Public address, used for OAuth callbacks and canonical links |
| `DATAFORSEO_LOGIN`, `DATAFORSEO_PASSWORD` | Real data, billed per call from your DataForSEO balance. Each call writes its cost. |
| `BILLING` | `off` makes every read free; the app shows "unlimited reads" instead of a balance. Docker uses `off` when it is empty. Any other value, such as `on`, or empty without Docker: the app [counts credits](#count-credits). An openmapseo.com account can be connected only with `off`. |
| `OPENMAPSEO_ADMINS` | Comma-separated admin emails. They see the admin screens and get bug reports. |
| `BUG_REPORTS_EMAIL`, `TELEGRAM_BOT_TOKEN`, `BUG_REPORTS_TELEGRAM_CHAT_ID` | Optional. Where "Report a bug" goes: comma-separated emails (empty: `OPENMAPSEO_ADMINS`) and a Telegram group. The bot must be a member of the group, whose id starts with `-`. |
| `CRON_SECRET` | Protects the scheduled routes below |
| `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` | "Continue with Google" and "Connect with Google" (Business Profile and Search Console). Redirect URIs: `/api/auth/callback/google` and `/api/app/connect/google-empresa/callback` |
| `BETTER_AUTH_SECRET` | Signs the sign-in sessions. 32+ random characters. Empty: derived from `APP_SECRET`. |
| `SOURCE_CODE_URL` | Link to your source code in the site footer (AGPL section 13) |
| `SCRIPT_HOSTS` | Addresses of scripts that your proxy adds to the pages, separated by commas, such as `https://static.cloudflareinsights.com`. The browser runs only the scripts of the app and these. |
| `SCRIPT_POLICY` | `report-only` runs the scripts that are not in the list too, and shows a warning in the browser console for each one. Use it when your proxy adds a script that has no address. Empty: they are blocked. |
| `GOOGLE_MAPS_BROWSER_KEY` | Optional. Google Maps JavaScript API key for the map in the full pre-analysis. The browser sees it, so restrict it to your address and to that API. Empty, or refused by Google: the map uses OpenStreetMap. |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | Optional. AI texts: post drafts, review replies, descriptions and ideas. You can instead save a Claude, OpenAI or Gemini key in **Settings → AI**; the saved key wins. Model default: `claude-haiku-5-5`. |
| `GEMINI_API_KEY`, `GEMINI_IMAGE_MODEL` | Optional. AI post images: "Generate image with AI" in the post editor and for "Fill the month". A Gemini key saved in Settings also turns them on and wins. Without a key the action is hidden. Model default: `gemini-3.1-flash-image`. |

### Count credits

This is for people who share one install. When it is on, each account has a balance, each paid read takes credits from it, and at zero the app refuses the read. The screens that cost nothing keep working. It is on when `BILLING` is empty. In Docker, write `BILLING=on`.

A new account starts with 0 credits. The person who runs the server adds more, in the folder of the app:

```bash
npm run credits:adjust -- --email ada@example.com --credits 500 --reason top-up-1
```

With Docker, put `docker compose exec sistema` in front of that line. Each reason adds credits to an account only once, so write a new one every time. To stop counting, set `BILLING=off` and start the app again. The balances and the history stay.

### Running in production

**Docker.** `docker compose up -d` first runs `prepare`, a one-shot step that creates the generated secrets and applies the database schema, then starts the app and `agenda`, which calls the scheduled jobs below. If `prepare` fails, for example on a schema change that would lose data, the app still starts on the previous database schema, `prepare` stays at `Exited (1)` and `docker compose logs prepare` shows why. Data lives in the `dados` volume, with the generated encryption secret; the generated `CRON_SECRET` lives in the `segredos` volume. Values in `.env` win over the generated ones. To publish through a Cloudflare Tunnel, set `COMPOSE_PROFILES=tunel` and point `CLOUDFLARED_TOKEN_FILE` at the token file; in Cloudflare, route the hostname to `http://sistema:3000`. Set `PORTA_PUBLICA` (for example `127.0.0.1:3015`) to change where the app listens on the host. To reach a Postgres that runs outside this compose project, such as one your hosting panel created, set `DATABASE_URL` to it, `DATABASE_NETWORK` to its Docker network (for example `shared-db`) and `DATABASE_NETWORK_EXTERNAL=true`. The app runs as the user `node` (1000:1000), and each start gives it the files in `dados`. [`docs/architecture.md`](docs/architecture.md) says what changes with a folder of your server, with `user:` and with a database in another place. See [`Dockerfile`](Dockerfile) and [`docker-compose.yml`](docker-compose.yml).

**Scheduled jobs without Docker.** Call these with `Authorization: Bearer $CRON_SECRET`:

```bash
7 * * * *    curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://<domain>/api/cron/scheduled-runs
5 */2 * * *  curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://<domain>/api/cron/profile-alerts
30 12 * * *  curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://<domain>/api/cron/client-reports
*/5 * * * *  curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://<domain>/api/cron/scheduled-posts
17 * * * *   curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://<domain>/api/cron/profile-protection
```

**Backups (SQLite).** `npm run backup` writes a timestamped copy to `BACKUP_DIR` and keeps the newest `BACKUP_KEEP` (default 14). Put `BACKUP_DIR` on another disk and run it from cron. `npm run backup:verify` checks the newest copy. To restore, stop the app and run `npm run backup:restore -- <file> --app-stopped`; the previous database is kept next to it. With Postgres, use your provider's backups.

**Upgrades.** Back up first, then run `git pull`. With Docker, run `docker compose up -d --build`. Without Docker, run `npm install` and `npm run build`, then restart the app. Both paths run `scripts/db.mjs`, which applies the new database schema.

**If you sold credits with your own Stripe key.** The app no longer takes payments: there is no checkout, renewal, receipt or refund. Before you update, cancel every active subscription in the Stripe Dashboard, at once and not at the end of the month. Stripe keeps charging a plan that stays active, and the app no longer adds its credits. Cancel before the update, and not after it: an account whose plan the app still sees as active cannot be deleted. After the update, take the Stripe keys out of `.env` and delete the webhook in Stripe. Balances and history stay, and people spend their credits as before. An account no longer waits for a first payment to open. To keep selling, stay on the version you have.

**Health check.** `GET /api/health` answers 200 when the database responds.

**Errors.** Server errors are written to stderr as one JSON line each.

**Admins.** Everyone signs in with Google. Put the admin's Google email in `OPENMAPSEO_ADMINS`; there is no password to reset.

## Open source vs cloud

Open Map SEO is open source under the [AGPL-3.0](LICENSE). Both versions are the same app, with every feature. The cloud sells credits, and takes the setup and the provider accounts off your hands.

| | Cloud | Self-hosted |
| --- | --- | --- |
| Setup | Sign up and go | Docker or Node.js on your own server |
| Map, ranking and keyword data | Included, paid per read with prepaid credits | Your own DataForSEO account, billed per call, or an openmapseo.com account |
| Credits | Prepaid, with a monthly plan or one payment | Nothing to buy. Every read on your own keys is free in the app, or you [count credits](#count-credits) for each account |
| Sign-up, email and Google sign-in | Ready | You configure email and the Google OAuth app |
| Scheduled runs, alerts and reports | Ready | Included in Docker, or your own cron |
| Updates and backups | Done for you | You upgrade and back up |
| Where your data lives | Our servers | Your server, SQLite or Postgres |

## Development

Install the extension's packages once. The typecheck and the tests use them.

```bash
npm install --prefix extension
```

Then run the checks.

```bash
npm run typecheck
npm run lint
npm test          # some tests need the sqlite3 and pdftotext binaries
npx next build
```

### Project structure

```text
src/
  app/          Next.js routes only: pages, layouts and route handlers
  features/     one folder per product feature: screens, server actions, logic, styles and tests together
                (health, grid, reviews, posts, competitors, keywords, credits, connections, team, site, ...)
  platform/     shared infrastructure: auth and session, database, i18n, secret encryption,
                Google Business API client, DataForSEO client, email, uploads, config
  ui/           the app shell (sidebar, headers, icons), shared states and global styles
  demo/         sample data and components for the public demo pages
  generated/    Prisma client, written by scripts/db.mjs (not edited by hand)
messages/       user-facing text in en, pt-BR and es
prisma/         database schema
scripts/        setup, database, backup and admin scripts
extension/      the Chrome extension
```

A feature imports from `platform/` and `ui/`, and from another feature only through its exported functions. Tests sit next to the file they test as `*.test.ts` and `npm test` finds them on its own. The code is written in English; the UI ships in English, Portuguese and Spanish (`messages/`). Architecture notes are in [`docs/architecture.md`](docs/architecture.md).

## Contributing

We love contributions. Read [`CONTRIBUTING.md`](CONTRIBUTING.md) before opening a pull request. Report vulnerabilities privately as described in [`SECURITY.md`](SECURITY.md), not in a public issue. Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## License

Open Map SEO is licensed under the [GNU Affero General Public License v3.0 only](LICENSE), by Meridian AI Labs, LLC. You can use, change and host it. If you run a changed version as a service for other people, you must offer them your source code (section 13).

[`NOTICE`](NOTICE) adds an attribution term (section 7(b)): copies and changed versions keep "Based on Open Map SEO by Meridian AI Labs, LLC" visible in their interface, for example in the footer.

Meridian AI Labs, LLC also licenses Open Map SEO on commercial terms, for those who change it and don't want to publish their changes, sell it under their own brand without the attribution, build it into a closed product, or can't use AGPL software. See [`COMMERCIAL.md`](COMMERCIAL.md).

The Open Map SEO name, logo and icons are trademarks and are not licensed under the AGPL. See [`TRADEMARKS.md`](TRADEMARKS.md). Third-party code and assets keep their own licenses, listed in [`THIRD_PARTY.md`](THIRD_PARTY.md).

<p align="right"><a href="#open-map-seo">↑ Back to top</a></p>
