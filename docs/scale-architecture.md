# Growth scale architecture

Target: 100 to 500 accounts on one VPS running Dokploy with internal PostgreSQL. This page documents how the codebase works today, where it saturates in the 100 to 500 account band, and the target topology. For the reasoning behind each choice, see [decisions.md](decisions.md). For the current feature overview, see [architecture.md](architecture.md).

## Deployment topology on Dokploy

One VPS runs the services in [docker-compose.yml](../docker-compose.yml): a one-shot `prepare` container, the `sistema` Next.js container, the `agenda` cron container, and internal PostgreSQL reached over the `database` network. External providers handle payments, email, AI, Google APIs, and search data. Dashed edges are proposed, not built.

```mermaid
flowchart TB
  user["Browser user"]
  agent["Agent or script (oms_ key or MCP sign-in)"]
  ext["Chrome extension"]
  traefik["Dokploy Traefik proxy (TLS)"]
  prepare["prepare: one-shot schema push"]
  app["sistema: Next.js 16, next start (single replica)"]
  agenda["agenda: Alpine crond"]
  pg["Internal PostgreSQL (persistent volume)"]
  dados["dados volume at /srv/dados (fallback secret, outbox)"]
  segredos["segredos volume (generated CRON_SECRET)"]
  backup["Offsite backup storage (S3 or B2)"]
  dfs["DataForSEO API v3"]
  google["Google OAuth, Business Profile, Search Console, PageSpeed"]
  stripe["Stripe (test or live)"]
  resend["Resend email API"]
  ai["Anthropic and Gemini APIs"]
  evo["Evolution API (optional WhatsApp)"]
  sentry["Sentry or GlitchTip (optional SENTRY_DSN)"]

  user --> traefik
  agent --> traefik
  ext --> traefik
  traefik --> app
  prepare -->|"prisma db push"| pg
  prepare --> segredos
  agenda -->|"Bearer CRON_SECRET"| app
  app --> pg
  app --> dados
  app --> segredos
  agenda --> segredos
  pg -.->|"Nightly pg_dump (proposed)"| backup
  app --> dfs
  app --> google
  app --> stripe
  app --> resend
  app --> ai
  app --> evo
  app -->|"Error and job-failure envelopes"| sentry
```

Build and boot details that matter on Dokploy:

