# Architecture

This page describes the code that runs today. Credit prices are the catalog in `src/features/gbp/prices.ts` (`CURRENT_PRICE`). Every charge and every shown price goes through `listPrice` and `quote` in that file, which apply the discount from `src/features/billing/discount.ts` (`CREDIT_DISCOUNT_PERCENT`, `CREDIT_DISCOUNT_UNTIL`) to the total of a read. With `BILLING=off` every price is 0.

Related pages: [`decisions.md`](decisions.md) has the decision records, [`scale-architecture.md`](scale-architecture.md) the deployment topology and its limits, [`hosted.md`](hosted.md) the settings of the hosted service, [`account-api.md`](account-api.md) the API reference and [`DESIGN.md`](../DESIGN.md) the visual system. `src/docs.test.ts` fails when a screen, route, model, price or file path here no longer matches the code.

## Code layout

| Folder | What lives there | May import from |
| --- | --- | --- |
| `src/app/` | Next.js routes only: pages, layouts and route handlers. Each reads the request, calls a feature and renders. | `features`, `platform`, `ui`, `demo` |
| `src/features/` | One folder per product feature: screens, server actions (`actions.ts`), logic, database access (`store.ts`), styles and tests. | other features, `platform`, `ui`, `demo` |
| `src/platform/` | Shared infrastructure: `auth`, `db`, `i18n`, `crypto`, `dataforseo`, `google-business`, `ai`, `cron`, `observability`, email and uploads. | `platform`. The sign-in, Google and DataForSEO clients still import a few features, such as `connections` and `gbp`. New code should not add more. |
| `src/ui/` | The app shell (`src/ui/app/`), shared states (`src/ui/state/`) and global styles (`src/ui/styles/`). | `platform`, `features` |
| `src/demo/` | Sample data and components of the public demo. | `features`, `platform`, `ui` |
| `site/` | The public site, an Astro app that renders the same text and data as the public pages in `src/app/(site)/`. It has its own layouts, styles and browser scripts. | `src/`, `messages/` |
| `prisma/models/` | The database schema, one file per domain. | |
| `messages/` | User-facing text in English, Portuguese and Spanish, with the same keys. | |
| `scripts/` | Start, setup, database, backup, credit adjustment, tests, comment check and a capture of the public site for before and after comparisons. | `src/platform/db/`, `src/platform/observability/` |
| `extension/` | The Chrome extension, with its own `package.json` and tests. | nothing in `src/` |

A server action or a route handler is the boundary: it checks the session or the key, parses the input and hands typed values to the feature. Logic that needs no database sits in its own file next to `store.ts`, so its tests run without one.

`npm run lint` keeps files small. A source file has at most 400 lines and a function at most 150; a test file has at most 600 lines. The limits are in `eslint.config.mjs`.

## Overview

```mermaid
flowchart LR
  browser[Browser]
  agent["Agent or script, oms_ key"]
  extension[Chrome extension]
  next[Next.js]
  site["Astro site, 127.0.0.1:SITE_PORT"]
  app["/app"]
  api["/api"]
  prisma[Prisma client]
  database["SQLite file dados/app.db or Postgres"]
  dfs["DataForSEO, through Monid"]
  google["Google OAuth, Business Profile, Search Console, PageSpeed"]
  stripe["Stripe, test or live mode"]
  mail["Resend or the outbox folder"]
  ai[Anthropic]
  cron["Cron: docker agenda service or your crontab"]

  browser --> next
  agent --> api
  extension --> api
  cron --> api
  next -->|public pages| site
  next --> app
  next --> api
  app --> prisma
  api --> prisma
  prisma --> database
  app --> dfs
  app --> google
  app --> stripe
  app --> ai
  app --> mail
```

`npm start` and the Docker image run `scripts/start.mjs`, which starts two processes: the Astro server in `site/dist/` on `127.0.0.1` at `SITE_PORT` (4321 by default, never published), then `next start`. When either process exits, the script stops the other and exits, so the container restarts both.

Every request reaches Next.js first. For a public page, `src/middleware.ts` sets the `x-openmapseo-site` header, a rewrite in `next.config.ts` sends the request to `/site-page` (`src/app/site-page/route.ts`), and that route returns the page from the Astro server. The list of pages is `SITE_PAGES` in `src/features/site/site-server.ts`. A signed-in visitor gets `/pricing` from Next.js. When `SITE_PORT` is not set, as in `npm run dev` or a plain `next start`, the pages in `src/app/(site)/` answer instead.

