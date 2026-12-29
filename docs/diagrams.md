# Diagrams

Four questions about how the app works, each with its drawing. They are for people who change the code. [`architecture.md`](architecture.md) has the details in words.

The drawings follow the code, and `src/platform/diagrams.test.ts` fails when one of them does not. After a change in `prisma/models/`, `docker/agenda.sh` or a cron route, run `DIAGRAMS=write npm test -- src/platform/diagrams.test.ts`: it draws [the data](#data) again and tells you what to correct by hand in the others.

openmapseo.com is this app plus billing, a website and other data providers. Those parts are not drawn here.

## System

What runs on your server, and who does it talk to?

```mermaid
flowchart LR
  person["Person in a browser"]
  agent["AI agent or script: API and MCP"]
  extension["Chrome extension"]

  subgraph server["Your server"]
    app["App (Next.js)"]
    agenda["agenda: the clock"]
    prepare["prepare: updates the tables at each deploy"]
    database[("Database")]
    files[("dados: files and secret")]
  end

  google["Google: sign-in, Business Profile, Search Console, PageSpeed"]
  dataforseo["DataForSEO: maps, search, listings"]
  ai["Anthropic, OpenAI or Gemini"]
  mail["Resend: email"]
  hooks["Webhooks, Slack, Discord"]
  streets["OpenStreetMap: addresses"]
  pages["Web pages that the audit reads"]
  hosted["openmapseo.com account: optional, instead of own keys"]

  person --> app
  agent --> app
  extension --> app
  agenda --> app
  prepare --> database
  app --> database
  app --> files
  app --> google
  app --> dataforseo
  app --> ai
  app --> mail
  app --> hooks
  app --> streets
  app --> pages
  app -.-> hosted
```

| Part | Where it is |
| --- | --- |
| App (Next.js) | [`docker-compose.yml`](../docker-compose.yml), service `sistema`. Screens and routes in [`src/app/`](../src/app/) |
| agenda: the clock | [`docker/agenda.sh`](../docker/agenda.sh) |
| prepare: updates the tables at each deploy | [`scripts/db.mjs`](../scripts/db.mjs) |
| Database | SQLite or Postgres, chosen in [`src/platform/db/db.ts`](../src/platform/db/db.ts) |
| dados: files and secret | Volume `dados` in [`docker-compose.yml`](../docker-compose.yml) |
| Person in a browser | [`src/platform/auth/session.ts`](../src/platform/auth/session.ts) |
| AI agent or script: API and MCP | [`src/features/account-api/run.ts`](../src/features/account-api/run.ts) |
| Chrome extension | [`extension/`](../extension/) and [`src/app/api/extension/`](../src/app/api/extension/) |
| Google: sign-in, Business Profile, Search Console, PageSpeed | [`src/platform/google-connection/`](../src/platform/google-connection/), [`src/platform/google-business/`](../src/platform/google-business/) and [`src/features/site-audit/speed.ts`](../src/features/site-audit/speed.ts) |
| DataForSEO: maps, search, listings | [`src/platform/dataforseo/client.ts`](../src/platform/dataforseo/client.ts) |
| Anthropic, OpenAI or Gemini | [`src/platform/ai/`](../src/platform/ai/) |
| Resend: email | [`src/platform/email-transport.ts`](../src/platform/email-transport.ts). Without a key, emails go to a folder |
| Webhooks, Slack, Discord | [`src/features/webhooks/`](../src/features/webhooks/) |
| OpenStreetMap: addresses | [`src/platform/geocode/`](../src/platform/geocode/) |
| Web pages that the audit reads | [`src/platform/outside/`](../src/platform/outside/) |
| openmapseo.com account: optional, instead of own keys | [`src/platform/hosted/`](../src/platform/hosted/) |

Left out: the optional Cloudflare tunnel, the optional error tracker (`SENTRY_DSN`) and the Telegram chat for bug reports.

## A paid read

What happens between the click and the result, and who gets the credits when something fails? The example is a rank grid. The other paid reads charge and give back the same way, through `chargedWork`.

```mermaid
sequenceDiagram
  actor caller as Person, agent or schedule
  participant app as App
  participant db as Database
  participant maps as Map data
  participant job as refund<br/>InterruptedCharges

  caller->>app: rank grid (business, keyword, size, key)
  break this key already has a reading
    app-->>caller: that reading, 0 credits
  end
  app->>db: lock the balance<br/>(CreditBalance)
  break the charge of this key is open
    app-->>caller: in progress, 0 credits
  end
  break the balance is too low
    app-->>caller: not enough credits
  end
  app->>db: charge<br/>(CreditBalance, CreditMovement)
  opt no earlier grid has the place
    app->>maps: where is it?<br/>(my_business_info)
  end
  app->>maps: every point<br/>(google/maps)
  opt some points failed
    app->>maps: those, once more<br/>(google/maps)
  end
  alt every point has an answer
    app->>db: save the reading<br/>(GridReading, GoogleProfile)
    app-->>caller: the grid
  else a point is missing, or the provider is down or late
    app->>db: give all credits back<br/>(CreditBalance, CreditMovement)
    app-->>caller: failed, 0 credits
  else the server stops in the middle
    job->>db: 1 to 2 hours later, no reading:<br/>give all credits back<br/>(CreditBalance, CreditMovement)
  end
```

The order was recorded from the real code with a pretend provider. `src/features/grid/paid-grid-diagram.test.ts` records it again in every test run and compares.

| Part | Where it is |
| --- | --- |
| Person, agent or schedule | [`src/features/grid/actions.ts`](../src/features/grid/actions.ts), [`src/features/account-api/`](../src/features/account-api/) and [`src/features/campaigns/scheduler.ts`](../src/features/campaigns/scheduler.ts) |
| App | [`src/features/grid/scan.ts`](../src/features/grid/scan.ts) reads, [`src/features/gbp/charged-work.ts`](../src/features/gbp/charged-work.ts) charges and gives back |
| Database | [`src/features/gbp/record.ts`](../src/features/gbp/record.ts) for credits, [`src/features/grid/store.ts`](../src/features/grid/store.ts) for the reading |
| Map data | [`src/features/grid/points-queue.ts`](../src/features/grid/points-queue.ts) |
| refundInterruptedCharges | [`src/features/gbp/interrupted-charges.ts`](../src/features/gbp/interrupted-charges.ts), called every hour by `scheduled-runs` |

- A key gets one charge. After the credits went back, the same key can be sent again and is charged again.
- The hourly job looks at charges between 1 hour and 7 days old. It finds a lost one because no `GridReading` has the reference of the charge.
- A scheduled grid does not wait for that job: the next worker gives the lost charge back and charges again, see [its states](#states-of-a-scheduled-grid).
- When the provider is down or takes more than 4 minutes, the app does not ask a second time.

Left out: the `ProviderCall` row with the cost of each call, the refusal before the charge when no provider key is set, and installs that read through an openmapseo.com account, where openmapseo.com keeps the credits.

## Scheduled work

What runs by itself, and when?

```mermaid
flowchart LR
  scheduled_runs["<b>scheduled-runs</b><br/>hourly at :07"]
  profile_alerts["<b>profile-alerts</b><br/>every 2 hours at :05"]
  client_reports["<b>client-reports</b><br/>every day at 12:30 UTC"]
  scheduled_posts["<b>scheduled-posts</b><br/>every 5 minutes"]
  profile_protection["<b>profile-protection</b><br/>hourly at :17"]

  scheduled_runs --> refreshHostedAccount["<b>refreshHostedAccount</b><br/>balance of the openmapseo.com account"]
  scheduled_runs --> runCampaigns["<b>runCampaigns</b><br/>rank grids that are due"]
  scheduled_runs --> runTrackings["<b>runTrackings</b><br/>health readings that are due"]
  scheduled_runs --> runDueAiSchedules["<b>runDueAiSchedules</b><br/>AI answers that are due"]
  scheduled_runs --> fetchAndAnswerReviews["<b>fetchAndAnswerReviews</b><br/>new reviews and automatic replies"]
  scheduled_runs --> refundInterruptedCharges["<b>refundInterruptedCharges</b><br/>credits of reads that never ended"]
  scheduled_runs --> deleteUnusedClients["<b>deleteUnusedClients</b><br/>agent sign-ins nobody used"]
  profile_alerts --> watchAll["<b>watchAll</b><br/>changes on Google profiles"]
  client_reports --> runScheduled["<b>runScheduled</b><br/>monthly reports by email"]
  client_reports --> backfillInsightsHistory["<b>backfillInsightsHistory</b><br/>older visits and calls"]
  scheduled_posts --> runDuePosts["<b>runDuePosts</b><br/>posts to publish on Google"]
  scheduled_posts --> retryDue["<b>retryDue</b><br/>webhooks that failed"]
  profile_protection --> runProtectionChecks["<b>runProtectionChecks</b><br/>compare with the approved version"]
```

The times are in [`docker/agenda.sh`](../docker/agenda.sh). Each box on the left is a route in [`src/app/api/cron/`](../src/app/api/cron/), and each box on the right is a function that its `route.ts` calls. An install without Docker calls the same addresses from its own crontab.

### States of a scheduled grid

Which states does one grid of a campaign go through until it ends or fails?

```mermaid
---
title: GridCampaignRun.status
---
stateDiagram-v2
  [*] --> pending: due, and the credits cover it
  [*] --> skipped_balance: due, credits too low
  pending --> running: a worker takes it
  running --> done: the grid is saved
  running --> pending: provider failed: credits back, try later
  running --> running: worker silent for 10 min: another takes it and gives the lost charge back
  running --> failed: 5th failure, or an error that will not change
  running --> skipped_balance: the credits ended
  pending --> skipped_balance: the credits ended in another grid of the same run
  pending --> failed: the business was removed
  pending --> cancelled: campaign paused
  running --> cancelled: campaign paused, worker silent
  done --> [*]
  failed --> [*]
  skipped_balance --> [*]
  cancelled --> [*]
```

The state is `GridCampaignRun.status`, and [`src/features/campaigns/scheduler.ts`](../src/features/campaigns/scheduler.ts) changes it. `src/features/campaigns/run-states-diagram.test.ts` takes a grid through every arrow.

- "Try later" waits 15 minutes after the first failure and doubles, up to 6 hours. The next hourly call then takes it.
- Before a second worker reads again, it looks at the attempt before. A saved grid is used as it is. A charge without a grid is given back, and the new attempt is charged.

Other work has fewer states. `ScheduledPost.status` goes from `scheduled` to `publishing`, then to `published`, to `failed`, to `paused` when its business is not linked to Google, or back to `scheduled` to try later. `WebhookDelivery.status` goes from `pending` to `delivered` or `failed`. Automatic review replies are in [`architecture.md`](architecture.md#automatic-review-replies).

## Data

Which tables are there, and who owns them?

An arrow is a foreign key: when the owner is deleted, the row goes too. In the sign-in tables, a token stays without its session when the session ends. "About one business" means that the table also has a `profileId`. That column is not a foreign key. A business that leaves is marked inactive and not deleted, so its rows stay.

`Account` is in [`prisma/schema.base.prisma`](../prisma/schema.base.prisma), with `Config`, which belongs to the whole install. These drawings are generated. Do not edit them.

### Account, team and API

[`prisma/models/account.prisma`](../prisma/models/account.prisma), 21 tables.

```mermaid
flowchart LR
  business["<b>about one business</b><br/>ScheduledRun<br/>ClientReport<br/>ReportSchedule<br/>Proposal<br/>OnboardingAnswers"]
  whole["<b>of the account</b><br/>AiKey<br/>AccountApiKey<br/>ApiIdempotency<br/>ProviderCall<br/>TeamInvite<br/>AgencyBrand<br/>AgentApproval<br/>AgentAllowance<br/>DataFeedToken"]
  install["<b>of the whole install</b><br/>StoredFile"]
  Account --> business
  Account --> whole
  User --> ProfileAccess
  GoogleProfile --> ProfileAccess
  GoogleProfile --> ProfileBrand
  Account --> ProfileBrand
  Account --> WebhookEndpoint
  WebhookEndpoint --> WebhookDelivery
  Account --> WebhookDelivery
  Account --> AgencyClient
  AgencyClient --> AgencyClientLocation
  Account --> AgencyClientLocation
```

### Sign-in and agents

[`prisma/models/auth.prisma`](../prisma/models/auth.prisma), 17 tables.

```mermaid
flowchart LR
  install["<b>of the whole install</b><br/>AuthVerification<br/>AuthOAuthClientAssertion<br/>AccessAttempt"]
  Account --> User
  User --> AuthSession
  User --> AuthAccount
  User --> AuthOAuthClient
  AuthOAuthResource
  AuthOAuthClient --> AuthOAuthClientResource
  AuthOAuthResource --> AuthOAuthClientResource
  AuthOAuthClient --> AuthOAuthRefreshToken
  AuthSession --> AuthOAuthRefreshToken
  User --> AuthOAuthRefreshToken
  AuthOAuthClient --> AuthOAuthAccessToken
  AuthSession --> AuthOAuthAccessToken
  User --> AuthOAuthAccessToken
  AuthOAuthRefreshToken --> AuthOAuthAccessToken
  AuthOAuthClient --> AuthOAuthConsent
  User --> AuthOAuthConsent
  User --> PasswordToken
  OAuthClient
  OAuthClient --> OAuthGrant
  Account --> OAuthGrant
  User --> OAuthGrant
  OAuthGrant --> OAuthCode
  OAuthGrant --> OAuthToken
```

### Credits and payments

[`prisma/models/billing.prisma`](../prisma/models/billing.prisma), 9 tables.

```mermaid
flowchart LR
  business["<b>about one business</b><br/>ProfileProtection"]
  whole["<b>of the account</b><br/>CreditBalance<br/>CreditMovement<br/>CreditTopUp<br/>StripeEvent<br/>PaymentReversal<br/>PaymentDispute<br/>BillingSubscription<br/>StripeCustomer"]
  Account --> business
  Account --> whole
```

### Google profiles

[`prisma/models/google-profiles.prisma`](../prisma/models/google-profiles.prisma), 18 tables.

```mermaid
flowchart LR
  business["<b>about one business</b><br/>BusinessOffers<br/>ProfileWatch<br/>ProfileAlert<br/>ScheduledPost<br/>ProfileEdit<br/>ProfileRecommendation"]
  whole["<b>of the account</b><br/>ConnectedAccount<br/>GoogleLocation<br/>GoogleBusinessAccount<br/>GoogleInvitation<br/>OfferList<br/>AlertPreference<br/>InsightsDay<br/>InsightsMonth<br/>SearchTermMonth"]
  Account --> business
  Account --> whole
  Account --> GoogleProfile
  Account --> PostImage
  GoogleProfile --> PostImage
  Account --> ProfileChange
  ProfileProtection --> ProfileChange
```

### Rankings and AI answers

[`prisma/models/rankings.prisma`](../prisma/models/rankings.prisma), 11 tables.

```mermaid
flowchart LR
  business["<b>about one business</b><br/>GridReading<br/>CompetitorReading<br/>AiOverviewCheck<br/>AiGridRun<br/>AiPromptSet<br/>OrganicRank<br/>AiVisibilitySchedule<br/>KeywordList"]
  whole["<b>of the account</b><br/>EngineAnalysis"]
  Account --> business
  Account --> whole
  Account --> GridCampaign
  GridCampaign --> GridCampaignRun
  Account --> GridCampaignRun
```

### Readings and research

[`prisma/models/research.prisma`](../prisma/models/research.prisma), 10 tables.

```mermaid
flowchart LR
  business["<b>about one business</b><br/>HealthReading<br/>CitationCheck<br/>DomainAnalysis<br/>QuestionSearch<br/>KeywordGapReading<br/>SiteAudit<br/>SiteCrawl<br/>CitationListing"]
  whole["<b>of the account</b><br/>LeadSearch<br/>PreAnalysisSnapshot"]
  Account --> business
  Account --> whole
```

### Reviews

[`prisma/models/reviews.prisma`](../prisma/models/reviews.prisma), 5 tables.

```mermaid
flowchart LR
  business["<b>about one business</b><br/>ReviewAutoReply<br/>ReviewSentiment"]
  whole["<b>of the account</b><br/>ProfileReview<br/>ReviewSync<br/>ReviewAutoSync"]
  Account --> business
  Account --> whole
```