- [Dockerfile:10](../Dockerfile#L10) sets `ARG DATABASE_URL=file:./dados/app.db`, and line 12 runs `node scripts/db.mjs --generate`, which bakes the Prisma provider into the image. Compose already passes `DATABASE_BUILD_URL` as that build arg ([docker-compose.yml:20](../docker-compose.yml#L20)) and `.env.example` documents it. The risk is forgetting to set it: the image then ships a SQLite client. PR [#1](https://github.com/marcusbtc/openmapseo/pull/1) adds a `--check-build` flag that the `prepare` service and the image `CMD` pass to `node scripts/db.mjs`: it exits with a clear message and a deploy error report when the built client and `DATABASE_URL` disagree. Under compose `sistema` still starts (`required: false`), so the report is the signal, not a stopped deploy.
- Under compose, the schema push runs once per deploy in the `prepare` service (`node scripts/db.mjs --no-generate`, [docker-compose.yml:5](../docker-compose.yml#L5)), and `sistema` overrides the image `CMD` with a plain `next start`. The image `CMD` ([Dockerfile:21](../Dockerfile#L21)) still runs `node scripts/db.mjs` at boot when the image runs without compose.
- [Dockerfile:21](../Dockerfile#L21) creates `/app/dados` and defaults `DATABASE_URL` to `file:/app/dados/app.db`, while `WORKDIR` is `/srv` and compose mounts `dados` at `/srv/dados`. Compose always sets `DATABASE_URL`, so the fallback only fires for a container started without it, which then keeps SQLite outside the volume and loses it on recreate. PR [#1](https://github.com/marcusbtc/openmapseo/pull/1) moves it to `/srv/dados` with a regression test. Set `APP_SECRET` explicitly so the app never depends on `dados/.segredo`.
- The app runs with `next start` (self-hosted). `export const maxDuration = 300` in the cron route files is read by deployment platforms such as Vercel from the build output; nothing enforces it under `next start`, so cron requests are not killed at 300 seconds on the VPS.

## Request, auth, and paywall flow

Browser sessions use Better Auth with Google sign-in and database sessions in `AuthSession` ([better-auth.ts](../src/platform/auth/better-auth.ts)); `sessionUser` in [session.ts](../src/platform/auth/session.ts) redirects a locked account to `/activate`. Account API and MCP calls share [run.ts](../src/features/account-api/run.ts): they authenticate with a SHA-256 hashed `oms_` Bearer key (MCP also accepts an OAuth access token from sign-in), check `accountLocked`, enforce scope and an in-memory rate limit, and wrap replayable calls in `ApiIdempotency`.

```mermaid
sequenceDiagram
  participant client as Client
  participant route as Next.js route or server action
  participant auth as Better Auth or keys.ts
  participant paywall as accountLocked
  participant limit as rate-limit.ts (Map)
  participant idem as ApiIdempotency
  participant db as PostgreSQL

  alt Browser request
    client->>route: Request with Better Auth session cookie
    route->>auth: getSession
    auth->>db: Read AuthSession and User
    db-->>auth: Session and user rows
    route->>paywall: Check first purchase, admin email, or credit adjustment
    paywall-->>route: Open or redirect to /activate
  else Account API or MCP request
    client->>route: Bearer oms_ key
    route->>auth: Lookup SHA-256 hash in AccountApiKey
    auth->>db: Fetch AccountApiKey
    db-->>auth: Key and scopes
    route->>paywall: Check accountLocked (except 5 billing and account actions)
    paywall-->>route: Open or 402 payment_required
    route->>limit: limitExceeded (60 calls/min per key id)
    limit-->>route: Allow or 429 rate_limited
    opt Action uses idempotency replay
      route->>idem: reserve (accountId, action, key)
      idem->>db: Insert ApiIdempotency row
      db-->>idem: reserved, running (409), or cached result
    end
  end
```

## Credit ledger, Stripe, and provider calls

Paid reads never trust client amounts. Every read charges inside a database transaction that locks the `CreditBalance` row (`LOCK_BALANCE_ROW` in [ledger.ts](../src/features/gbp/ledger.ts)), checks uniqueness on `CreditMovement (accountId, reference)`, and refunds exactly what was debited if the provider fails. External provider costs are recorded as integer micro-dollars in `ProviderCall`.

```mermaid
sequenceDiagram
  participant user as User or API key
  participant app as Next.js app
  participant stripe as Stripe
  participant dfs as DataForSEO
  participant db as PostgreSQL

  user->>app: Start credit pack checkout
  app->>stripe: Create Checkout session (APPROVED_PACKS, mode check)
  stripe-->>user: Hosted checkout URL
  user->>stripe: Pay
  stripe->>app: POST /api/stripe/webhook
  app->>db: Transaction: insert StripeEvent (unique eventId, sessionId)
  alt New event in matching STRIPE_MODE
    app->>db: Upsert CreditBalance with LOCK_BALANCE_ROW
    app->>db: Insert CreditMovement (credit) and confirm CreditTopUp
    app-->>stripe: 200 OK
  else Duplicate event
    app-->>stripe: 200 OK (no change)
  end

  user->>app: Run paid read (source real)
  app->>db: Transaction: LOCK_BALANCE_ROW, check CreditMovement reference
  alt Reference absent and balance sufficient
    app->>db: Debit CreditBalance and insert CreditMovement
    app->>dfs: Call DataForSEO v3 endpoint
    dfs-->>app: Result and reported USD cost
    app->>db: Insert ProviderCall (costMicroUsd, httpStatus, taskId)
    opt Upstream failure
      app->>db: Refund exact debited credits (CreditMovement)
    end
  else Duplicate reference
    app-->>user: Return existing result (0 credits charged)
  else Balance too low
    app-->>user: Insufficient credits error (402 on API)
  end
```

## Grid ranking pipeline

Local rank grids run in two modes from [scan.ts](../src/features/grid/scan.ts) and [points-queue.ts](../src/features/grid/points-queue.ts). Standard grids submit batched tasks to DataForSEO's async queue and poll synchronously inside the request. Premium and ultra grids call the live endpoint in parallel batches of 10. Constants below are from [queue.ts](../src/platform/dataforseo/queue.ts) and [scan.ts:24-26](../src/features/grid/scan.ts#L24).

```mermaid
sequenceDiagram
  participant caller as UI, API, or cron
  participant scan as grid scan and points-queue
  participant queue as dataforseo/queue.ts
  participant dfs as DataForSEO Maps API
  participant db as PostgreSQL

  caller->>scan: Request grid (keyword, size, level)
  scan->>scan: levelRoute(level)
  alt level is standard
    scan->>queue: runQueuedDataForSeo (600 micro-USD/point quoted)
    queue->>dfs: POST serp/google/maps/task_post (chunks of 100)
    dfs-->>queue: Task ids (status 20100)
    loop Until pending empty or timeout
      queue->>queue: Wait intervalMs
      queue->>dfs: GET task_get/advanced/{id} (10 in parallel)
      dfs-->>queue: 40601/40602 still queued, 20000 ready, or 40102 empty
    end
  else level is premium or ultra
    scan->>queue: runLiveDataForSeo (2000 micro-USD/point quoted)
    queue->>dfs: POST serp/google/maps/live/advanced (10 in parallel)
    dfs-->>queue: Results
  end
  scan->>db: Insert ProviderCall rows and GridReading (pointsJson, competitorsJson)
  opt Shared link exists
    caller->>db: GET /grid/{token} or /grid/{token}/pdf
  end
```

## Background cron jobs and bottlenecks

[docker/agenda.sh](../docker/agenda.sh) triggers five HTTP endpoints on the app container, each guarded by `Authorization: Bearer <CRON_SECRET>` in [route-handler.ts](../src/platform/cron/route-handler.ts), which also sends a thrown run to `reportJobError`. Health reads, client reports, AI schedules, and grid campaigns claim work with a compare-and-swap `updateMany` (grid campaigns also hold a lease), so an overlapping tick skips work another tick already took.

```mermaid
flowchart LR
  crond["agenda crond"]
  sched["GET /api/cron/scheduled-runs (hourly at :07)"]
  alerts["GET /api/cron/profile-alerts (every 2h at :05)"]
  reports["GET /api/cron/client-reports (daily at 12:30 UTC)"]
  posts["GET /api/cron/scheduled-posts (every 5 min)"]
  protect["GET /api/cron/profile-protection (hourly at :17)"]
  campaigns["campaigns/scheduler.ts: 20 grids, 4 at once, 50s budget"]
  health["tracking/store.ts: HEALTH_READS_PER_CALL = 3"]
  aisched["ai-overview schedules: 20 per call, 50s budget"]
  reviews["reviews/auto-sync.ts: 100 accounts, 200s budget"]
  replies["reviews/auto-reply-run.ts: 10 replies per profile, after the fetch"]
  aservice["alerts/service.ts: watchAll serial loop"]
  rstore["reports/monthly-store.ts: limit = 50 serial loop"]
  dfs["DataForSEO queue/live"]
  gbp["Google Business API"]
  notify["Resend email and Evolution API"]
  pg["PostgreSQL"]

  crond --> sched
  crond --> alerts --> aservice
  crond --> reports --> rstore
  crond --> posts
  crond --> protect
  sched --> campaigns
  sched --> health
  sched --> aisched
  sched --> reviews --> replies
  campaigns --> dfs
  health -->|"CAS updateMany on nextAt"| pg
  health --> dfs
  aservice --> gbp
  aservice --> notify
  aservice --> pg
  rstore -->|"CAS updateMany on nextAt"| pg
  rstore -->|"20s Insights timeout per report"| gbp
  rstore --> notify
```

`scheduled-runs` runs grid campaigns, health reads, AI visibility schedules, OAuth client cleanup, and review auto-sync together in one `Promise.all` ([route.ts:12](../src/app/api/cron/scheduled-runs/route.ts#L12)). Grid campaigns already have bounded concurrency and a time budget (`SCHEDULER_DEFAULTS` in [scheduler.ts:42](../src/features/campaigns/scheduler.ts#L42)). The jobs that saturate in the 100 to 500 account band, and the fix in PR [#2](https://github.com/marcusbtc/openmapseo/pull/2):

- Health tracking now runs only health reads (`type: "saude"`) and takes `HEALTH_READS_PER_CALL = 3` per hourly call ([store.ts:24](../src/features/tracking/store.ts#L24)), which caps throughput at 72 reads per day (504 per week). 500 tracked profiles on weekly checks already exceed that before retries. The fix raises it to 20 per call with 3 at once: 480 per day (3,360 per week).
- `profile-alerts` (`watchAll` in [service.ts:267](../src/features/alerts/service.ts#L267)) loops serially over every connected Google account. At an assumed 2 to 5 seconds per account, 500 accounts take 17 to 42 minutes, inside the 2-hour interval but holding one request open the whole time. The fix processes 3 accounts at once (about 6 to 14 minutes at the same assumption).
- `client-reports` (`runScheduled` in [monthly-store.ts:250](../src/features/reports/monthly-store.ts#L250)) takes up to 50 due schedules per day serially, and each can wait up to `INSIGHTS_TIMEOUT_MS = 20_000` ([monthly-store.ts:149](../src/features/reports/monthly-store.ts#L149)). 500 schedules due on the same day need 10 days to drain. The fix takes up to 200 per call with 3 at once, so 500 schedules drain in 3 days; worst case per call is about 1,340 seconds (200 / 3 x 20s), which `next start` does not cut off.

All three fixes share one `forEachLimited(items, concurrency, work)` helper in `src/platform/cron/pool.ts` (added on that branch).

## Data model map

[schema.base.prisma](../prisma/schema.base.prisma) defines 83 models and 2 enums (`AiProvider`, `SocialNetwork`). `Account` has 51 relation fields; the diagram shows a subset. Fourteen models carry `accountId` without a foreign-key relation on `Account`, so deleting an `Account` row does not cascade them; `removeAccountData` in [delete-account.ts](../src/features/account/delete-account.ts) deletes them in the same transaction from the list in [unrelated-models.ts](../src/features/account/unrelated-models.ts), and [delete-account.test.ts](../src/features/account/delete-account.test.ts) fails if a model with `accountId` neither cascades nor appears on that list.

```mermaid
erDiagram
  Account ||--o{ User : users
  Account ||--o{ TeamInvite : teamInvites
  Account ||--o| AgencyBrand : agencyBrand
  Account ||--o{ ConnectedAccount : connectedAccounts
  Account ||--o{ AiKey : aiKeys
  Account ||--o{ AccountApiKey : apiKeys
  Account ||--o{ ApiIdempotency : apiIdempotencies
  Account ||--o{ GoogleProfile : googleProfiles
  Account ||--o{ GoogleLocation : googleLocations
  Account ||--o{ HealthReading : healthReadings
  Account ||--o{ GridReading : gridReadings
  Account ||--o{ GridCampaign : gridCampaigns
  Account ||--o{ ScheduledRun : scheduledRuns
  Account ||--o{ CompetitorReading : competitorReadings
  Account ||--o{ KeywordGapReading : keywordGapReadings
  Account ||--o{ CitationCheck : citationChecks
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
  GridCampaign ||--o{ GridCampaignRun : runs
  User ||--o{ PasswordToken : tokens
  User ||--o{ ProfileAccess : profileAccesses
  GoogleProfile ||--o{ ProfileAccess : accesses
```

Models without a direct foreign-key relation on `Account` (32 models; with `Account` and the 50 directly related models, 83):

- Account-scoped by `accountId` string only (14): `OfferList`, `SiteAudit`, `ClientReport`, `ReportSchedule`, `AlertPreference`, `ProfileWatch`, `ProfileAlert`, `GridCampaignRun`, `AgencyClient`, `AgencyClientLocation`, `InsightsDay`, `InsightsMonth`, `SearchTermMonth`, `AiVisibilitySchedule`. `GridCampaignRun` and `AgencyClientLocation` also cascade from their parent.
- Global or system tables: `Config`, `StoredFile`, `AccessAttempt`.
- Tied through `User` or `GoogleProfile` instead of `Account`: `PasswordToken`, `ProfileAccess`.
- Better Auth and MCP OAuth tables: `AuthSession`, `AuthAccount`, `AuthVerification`, `AuthOAuthClient`, `AuthOAuthResource`, `AuthOAuthClientResource`, `AuthOAuthRefreshToken`, `AuthOAuthAccessToken`, `AuthOAuthConsent`, `AuthOAuthClientAssertion`, `OAuthClient`, `OAuthCode`, `OAuthToken`.

(Verify the total with `grep -c '^model ' prisma/schema.base.prisma`, which returns 83.)

## Capacity and bottleneck table (100 to 500 accounts)

| Subsystem | Current limit in code | Label | Impact at 100 to 500 accounts | Action |
| --- | --- | --- | --- | --- |
| Health tracking in `scheduled-runs` | `HEALTH_READS_PER_CALL = 3` per hourly call ([store.ts:24](../src/features/tracking/store.ts#L24)) | Measured in code | 72 reads/day max (504/week). Backlogs past about 500 weekly tracked profiles. | 20 per call, 3 at once: 480/day (PR [#2](https://github.com/marcusbtc/openmapseo/pull/2), ADR-004). |
| Grid campaigns in `scheduled-runs` | 20 grids per call, 4 at once, 50s budget ([scheduler.ts:42](../src/features/campaigns/scheduler.ts#L42)) | Measured in code | Up to 480 grids/day; 500 accounts with one weekly grid need about 71/day. | None now; watch `stoppedBy: "budget"` in the cron response. |
| `profile-alerts` cron | Serial loop in `watchAll` ([service.ts:267](../src/features/alerts/service.ts#L267)) | Measured in code; duration assumed | 17 to 42 minutes for 500 accounts at 2 to 5s each (assumption). | 3 accounts at once (PR [#2](https://github.com/marcusbtc/openmapseo/pull/2), ADR-004). |
| `client-reports` cron | `limit = 50` serial, `INSIGHTS_TIMEOUT_MS = 20_000` ([monthly-store.ts:250](../src/features/reports/monthly-store.ts#L250)) | Measured in code | 50 reports/day; 500 schedules due on one day need 10 days. | 200 per call, 3 at once (PR [#2](https://github.com/marcusbtc/openmapseo/pull/2), ADR-004). |
| Rate limiting | In-memory `Map`, sweep above 2,000 keys ([rate-limit.ts:25](../src/platform/rate-limit.ts#L25)) | Measured in code | Resets on every deploy; breaks silently with 2 or more replicas. | Keep for 1 replica; move to Postgres or Redis before scaling horizontally (ADR-005). |
| File uploads | `Bytes` in `StoredFile`, 5 MB raw limit before WebP ([uploads.ts:11](../src/platform/uploads.ts#L11)) | Measured in code | Bloat in Postgres dumps, WAL, and RAM cache as post photos accumulate. | Track table size; migrate to S3-compatible storage past 5 GB (ADR-006). |
| DB connection pool | `PrismaPg` builds a `pg.Pool` with default `max` 10 ([db.ts:14](../src/platform/db/db.ts#L14)) | Measured in dependency code | 10 is well under Postgres `max_connections` (default 100). | Revisit with replicas or a worker: PgBouncer or explicit `max` (ADR-003). |
| `ApiIdempotency` cleanup | Inline `deleteMany` (>30 days) on `complete()` ([idempotency-store.ts:35](../src/features/account-api/idempotency-store.ts#L35)) | Measured in code | Fine at 100 to 500 accounts; no background sweep for inactive accounts. | Add index on `createdAt` and periodic cleanup if row count grows (ADR-008). |
| Build-time DB provider | `DATABASE_BUILD_URL` defaults to SQLite ([docker-compose.yml:20](../docker-compose.yml#L20)) | Measured in code | Forgetting it ships a SQLite client to a Postgres deploy. | Set it in Dokploy; boot guard in PR [#1](https://github.com/marcusbtc/openmapseo/pull/1) (ADR-002). |
| TypeScript build check | `ignoreBuildErrors: true` ([next.config.ts:9](../next.config.ts#L9)) | Measured in code | Docker builds succeed even with type errors. | Run `tsc --noEmit` locally before merge, as `AGENTS.md` requires (ADR-012). |

## Drifts found between `docs/architecture.md` and code

- Citation check price: `docs/architecture.md` lists `3` credits for `citacoes`, while [prices.ts:76](../src/features/gbp/prices.ts#L76) charges `8` credits.
- Profile health price: `docs/architecture.md` lists `2` credits for `saude`, while [prices.ts:49](../src/features/gbp/prices.ts#L49) charges `3` credits.
- `ApiIdempotency`: present in [schema.base.prisma](../prisma/schema.base.prisma) with a relation on `Account`, missing from the ER diagram in `docs/architecture.md`.
- `CURRENT_PRICE` holds 37 price items in [prices.ts](../src/features/gbp/prices.ts), while the table in `docs/architecture.md` lists 18; that doc states the table covers only the items a `spendCredits` call debits today.