`/` shows the landing when a user exists and the visitor is logged out. It redirects to `/setup` when there is no user, and to `/app` when the visitor is logged in. Until the first user exists, `/login` also redirects to `/setup`. `/google-business-profile` permanently redirects to `/` in one hop, and `/pt/google-business-profile` and `/es/google-business-profile` to `/pt` and `/es`.

`scripts/db.mjs` joins `prisma/schema.base.prisma` and every file in `prisma/models/` into `prisma/schema.prisma`, generates the Prisma client into `src/generated/prisma` and pushes the schema to the database. The provider is `sqlite` or `postgresql`, chosen from `DATABASE_URL`. The local default in `.env.example` is `file:./dados/app.db`. Money columns are integer cents, and provider costs are integer micro-dollars.

With Docker Compose, the one-shot `prepare` service pushes the schema (`scripts/db.mjs --no-generate`) before the app starts. Compose stops and recreates the old `sistema` container before it starts `prepare`, so a deploy with a new image has a short window with no app, and the push does not run while the old container serves. Plain Compose has no start-first update, so this window stays until deploys move to a rolling update. The app depends on `prepare` with `required: false`. When the push fails, for example on a change that would lose data, `prepare` exits 1, `scripts/report-failure.mjs` sends one event tagged `job: prepare` to the error tracker, and Compose logs a warning and starts the new app anyway. The site stays up, but the database keeps the previous schema, so a screen that reads a new table or column fails, and those errors also reach the tracker, until the schema change is fixed and deployed again. `docker compose logs prepare` shows the cause.

Background jobs report failures through `reportJobError` in `src/platform/observability/jobs.ts`, which sends them to the same tracker as request errors (`SENTRY_DSN`) with the job name and the account id as tags. Each cron route also reports a run that throws and answers 500. Tokens, keys and email addresses are masked in the message and the stack before they leave the server.

Secrets saved in the app (API keys, OAuth tokens) are encrypted with a key derived from `APP_SECRET`. When `APP_SECRET` is empty, `src/platform/crypto/secret.ts` writes a random secret to `dados/.segredo` and uses it.

## Provider calls

Every DataForSEO call goes through `callDataForSeo` in `src/platform/dataforseo/client.ts`. With `MONID_API_KEY` set, `src/platform/dataforseo/monid.ts` sends each task as a Monid run (`POST https://api.monid.ai/v1/run`, provider `dataforseo`) and wraps the run's `output`, which is DataForSEO's `tasks[0].result`, back in a DataForSEO response, so the features read it unchanged. Monid serves Maps and organic results live only, so the task queue runs those live; reviews and posts come back as runs the app polls by run id. Without `MONID_API_KEY`, calls go to `https://api.dataforseo.com/v3/` with `DATAFORSEO_LOGIN` and `DATAFORSEO_PASSWORD`. Paid calls write a `ProviderCall` row with the DataForSEO endpoint, the HTTP status, the run or task id and the cost the provider reported.

Connecting a profile runs in `connectProfile` in `src/features/gbp/record.ts`. When DataForSEO access is set (`MONID_API_KEY`, or both DataForSEO variables) and the lookup has a query, it calls `business_data/google/my_business_info/live`. Connecting quotes `conectar`, which is 0 credits. If the lookup fails, the card keeps the typed fields.

Review reply drafts use the Anthropic key in `ANTHROPIC_API_KEY`, or an AI key the account saved (`AiKey`).

AI post images call Google's Gemini image model through `generateImage` in `src/platform/ai/image.ts` (`POST https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent`, header `x-goog-api-key`, 4:3 frame, 60-second timeout) with `GEMINI_API_KEY` and `GEMINI_IMAGE_MODEL` (default `gemini-2.5-flash-image`). Without the key the action is hidden. `generatePostImage` in `src/features/posts/ai-image.ts` checks the prompt, charges `postImage`, stores the image like an uploaded post photo and refunds a blocked, failed or timed-out image.

## Credits

