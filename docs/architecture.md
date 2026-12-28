# Architecture

This page describes the code that runs today. Credit prices are the catalog in `src/features/gbp/prices.ts` (`CURRENT_PRICE`). Every charge and every shown price goes through `listPrice` and `quote` in that file. `activeDiscount` in `src/platform/selling/discount.ts` answers `null` here: only the hosted service has discounts, and it replaces that file (see [Selling is not here](#selling-is-not-here)). With `BILLING=off` every price is 0, except for what runs on an openmapseo.com account (see [An openmapseo.com account instead of own keys](#an-openmapseocom-account-instead-of-own-keys)).

## Overview

```mermaid
flowchart LR
  browser[Browser]
  agent["Agent or script, oms_ key"]
  extension[Chrome extension]
  next[Next.js]
  site["Sign-in pages"]
  app["/app"]
  api["/api"]
  prisma[Prisma client]
  database["SQLite file dados/app.db or Postgres"]
  dfs["DataForSEO"]
  google["Google OAuth, Business Profile, Search Console, PageSpeed"]
  mail["Resend or the outbox folder"]
  ai["Anthropic, OpenAI or Gemini"]
  hosted["openmapseo.com, when the owner connects an account"]
  cron["Cron: docker agenda service or your crontab"]

  browser --> next
  agent --> api
  extension --> api
  cron --> api
  next --> site
  next --> app
  next --> api
  app --> prisma
  api --> prisma
  prisma --> database
  app --> dfs
  app --> google
  app --> ai
  app --> hosted
  app --> mail
```

This repository has no marketing pages. `/` redirects to `/setup` when there is no user, to `/login` when the visitor is logged out, and to `/app` when the visitor is logged in. Until the first user exists, `/login` also redirects to `/setup`. `src/platform/public-site/` is the one place that knows whether an install has public pages next to the app: here it says there are none, so links to pricing, terms and privacy are left out and links to the documentation go to `https://openmapseo.com`.

`scripts/db.mjs` generates `prisma/schema.prisma` from `prisma/schema.base.prisma` and every file in `prisma/models/`, generates the Prisma client into `src/generated/prisma` and pushes the schema to the database. The provider is `sqlite` or `postgresql`, chosen from `DATABASE_URL`. The local default in `.env.example` is `file:./dados/app.db`. Money columns are integer cents, and provider costs are integer micro-dollars.

With Docker Compose, the one-shot `prepare` service pushes the schema (`scripts/db.mjs --no-generate`) before the app starts. Compose stops and recreates the old `sistema` container before it starts `prepare`, so every deploy has a short window with no app, and the push cannot run while the old container still serves. Plain Compose has no start-first update, so this window stays until deploys move to a rolling update. The app depends on `prepare` with `required: false`. When the push fails, for example on a change that would lose data, `prepare` exits 1, `scripts/report-failure.mjs` sends one event tagged `job: prepare` to the error tracker, and Compose logs a warning and starts the new app anyway. The site stays up, but the database keeps the previous schema, so a screen that reads a new table or column fails, and those errors also reach the tracker, until the schema change is fixed and deployed again. `docker compose logs prepare` shows the cause.

The container starts as root for a moment and the app runs as the user `node` (1000:1000). `docker/entrypoint.sh` gives `dados/` and `/segredos` to that user, only the files that it does not own yet, and then starts the command as that user, without capabilities and without a way to get them back. So a volume with files of root works without a manual step, and an earlier image still opens the volume after a rollback. The code in `/srv` belongs to root, except `.next`, where Next.js writes its cache. Four cases differ:

- **A folder on the server** instead of the volume also changes owner to 1000:1000.
- **A `user:` in the compose file** wins. The script then changes nothing, and that user needs write access to `dados/`.
- **A database, `BACKUP_DIR` or `EMAIL_OUTBOX_DIR` outside `dados/`** keeps its owner. While 1000:1000 cannot write there, the app runs as root as before and says so in its log. To change it, run `chown -R 1000:1000` on that folder and restart.
- **`docker compose exec`** still opens a root shell. A file it leaves in `dados/` belongs to root until the next start. Add `--user node` to avoid that.

Background jobs report failures through `reportJobError` in `src/platform/observability/jobs.ts`, which sends them to the same tracker as request errors (`SENTRY_DSN`) with the job name and the account id as tags. Each cron route also reports a run that throws and answers 500. Tokens, keys and email addresses are masked in the message and the stack before they leave the server.

Secrets saved in the app (API keys, OAuth tokens) are encrypted with a key derived from `APP_SECRET`. When `APP_SECRET` is empty or shorter than 16 characters, `src/platform/crypto/secret.ts` writes a random secret to `dados/.segredo` and uses it. A short `APP_SECRET` also gets a warning, in the log at start (`register` in `src/instrumentation.ts`) and in Settings. To set it right and keep the saved secrets, the person copies the content of `dados/.segredo` into `APP_SECRET`.

A request to an address that a person typed or a page linked, as in webhooks, the site audit, the site crawler and the listing pages of citations, goes through `src/platform/outside/`. `checkOutsideUrl` refuses private hosts, passwords and other ports than 80 and 443, and runs again for each redirect. `guardedConnection` refuses a host when one of its DNS answers is private, and gives the socket only the addresses it checked. `requestPage` makes one GET with that connection and reads at most 1.5 MB of text.

## Which scripts a page runs

The browser runs the files of the app and the inline scripts of the page it just got, and refuses the rest. `src/middleware.ts` makes one nonce for each request with `scriptPolicy` in `src/features/site/script-policy.ts` and writes it in two places: the `Content-Security-Policy` of the answer, and the same header of the request, where Next.js reads it and puts the nonce on its own scripts. Every page is rendered on request, so none of them loses a static version.

- An inline `<script>` in the code needs `nonce={…}`, read from that request header. A test fails without it. Data (`application/ld+json`) does not run and needs none.
- A library that calls `eval` or `new Function` in the browser is refused too. Keep `zod` and Node modules out of client components.
- `'self'` is the address in the browser, so another domain or a proxy in front changes nothing. `SCRIPT_HOSTS` lists the scripts that a proxy adds, and `SCRIPT_POLICY=report-only` stops the refusal and only reports.
- Google Maps is in the list only when `GOOGLE_MAPS_BROWSER_KEY` is set.
- `src/platform/public-site/inline-scripts.ts` holds the hashes of the inline scripts of a public site next to the app. Here it is empty.
- The answers that the middleware does not see (files, and unknown addresses with a dot outside `/app`) carry the base policy without a script list.

## Provider calls

Every DataForSEO call goes through `callDataForSeo` in `src/platform/dataforseo/client.ts`. With the keys of the install, calls go to `https://api.dataforseo.com/v3/` with `DATAFORSEO_LOGIN` and `DATAFORSEO_PASSWORD`. Paid calls write a `ProviderCall` row with the DataForSEO endpoint, the HTTP status, the task id, the cost the provider reported and how long the answer took (`durationMs`, empty in older rows).

Connecting a profile runs in `connectProfile` in `src/features/gbp/record.ts`. When DataForSEO access is set (`DATAFORSEO_LOGIN` and `DATAFORSEO_PASSWORD`) and the lookup has a query, it calls `business_data/google/my_business_info/live`. Connecting quotes `conectar`, which is 0 credits. If the lookup fails, the card keeps the typed fields.

Posts, reviews, photos, the listing, the profile fields, performance and Search Console send every request to Google through `googleCaller` in `src/platform/google-business/google-request.ts`, with the token of the connection. It waits 15 seconds, reads the JSON and gives a failure one code: `token` (expired or revoked), `permissao` (no permission), `api_desligada` (the API is off in the Google Cloud project), `limite` (quota), `nao_encontrado` (not found), `recusado` (Google refused what was sent) or `indisponivel` (no answer, or an error on Google's side). It never tries again. A client keeps its addresses, its bodies, the reading of its answers and the error class its callers know, and says where it differs when it creates its caller:

- **Search Console** waits 20 seconds, because one reading sends seven queries at once, two of them for up to 1,000 rows. It names a missing scope (`escopo`) before any other 403, because the person solves that one by connecting again with the box ticked. It still reads an answer that stops halfway as an empty one (`cutAnswerIsEmpty`), so a lost connection can show as zero clicks. The other clients fail instead.
- **The listing** keeps only Google's sentence when Google refuses a change. Posts, reviews, photos and the profile fields add Google's reason codes to it, and `refusalKind` explains a refused edit with them.

The list of businesses and the profile alerts use `authorizedGet` in `src/platform/google-business/index.ts` instead, because their failures reach the person as a sentence about the connection, not as a code.

AI texts (post drafts, review replies, descriptions, recommendations, keyword ideas and groups, review themes, AI prompts) go through `askAi` in `src/platform/ai/text.ts`, which speaks to Anthropic, OpenAI and Gemini. `textAi` in `src/platform/ai/saved.ts` picks the key: the one an admin saved in Settings, AI, or `ANTHROPIC_API_KEY` with `ANTHROPIC_MODEL` when none is saved. A key is tested with one short request before it is saved, and it is stored encrypted in the `Config` table under `integration.ai.<provider>`; `active.ai` names the provider in use. The keys belong to the whole install, not to one account.

AI post images call Google's Gemini image model through `generateImage` in `src/platform/ai/image.ts` (`POST https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent`, header `x-goog-api-key`, 4:3 frame, 60-second timeout) with the Gemini key saved in Settings, or `GEMINI_API_KEY`, and `GEMINI_IMAGE_MODEL` (default `gemini-3.1-flash-image`). Without a key the action is hidden. `generatePostImage` in `src/features/posts/images/ai-image.ts` checks the prompt, charges `postImage`, stores the image like an uploaded post photo and refunds a blocked, failed or timed-out image.

### An openmapseo.com account instead of own keys

An install runs on the keys of its owner. An admin can also connect an openmapseo.com account in Settings and choose what runs on it: map and search data, AI texts, AI images, each on its own. Those reads then run on openmapseo.com and spend the credits of that account. The first connection turns it on only for the services without a key, and nothing in the app needs it. It works with `BILLING=off` only, because an install that counts credits of its own would charge twice. `SERVES_INSTALLS` in `src/platform/hosted/role.ts` is true only on openmapseo.com, so that server never offers the connection to itself.

`src/platform/hosted/` holds the client:

| File | What it holds |
| --- | --- |
| `state.ts` | What the server knows without asking: connected or ended, the chosen services, the balance and the prices. `usesHosted("data")` picks the provider in `dataForSeoCredentials`, `textAi` and `imageAi`, and there is no silent way back to an own key |
| `connection.ts` | Three rows of `Config`: `hosted.connection` with the tokens, encrypted, `hosted.services` and `hosted.account` |
| `sign-in.ts` | The sign-in with OAuth and PKCE. It needs an `https` or loopback address to come back to. Any other install pastes an API key of the account that has the permission `install` |
| `request.ts` | One request with the token. It renews the access token once for all callers, never follows a redirect, and uses a token only at the address it was made for |
| `account.ts` | Reads the name, the balance, the prices and the discount when a screen opens, at most every 30 seconds, and every hour in `scheduled-runs` |
| `runs.ts`, `paid-scope.ts` | The paid runs, below |
| `providers.ts` | The data, text and image calls |

`src/features/hosted/` holds the connection, the choice and the screens. The address is `https://openmapseo.com`, and `OPENMAPSEO_HOSTED_URL` changes it only to a server on the same machine.

**A paid run.** openmapseo.com charges for a function, not for a call. The install opens a run (item, quantity, the price that the person saw, and a reference), sends the calls with the id of that run, and closes it. openmapseo.com decides the price, which calls the item covers and how many, and the credits that go back when nothing useful arrived. The install cannot ask for credits back.

`src/features/gbp/charges.ts` decides where a charge goes. `chargedWork` opens a scope (`AsyncLocalStorage`), `bookCharge` opens the run in it, the provider clients take the run from it, and the end of the scope closes the run. Two requests at the same time never see the run of each other. `askThenPay` is for a function that pays after its answer: the first provider call opens the run. Work that ends in a later request keeps its run open with `keepRunOpen` and goes on with `resumeCharge`. No movement is written to the credits of the install.

The reference of a run is the SHA-256 of the account and the charge reference, so it says nothing about the business. A repeated request with an open reference pays nothing again.

A run that cannot open (the service is down, a limit, a price that nobody saw) ends the read like a provider that did not answer, and costs nothing. `noteProblem` in `account.ts` keeps the reason, and the app layout shows it above the screen for 15 minutes. `redraw.ts` draws the screen again when an answer changes that notice or the balance.

**The HTTP contract.** The base is `https://openmapseo.com/api/gateway/v1`, with `Authorization: Bearer` and an OAuth access token or an account API key that has the `install` permission.

| Call | What it does |
| --- | --- |
| `GET /account` | Name, email, balance, `active`, `buy_credits_url`, the prices and the discount |
| `POST /runs` | Opens a run: `item` (a name of the price list in [`account-api.md`](account-api.md)), `quantity`, `reference`, `credits`, `again`, and `purpose` for a text |
| `POST /runs/resume` | Finds the open run of a `reference` |
| `POST /runs/<id>/close` | Ends a run and says how many credits stayed (`charged`) and came back (`returned`) |
| `POST /data/<endpoint>` | A DataForSEO endpoint with its task list. The answer has the DataForSEO form |
| `GET /data/<endpoint>/task_get/<id>` | The result of a task that this account posted |
| `POST /text`, `POST /image` | One AI text (`system`, `user`, `max_tokens`) or image (`prompt`, `references`) |

The provider calls name their run in the header `X-Gateway-Run`. An error is `{"error": {"code", "message"}}`, also under a 200, because a long answer starts before its result is known.

## Credits

Every charge and refund goes through `src/features/gbp/charges.ts`, which sends it to openmapseo.com when the read runs there and to the ledger of the install otherwise. `bookCharge` in `src/features/gbp/record.ts` is that ledger. It refuses anything that is not a real read (`source: "real"`), locks the balance row, and writes one `CreditMovement` per reference, so a repeated request is not charged twice. Sample data never calls it. Only connecting a profile and profile protection debit inside a transaction of their own.

| Read | Price item | Credits |
| --- | --- | --- |
| Connect a profile | `conectar` | 0 |
| Profile health | `saude` | 3 |
| Ranking grid, standard level | `gradePonto` | 1 for every 3 points, rounded up once per grid, so a 7 by 7 grid is 17 |
| Ranking grid, premium level | `gradePontoPremium` | 2 per point, so a 7 by 7 grid is 98 |
| Ranking grid, ultra level | `gradePontoUltra` | 4 per point, so a 7 by 7 grid is 196 |
| Quick pre-analysis | `preAnaliseRapida` | 2 |
| Full pre-analysis | `preAnaliseCompleta` | 5 |
| Business search by name and city, charged only when it finds a match | `businessSearch` | 1 |
| Competitors | `concorrentes` | 15 |
| Keyword gap | `lacunaPalavras` | 5 |
| Citations | `citacoes` | 8 |
| Google ranking | `posicaoOrganica` | 3, times the quantity read |
| Question search, charged only when Google shows questions or related searches | `questionSearch` | 3 |
| Domain overview | `dominioVisao` | 7 |
| Domain backlinks | `dominioBacklinks` | 15 |
| AI overview | `visaoIaBusca` | 2, times the quantity read |
| Review reply draft with the install's AI key | `rascunhoIaNossa` | 1 |
| AI post image, charged only when the image is made | `postImage` | 19 |
| Lead search | `leads` | 25 |

`CURRENT_PRICE` has more rows than this table. `PENDING_INCREASES` stores proposed prices that are not charged.

### Results that do not arrive

The credits of a result that was not delivered go back to the balance. This part is about the ledger of the install; openmapseo.com decides on its own runs. `chargedWork` in `src/features/gbp/charged-work.ts` owns the steps: it books the charge, runs the work that reads and stores the result, and gives the credits back when that work throws or answers `ok: false`. A request whose reference is already paid is charged 0, so it never gives back the charge of another request. `src/features/gbp/credit-charge.ts` has the two usual charges: `creditCharge` refuses a key that is already paid, and `repeatableCharge` runs the work again for free.

When the server stops in the middle of a read, nobody is left to give the credits back. `refundInterruptedCharges` in `src/features/gbp/interrupted-charges.ts` does it every hour, for charges that are more than an hour old. The first part of a reference is the kind of the charge, and `RECOVERY` in `src/features/gbp/charge-kinds.ts` says what the job does with each kind:

| Recovery | What the job does |
| --- | --- |
| `stored-result` | Looks for the row with the result of each charge of the last 7 days, and gives the credits back when there is none |
| `open-run` | No row proves the delivery, so the charge opens a `paid-run` row in `api_idempotency` and the delivery deletes it. The job gives back the runs that are still open |
| `retried` | Nothing: the next hourly run finishes the same work with the same charge |
| `charged-last` | Nothing: the charge is the last step |
| `unknowable` | Nothing: a stop in the middle of a send looks the same as an email that was sent, so the charge stays |

`CHARGED_AS` in the same file gives each price item its kinds. A price item without an entry does not compile, and neither does a charge whose reference is of another kind. The test in `src/features/gbp/paid-features/` runs every kind of charge, except connecting a profile, profile protection and automatic replies, with the provider down, with a save that fails, with a repeated key and with a server that stops. A new kind does not compile until it has an entry there.

## Selling is not here

This app takes no payments. It has no checkout, no plan, no receipt and no locked screen. `BILLING` says only if the app counts credits (`isBillingOn` in `src/platform/credits/mode.ts`):

| `BILLING` | What a paid read costs | New account | `/app/purchase` |
| --- | --- | --- | --- |
| `off` (the default of Docker) | Nothing, or credits of a connected openmapseo.com account | Opens | Says that reads are free, or shows the credits of the openmapseo.com account |
| empty, or any other value | Credits of the account, and it is refused when they end | Opens with 0 credits | Shows the balance, and tells an administrator how to add credits |

`scripts/adjust-credits.mjs` (`npm run credits:adjust`) is the only way to give an account new credits. It writes one movement of the type `ajuste` per reason, so a repeated command adds nothing.

openmapseo.com sells credits, so some code has to ask about sales. It asks `src/platform/selling/`, where every answer is neutral. openmapseo.com replaces these files with its own:

| File | What it answers here |
| --- | --- |
| `src/platform/selling/account.ts` | No account is locked, every account has paid and none is on hold. `hasLivePlan` reads the plans that an install sold before, and an account with a live one cannot be deleted, because the app cannot cancel it |
| `src/platform/selling/discount.ts` | There is no discount |
| `src/platform/selling/screens.tsx` | Empty pieces of screens |
| `src/platform/selling/visit.ts` | Remembers nothing about an offer |
| `src/features/account-api/tools/purchase-tools.ts` | There are no tools that buy |
| `src/features/mcp-auth/instructions.ts` | The steps of a new person, without buying |
| `src/app/app/purchase/page.tsx` | The table above |
| `src/app/activate/page.tsx` | Goes to `/app` |
| `src/platform/selling/guard-exceptions.ts` | For the guard test: the files that may read an account without the lock |

The lint rule `local/no-selling` (`scripts/no-selling-rule.mjs`) stops payment code from coming back.

**An install that sold credits with its own Stripe key.** The balances, the movements and the tables of past sales (`CreditTopUp`, `StripeEvent`, `PaymentReversal`, `PaymentDispute`, `BillingSubscription`, `StripeCustomer`) stay, and nothing writes to the last six. They stay in the schema because the schema push drops a table without a model. When a Stripe key is still set, the app warns at start that nothing reads it. `README.md` says what to do before the update.

## Data

`Config` and `Account` are in `prisma/schema.base.prisma`. The other models are in `prisma/models/`, one file for each subject. These have a relation on `Account`:

```mermaid
erDiagram
  Account ||--o{ User : users
  Account ||--o{ TeamInvite : teamInvites
  Account ||--o| AgencyBrand : agencyBrand
  Account ||--o{ ConnectedAccount : connectedAccounts
  Account ||--o{ AiKey : aiKeys
  Account ||--o{ AccountApiKey : accountApiKeys
  Account ||--o{ GoogleProfile : googleProfiles
  Account ||--o{ GoogleLocation : googleLocations
  Account ||--o{ HealthReading : healthReadings
  Account ||--o{ GridReading : gridReadings
  Account ||--o{ ScheduledRun : scheduledRuns
  Account ||--o{ GridCampaign : gridCampaigns
  GridCampaign ||--o{ GridCampaignRun : runs
  Account ||--o{ CompetitorReading : competitorReadings
  Account ||--o{ KeywordGapReading : keywordGapReadings
  Account ||--o{ CitationCheck : citationChecks
  Account ||--o{ QuestionSearch : questionSearches
  Account ||--o{ DomainAnalysis : domainAnalyses
  Account ||--o{ OrganicRank : organicRanks
  Account ||--o{ AiOverviewCheck : aiOverviewChecks
  Account ||--o{ EngineAnalysis : engineAnalyses
  Account ||--o{ LeadSearch : leadSearches
  Account ||--o| CreditBalance : creditBalance
  Account ||--o{ CreditMovement : creditMovements
  Account ||--o{ CreditTopUp : creditTopUps
  Account ||--o{ StripeEvent : stripeEvents
  Account ||--o{ ProviderCall : providerCalls
```

These carry an account id without a relation on `Account`: `OfferList`, `SiteAudit`, `ClientReport`, `ReportSchedule`, `AlertPreference`, `ProfileWatch`, `ProfileAlert`, `GridCampaignRun` (it also goes with its campaign).

`ProfileAccess` ties a user to a profile. `AuthSession`, `AuthAccount` and `AuthVerification` are the Better Auth tables for sign-in; the `AuthOAuth*` tables hold the MCP agents (clients, consents, hashed tokens). `PasswordToken`, `AccessAttempt` and the `OAuth*` tables of the old sign-in are no longer read and stay only so an older release can still start. These are not tied to an account: `Config`, `StoredFile`.

## Automatic review replies

Off by default and set per profile (`ReviewAutoReply`), on `/app/reviews/all` or with `set_review_auto_reply`. A profile that is on answers each review written from turn-on, with the same draft, charge and publish code as the approval queue.

| `ProfileReview.autoState` | Meaning | Leaves it when |
| --- | --- | --- |
| null | Automatic replies did not touch the review. | An hourly run picks up a new review with no reply and no draft. |
| `working` | The run owns the review: it reads it again on Google, drafts, checks the text and publishes. | The reply is on Google, or a reason stops it. |
| `published` | `autoText` and `autoAt` hold what went out and when. | Never. |
| `held` | `autoReason` says why it is left for a person. | Never. |

- **One reply, one charge.** The charge reference is `review-auto:<row id>`, so a run that starts again after a crash uses the same charge. A row left in `publishing` is compared with the live reply on Google before anything is sent.
- **Turn-off.** The setting is read again right before the send. Reviews that wait go to `held` with `turned_off`, and an open charge with no draft is refunded.
- **Output check.** A draft that is empty, over 1,200 characters, has an email address or a link, or has a phone number that is not the profile's own is refunded and held. Links to the profile's own site are refused too, because many sites share a host such as instagram.com.
- **Low ratings.** A review of 1 or 2 stars is held with `low_rating` before any draft or charge, and a person answers it.
- **Bounds.** Up to 10 replies per profile per hourly run, no review older than 7 days, and 6 attempts per review with a growing wait.
- **Paused.** A higher price than the accepted one, a broken Google connection, no AI or no credits stop the profile and show the reason. Nothing goes out from the free template.
- **Speed.** A reply goes out in the first hourly run after the review is fetched: within about 7 hours with the default fetch, 25 with the daily one. With the fetch off, only reviews that someone fetches by hand are answered.

## Routes

Entry: `/`, which only redirects. `/pt` and `/es` prefix `/`, `/login` and `/signup` for Portuguese and Spanish.

Account pages: `/setup`, `/login`, `/signup`, `/invite/[token]`, all with "Continue with Google"; `/login` and `/signup` also take an email and then the six-digit code sent to it; and `/signed-in`, where every sign-in lands before it sends the person on. `/activate` only goes to `/app`.

Signed-in pages under `/app`: `profile`, `health`, `reviews`, `reviews/analyze`, `review-card`, `posts`, `posts/analyze`, `grid`, `competitors`, `keywords`, `categories`, `rankings`, `citations`, `site-audit`, `domain`, `search-console`, `ai-overview`, `insights`, `alerts`, `leads`, `pre-analysis`, `reports`, `locations`, `products`, `services`, `connections`, `connections/businesses`, `extension`, `team`, `brand`, `brand/profile`, `account`, `settings`, `purchase`, `report-bug`.

Public client report: `/report/[token]` and `/report/[token]/pdf`. A report with a password asks for it first. Public rank grid: `/grid/[token]` and `/grid/[token]/pdf`, while the grid has a share link; the owner downloads the same PDF at `/app/grid/[id]/pdf`. All of them are `noindex`, and an unknown or revoked token answers 404.

API routes:

- `/api/health`: 200 when the database answers.
- `/api/account/mcp` and `/api/account/v1`: the account API, described in [`account-api.md`](account-api.md). Every tool runs through `runAccountAction` in `src/features/account-api/run.ts`, which first checks that the person who created the key is still an owner or a manager of the account. A tool that only an owner may use declares `permission: "gerirEquipe"`; one that declares nothing is open to both. A tool adds a check of its own only when it is stricter than that or about one profile.
- `/api/auth/[...all]`: Better Auth, with Google sign-in (`/api/auth/sign-in/social`, `/api/auth/callback/google`), sign-out and the OAuth server for MCP agents (`/api/auth/oauth2/*`). The public `/oauth/authorize`, `/oauth/token`, `/oauth/register` and `/oauth/revoke` forward to it.
- `/api/app/connect/[target]` and `/api/app/connect/[target]/callback`: OAuth connections.
- `/api/cron/scheduled-runs` (hourly: grid campaigns, the profile-health schedules and the scheduled AI visibility checks, each due check run once per slot; each call opens the campaign runs that are due, then runs their grids round robin across accounts, up to 400 grids, 4 at a time, and starts no new grid after 45 minutes, so it ends before the next hourly call, or after 50 seconds on Vercel, which stops a request at 300 seconds; a grid that is not done stays queued for the next call; the same call also fetches the Google reviews of every connected account whose automatic fetch is due, every 6 hours by default or daily, up to 100 accounts per call with a per-account lock and a time budget, adding new reviews to the all-profiles list and sending the new-review alert; then it answers the new reviews of every profile with auto reply on, see [Automatic review replies](#automatic-review-replies); it also returns the credits of work that was charged more than an hour ago and never delivered its result, which happens when the server restarts in the middle of it, see [Results that do not arrive](#results-that-do-not-arrive)), `/api/cron/profile-alerts` (every 2 hours), `/api/cron/client-reports` (daily: monthly client reports, and the insights history backfill that stores each connected business's daily performance and one month of search terms per call) `/api/cron/scheduled-posts` (every 5 minutes: publishes approved posts whose scheduled time has come, once each, retrying Google outages up to 3 times and looking for the post on Google first when an earlier try got no answer, and retries webhook, Slack and Discord deliveries that are due) and `/api/cron/profile-protection` (hourly: renews the monthly charge of each protected profile, compares it with its approved version, records each difference and alerts, and restores differences on profiles with automatic restore, up to 5 a day per profile). Each needs `Authorization: Bearer <CRON_SECRET>` and answers 401 without it.
- `/api/extension/start` and `/api/extension-download`: the Chrome extension. The download carries the address and the prices of this server. The extension shows two buttons, quick and full analysis, above the name of an open business profile on Google Maps or on top of the business panel of Google Search, and nothing on any other page. A click calls `POST /api/extension/start` with the session of the person signed in to the app in the same browser. The answer is the address of `/app/pre-analysis` with a signed ticket that lasts two minutes and starts that analysis once, for that account, business and depth. Without a ticket the page opens filled in and waits for a click, so a plain link never spends credits.
- `/api/extension/[action]`: the pairing code routes that extension 0.3.0 and older use. `POST /api/extension/leads` stores a Google Maps result list that the extension read in the browser (at most 120 businesses, deduplicated by CID, Place ID or name and address) as a free lead list with source `extension`; it shows in `/app/leads` and in `list_lead_searches`. A code works for 7 days at most, and only while the person who asked for it is in the account with a role that may write. A code stored without a person, such as one from before the person was recorded, only has the 7 days. Each account may send 120 `profile`, 60 `leads` and 10 `report` calls an hour. The next one gets 429 with `code: "rate_limited"` and `Retry-After`. A repeated `profile` lookup within 10 minutes gets the last answer again, without a new call to DataForSEO.
- `/api/app/image`, `/api/profile/photo`, `/api/uploads/[...path]`: images and uploaded files.