`spendCredits` in `src/features/gbp/record.ts` is the debit used by every paid read. It refuses anything that is not a real read (`source: "real"`), locks the balance row, and writes one `CreditMovement` per reference, so a repeated request is not charged twice. Sample data never calls it.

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
| Themes in a competitor's reviews | `competitorReviewThemes` | 6 |
| Keyword gap | `lacunaPalavras` | 5 |
| Local keywords | `palavrasLocal` | 72 |
| Keyword search volume | `palavrasVolume` | 18 |
| Categories, by keyword or by profile | `categoriasPalavra` | 5 |
| Citations | `citacoes` | 8 |
| Google ranking | `posicaoOrganica` | 3, times the quantity read |
| Domain overview | `dominioVisao` | 7 |
| Domain backlinks | `dominioBacklinks` | 15 |
| Review analysis | `avaliacoesPor100` | 2 for every 100 reviews asked for |
| Post analysis | `posts` | 5 |
| Hotel reviews | `hotelAvaliacoes` | 3 |
| AI overview and ChatGPT | `visaoIaBusca` | 2, times the quantity read |
| Claude answer | `aiAnswerClaude` | 8 |
| Perplexity answer | `aiAnswerPerplexity` | 3 |
| Text written with the install's AI key: review replies, posts, descriptions, prompts, keyword ideas and review themes | `rascunhoIaNossa` | 1 |
| AI post image, charged only when the image is made | `postImage` | 11 |
| Lead search | `leads` | 25 |
| Profile protection, watch only | `monitorMes` | 10 a month per profile |
| Profile protection with automatic restore | `protecaoMes` | 12 a month per profile |
| Review card of a connected profile | `cardProprio` | 0 |

The table has every item the app shows in its price table (`src/features/billing/price-table.ts`). `CURRENT_PRICE` also has items that nothing charges today. `PENDING_INCREASES` stores proposed prices that are not charged.

## Payments

Stripe is used only when billing is on. `STRIPE_MODE` picks the mode in `src/features/billing/stripe/key.ts`: empty or anything other than `live` accepts only `sk_test_` and `rk_test_` keys, and `live` accepts only `sk_live_` and `rk_live_` keys. A key from the other mode is refused. The settings are in [`hosted.md`](hosted.md).

The app sells two offers from `src/features/billing/offer.ts`. A monthly plan gives 1,250 credits for US$ 20, 4,000 for US$ 50 or 10,000 for US$ 100. A one-time purchase takes any whole amount from US$ 10 to US$ 1,000 at the rate of the US$ 20 plan. The account API also sells the four packs in `APPROVED_PACKS`: US$ 7 for 350 credits, US$ 20 for 1,250, US$ 50 for 4,000 and US$ 100 for 10,000. Checkout refuses anything else. The webhook is `POST /api/stripe/webhook`; it credits only events from the configured mode, and a repeated event adds nothing. A refund or a dispute takes back unused credits, as [`hosted.md`](hosted.md) describes.

## Data

Every model is in `prisma/models/`, one file per domain. `Account` is the tenant that owns the business data.

| File | Domain | Models |
| --- | --- | --- |
| `account.prisma` | The tenant, its people and their access | `Account`, `User`, `ProfileAccess`, `TeamInvite`, `PasswordToken` |
| `system.prisma` | Settings and files of the install | `Config`, `StoredFile`, `AccessAttempt` |
| `auth.prisma` | Sign-in and the OAuth server for MCP agents | `AuthSession`, `AuthAccount`, `AuthVerification`, `AuthOAuthClient`, `AuthOAuthResource`, `AuthOAuthClientResource`, `AuthOAuthRefreshToken`, `AuthOAuthAccessToken`, `AuthOAuthConsent`, `AuthOAuthClientAssertion`, `OAuthClient`, `OAuthGrant`, `OAuthCode`, `OAuthToken` |
| `integrations.prisma` | Connected networks, keys, API replays, data feeds and webhooks | `ConnectedAccount`, `AiKey`, `AccountApiKey`, `ApiIdempotency`, `DataFeedToken`, `WebhookEndpoint`, `WebhookDelivery` |
| `business-profiles.prisma` | Google profiles, their health, alerts, protection and edits | `GoogleProfile`, `GoogleLocation`, `HealthReading`, `AlertPreference`, `ProfileWatch`, `ProfileAlert`, `ProfileProtection`, `ProfileChange`, `ProfileEdit`, `ProfileRecommendation` |
| `reviews.prisma` | Google reviews and their themes | `ProfileReview`, `ReviewSync`, `ReviewAutoSync`, `ReviewSentiment` |
| `grids.prisma` | Ranking grids, campaigns and schedules | `GridReading`, `GridCampaign`, `GridCampaignRun`, `ScheduledRun` |
| `research.prisma` | Competitors, keywords, rankings, domains, leads, citations and site audits | `CompetitorReading`, `KeywordGapReading`, `KeywordList`, `OrganicRank`, `DomainAnalysis`, `EngineAnalysis`, `LeadSearch`, `CitationCheck`, `CitationListing`, `SiteAudit`, `SiteCrawl` |
| `ai-visibility.prisma` | AI answers, prompts and schedules | `AiOverviewCheck`, `AiGridRun`, `AiPromptSet`, `AiVisibilitySchedule` |
| `insights.prisma` | Performance history from Google | `InsightsDay`, `InsightsMonth`, `SearchTermMonth` |
| `billing.prisma` | Credit ledger, Stripe and provider costs | `CreditBalance`, `CreditMovement`, `CreditTopUp`, `StripeEvent`, `StripeCustomer`, `BillingSubscription`, `PaymentReversal`, `PaymentDispute`, `ProviderCall` |
| `content.prisma` | Scheduled posts and offers | `ScheduledPost`, `OfferList` |
| `agency.prisma` | Agency brand, clients, reports, pre-analyses and proposals | `AgencyBrand`, `AgencyClient`, `AgencyClientLocation`, `ClientReport`, `ReportSchedule`, `PreAnalysisSnapshot`, `Proposal` |

Models with a relation on `Account` are deleted with it. These carry an account id without that relation: `OfferList`, `SiteAudit`, `ClientReport`, `ReportSchedule`, `AlertPreference`, `ProfileWatch`, `ProfileAlert`, `GridCampaignRun`, `AgencyClient`, `AgencyClientLocation`, `InsightsDay`, `InsightsMonth`, `SearchTermMonth` and `AiVisibilitySchedule`. `src/features/account/delete-account.ts` deletes them by hand, from the list in `src/features/account/unrelated-models.ts`. The relations of the main models are drawn in [`scale-architecture.md`](scale-architecture.md#data-model-map).

`ProfileAccess` ties a user to a profile. `AuthSession`, `AuthAccount` and `AuthVerification` are the Better Auth tables for sign-in; the `AuthOAuth*` tables hold the MCP agents (clients, consents, hashed tokens). `PasswordToken`, `AccessAttempt` and the `OAuth*` tables of the old sign-in are no longer read and stay only so an older release can still start. These are not tied to an account: `Config`, `StoredFile`.

## Routes

Public pages: `/`, `/features`, `/features/[slug]`, `/pricing`, `/demo`, `/demo/[screen]`, `/docs`, `/docs/[slug]`, `/blog`, `/blog/[slug]`, `/tools/review-goal`, `/privacy`, `/terms`. Portuguese and Spanish use the same paths under `/pt` and `/es`. `src/app/robots.ts` points at `/sitemap.xml`, and `/og/[locale]/[[...path]]` draws the share image of each public page.

Account pages: `/setup`, `/setup/[step]`, `/login`, `/signup`, `/invite/[token]`, all with "Continue with Google"; `/login` and `/signup` also take an email, whose link opens `/login/link`; and `/signed-in`, where every sign-in lands before it sends the person on. With billing on, an account that has not bought credits stays on `/activate` and `/activate/account`. MCP agents use `/oauth/consent`, `/oauth/connected`, `/oauth/sign-in` and `/oauth/google`; [`mcp-sign-in.md`](mcp-sign-in.md) describes that flow.

Signed-in pages under `/app`, which is the home screen:

| Group | Pages |
| --- | --- |
| Profile | `profile`, `health`, `insights`, `products`, `services`, `categories`, `profile-protection`, `profile-protection/[profileId]`, `alerts`, `alerts/webhooks` |
| Reviews and posts | `reviews`, `reviews/all`, `reviews/queue`, `reviews/analyze`, `reviews/themes`, `review-card`, `posts`, `posts/analyze` |
| Rankings and research | `grid`, `campaigns`, `campaigns/new`, `campaigns/[id]`, `rankings`, `competitors`, `keywords`, `keyword-lists`, `domain`, `site-audit`, `search-console`, `citations`, `citations/build` |
| AI visibility | `ai-overview`, `ai-overview/grid`, `ai-overview/prompts` |
| Clients and sales | `clients`, `locations`, `reports`, `leads`, `pre-analysis`, `prospect-proposals`, `brand` |
| Account | `account`, `team`, `connections`, `connections/businesses`, `extension`, `credits`, `purchase`, `settings`, `report-bug` |

`/present` shows a pre-analysis or a proposal as slides, for a meeting. It needs a session too.

`account/configuracoes` is an old address that redirects to `settings`. Any other path under `/app` answers the app's own 404 (`[...missing]`).

Downloads under `/app`, for the signed-in account only: `grid/[id]/pdf`, `prospect-proposals/[id]/pdf`, `citations/build/csv`, `credits/csv`, `keyword-lists/[id]/csv`, `locations/csv` and `site-audit/crawl-csv`.

Public client report: `/report/[token]` and `/report/[token]/pdf`. A report with a password asks for it first. Public rank grid: `/grid/[token]` and `/grid/[token]/pdf`, while the grid has a share link; the owner downloads the same PDF at `/app/grid/[id]/pdf`. Public proposal: `/proposal/[token]` and `/proposal/[token]/pdf`. Client panel: `/panel/[token]`. All of them are `noindex`, and an unknown or revoked token answers 404.

API routes:

- `/api/health`: 200 when the database answers.
- `/api/account/mcp` and `/api/account/v1/[[...path]]`: the account API, described in [`account-api.md`](account-api.md).
- `/api/auth/[...all]`: Better Auth, with Google sign-in (`/api/auth/sign-in/social`, `/api/auth/callback/google`), sign-out and the OAuth server for MCP agents (`/api/auth/oauth2/*`). The public `/oauth/authorize`, `/oauth/token`, `/oauth/register` and `/oauth/revoke` forward to it. The server's metadata is at `/.well-known/oauth-authorization-server/[[...path]]` and `/.well-known/oauth-protected-resource/[[...path]]`.
- `/api/app/connect/[target]` and `/api/app/connect/[target]/callback`: OAuth connections.
- `/api/cron/scheduled-runs` (hourly: grid campaigns, the profile-health schedules and the scheduled AI visibility checks, each due check run once per slot; each call opens the campaign runs that are due, then runs their grids round robin across accounts, up to 20 grids, 4 at a time, and starts no new grid after 50 seconds; a grid that is not done stays queued for the next call; the same call also fetches the Google reviews of every connected account whose automatic fetch is due, every 6 hours by default or daily, up to 100 accounts per call with a per-account lock and a time budget, adding new reviews to the all-profiles list and sending the new-review alert), `/api/cron/profile-alerts` (every 2 hours), `/api/cron/client-reports` (daily: monthly client reports, and the insights history backfill that stores each connected business's daily performance and one month of search terms per call), `/api/cron/scheduled-posts` (every 5 minutes: publishes approved posts whose scheduled time has come, once each, retrying Google outages up to 3 times, and retries webhook, Slack and Discord deliveries that are due) and `/api/cron/profile-protection` (hourly: renews the monthly charge of each protected profile, compares it with its approved version, records each difference and alerts, and restores differences on profiles with automatic restore, up to 5 a day per profile). Each needs `Authorization: Bearer <CRON_SECRET>` and answers 401 without it.
- `/api/stripe/webhook`: Stripe events.
- `/api/extension/[action]` and `/api/extension-download`: the Chrome extension. `POST /api/extension/leads` stores a Google Maps result list that the extension read in the browser (at most 120 businesses, deduplicated by CID, Place ID or name and address) as a free lead list with source `extension`; it shows in `/app/leads` and in `list_lead_searches`.
- `/api/app/image`, `/api/profile/photo`, `/api/uploads/[...path]`: images and uploaded files.
- `/api/feed/[file]`: the account's data as CSV or JSON for spreadsheets and BI tools, behind a feed token.
- `/integrations/agent-skill.zip` and `/integrations/n8n/[file]`: the agent skill and the n8n templates, public files with no account data.
