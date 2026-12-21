# Architectural decisions for growth scale

Target: 100 to 500 accounts on one VPS running Dokploy with internal PostgreSQL, deployed with [docker-compose.yml](../docker-compose.yml). Each record states the decision, why it beats the alternatives for this stage, and the measurable trigger to revisit it. Diagrams live in [scale-architecture.md](scale-architecture.md).

The app runs with `scripts/start.mjs`, which starts the Astro public site and `next start` (self-hosted). `export const maxDuration = 300` in the cron route files is a setting that deployment platforms such as Vercel read from the build output; under `next start` nothing enforces it, so it is not a hard limit on the VPS.

## Summary table

| ID | Topic | Decision | Priority |
| --- | --- | --- | --- |
| ADR-001 | Hosting topology | Single VPS with Dokploy and internal PostgreSQL | Adopted |
| ADR-002 | Migrations and build | Set `DATABASE_BUILD_URL`, fail fast on a provider mismatch (done), move to `prisma migrate deploy` before the first destructive migration | P0 (before launch) |
| ADR-003 | Database pooling | Keep the default `pg.Pool` cap of 10 while single-replica | Adopted (revisit at 2+ replicas or a worker) |
| ADR-004 | Background jobs | Bounded concurrency in Postgres-claimed cron jobs before adding Redis or BullMQ | Adopted |
| ADR-005 | Rate limiting | Keep in-memory `Map` while single-replica | P2 (revisit at 2+ replicas) |
| ADR-006 | Media storage | Keep `StoredFile` in PostgreSQL during early growth, migrate past 5 GB | P1 (monitor at launch) |
| ADR-007 | Secrets and Stripe mode | Require explicit `APP_SECRET`, `CRON_SECRET`, and `STRIPE_MODE` in Dokploy | P0 (before launch) |
| ADR-008 | Credits and idempotency | Keep `LOCK_BALANCE_ROW`, `StripeEvent`, and `ApiIdempotency` unique keys | Adopted |
| ADR-009 | DataForSEO and pricing | Keep queue for standard grids, live for premium/ultra, track micro-USD margin | P1 (review monthly) |
| ADR-010 | Backups and observability | Nightly offsite `pg_dump`, restore drill, `SENTRY_DSN`, cron heartbeats | P0 (before launch) |
| ADR-011 | Data integrity | Transactional deletion of the 14 unlinked `accountId` tables, guarded by a schema test | Adopted |
| ADR-012 | Dokploy deploy hygiene | Keep the default SQLite file on the mounted volume; run `tsc --noEmit` before every merge | Adopted |

## ADR-001: Single VPS with Dokploy and internal PostgreSQL

- **Status.** Adopted.
- **Context.** The target workload is 100 to 500 accounts with moderate burst traffic (rank grids, API keys, scheduled reports). Serverless hosting introduces cold starts, per-request execution limits, and external connection pooler requirements for `pg`, while Kubernetes adds operational cost that this band does not need.
- **Decision.** Run the compose services on one VPS managed by Dokploy: one `sistema` Next.js 16 container, a one-shot `prepare` container for the schema push, one `agenda` cron container, and one internal PostgreSQL container with a dedicated persistent volume, behind Traefik TLS termination.
- **Alternatives rejected.**
  - *SQLite (`file:./dados/app.db`).* Single-writer file lock conflicts with concurrent API calls, webhooks, and cron jobs.
  - *Vercel plus managed Postgres.* Higher cost, and long cron runs that `next start` allows would hit the platform's `maxDuration`.
  - *Multi-node cluster with Redis.* Premature complexity below 500 accounts.
- **Consequences.** One machine is a single point of failure, so offsite backups (ADR-010) and a documented restore runbook are mandatory.
- **Trigger to revisit.** Sustained CPU above 70%, RAM above 80%, Postgres disk I/O saturation, or an uptime SLA that forbids single-node restarts.

## ADR-002: Build-time Postgres client and schema changes at deploy

- **Status.** Adopted, with the provider guard in place since PR [#1](https://github.com/marcusbtc/openmapseo/pull/1). The move to `prisma migrate deploy` is proposed (P0 before the first destructive migration).
- **Context.** `DATABASE_BUILD_URL` already exists: compose passes `DATABASE_URL: ${DATABASE_BUILD_URL:-file:./dados/app.db}` as a build arg ([docker-compose.yml](../docker-compose.yml)), the [Dockerfile](../Dockerfile) runs `node scripts/db.mjs --generate` with it (lines 10 to 12), and `.env.example` documents it. The risk is forgetting to set it: the image then ships a SQLite Prisma client while Dokploy sets a Postgres `DATABASE_URL` at runtime. The schema push (`node scripts/db.mjs`, which runs `prisma db push`) runs once per deploy in the one-shot `prepare` service ([docker-compose.yml](../docker-compose.yml)); `sistema` overrides the image `CMD` with `node scripts/start.mjs`, without the push. Compose recreates the single `sistema` container (stop old, start new), so at one replica no two app containers push the schema at the same time. Compose stops the old `sistema` before it starts `prepare`, so the push does not run while the previous version serves traffic. Prisma refuses a push that would lose data unless `--accept-data-loss` is passed, which `scripts/db.mjs` does not pass.
- **Decision.**
  1. Set `DATABASE_BUILD_URL` to a `postgresql://` URL in Dokploy so Prisma generates the PostgreSQL client.
  2. Fail fast on a mismatch: the `prepare` service and the image `CMD` pass `--check-build` to `node scripts/db.mjs`. It exits with a clear message when the provider in the built `prisma/schema.prisma` differs from the `DATABASE_URL` provider. `npm run build` does not pass it, because that build regenerates the client anyway.
  3. Keep the schema push in `prepare`, outside the app container's boot.
- **Alternatives rejected.**
  - *Pushing the schema from the `sistema` boot command.* Ties every restart to a schema change and hides push failures behind a crash loop.
- **Consequences.** A wrong build arg fails `prepare` with a readable log line and a deploy error report instead of an unexplained query failure. Under compose `sistema` still starts, because its `depends_on.prepare` has `required: false`, so the new app keeps failing on queries until the image is rebuilt. Without compose, the image `CMD` exits and the container does not serve.
- **Trigger to revisit.** Move from `prisma db push` to `prisma migrate deploy` before the first destructive or backfill migration in production.

## ADR-003: PostgreSQL connection pooling

- **Status.** Adopted (revisit at 2+ replicas or a worker).
- **Context.** [db.ts](../src/platform/db/db.ts) creates `new PrismaPg({ connectionString: url })`. `@prisma/adapter-pg` 7.10.1 builds a `pg.Pool` from that config (`new pg2.Pool(this.config)` in `node_modules/@prisma/adapter-pg/dist/index.mjs:776`), and `pg-pool` 3.14.0 defaults `max` to 10 (`node_modules/pg-pool/index.js:89`). So the app container already has a cap of 10 connections, well under the Postgres default `max_connections = 100`.
- **Decision.** Keep the default cap while one `sistema` container connects to internal Postgres. Leave the remaining headroom for admin tools, `pg_dump`, and the `prepare` schema push. Tune PostgreSQL `shared_buffers` and `work_mem` to match VPS RAM.
- **Alternatives rejected.**
  - *Adding PgBouncer now.* Unnecessary while only one app container connects directly to internal Postgres.
- **Consequences.** Connection bursts queue inside the app instead of exhausting PostgreSQL.
- **Trigger to revisit.** Adding a dedicated worker container or running 2 or more app replicas: then place PgBouncer in front of Postgres or set an explicit `max` per process so the sum stays under `max_connections`.

## ADR-004: Background jobs before adding a queue broker

- **Status.** Adopted in PR [#2](https://github.com/marcusbtc/openmapseo/pull/2).
- **Context.** [docker/agenda.sh](../docker/agenda.sh) runs 5 jobs: `scheduled-runs` hourly at :07, `profile-alerts` every 2 hours at :05, `client-reports` daily at 12:30 UTC, `scheduled-posts` every 5 minutes, and `profile-protection` hourly at :17. `scheduled-runs` runs grid campaigns, health tracking reads, AI visibility schedules, OAuth client cleanup, and review auto-sync in one `Promise.all` ([route.ts](../src/app/api/cron/scheduled-runs/route.ts)). Grid campaigns already run 20 grids per call, 4 at once, within a 50-second budget ([scheduler.ts](../src/features/campaigns/scheduler.ts)). Before this decision three paths were serial or tightly capped:
  - Tracking ran health reads (`type: "saude"`) at `HEALTH_READS_PER_CALL = 3` per hourly call ([store.ts](../src/features/tracking/store.ts)): 72 reads/day maximum.
  - `profile-alerts` (`watchAll` in [service.ts](../src/features/alerts/service.ts)) scanned every connected Google account serially.
  - `client-reports` (`runScheduled` in [monthly-store.ts](../src/features/reports/monthly-store.ts)) ran up to 50 reports per day serially, each with up to a 20-second Insights wait.
  Claims stay compare-and-swap `updateMany` on `nextAt` for both `ScheduledRun` and `ReportSchedule`.
- **Decision.** Keep PostgreSQL as the job source of truth and add bounded concurrency, without Redis or BullMQ:
  1. Use the shared `forEachLimited(items, concurrency, work)` helper in `src/platform/cron/pool.ts`.
  2. Raise health reads from 3 to 20 per call with 3 at once: 72 to 480 reads/day.
  3. Let `watchAll` process 3 accounts at once.
  4. Let `runScheduled` take up to 200 due schedules per call with 3 at once (was 50, serial): 50 to 200 reports/day.
  5. Add a standalone worker process only if synchronous grid polling (`runQueuedTasks`) begins starving Next.js request workers.
- **Alternatives rejected.**
  - *BullMQ plus Redis.* Adds another stateful service to operate and back up before Postgres-backed claims hit their ceiling.
  - *Raising `maxDuration`.* Has no effect under `next start`, and longer serial runs only delay failures.
- **Consequences.** Health-read capacity grows 6.7x and report capacity 4x with no new infrastructure. Concurrent lanes multiply load on DataForSEO and Google per tick by up to 4.
- **Trigger to revisit.** Campaign runs reporting `stoppedBy: "budget"` on most ticks, health or report backlogs that do not drain within one period, or grid runs needing crash-resumable mid-poll recovery (move DataForSEO polling to a persisted worker table or pg-boss).

## ADR-005: Rate limiting stays in-memory while single-replica

- **Status.** Adopted (revisit on horizontal scale).
- **Context.** [rate-limit.ts](../src/platform/rate-limit.ts) stores per-key windows in a process-local `Map` with cleanup above 2,000 entries. Account API calls are limited to 60 calls/minute per key (`CALLS_PER_MINUTE` in [rate.ts](../src/features/account-api/rate.ts)).
- **Decision.** Keep the in-memory `Map` while `sistema` runs as one container in Dokploy.
- **Alternatives rejected.**
  - *Redis rate limiter today.* Extra container and network hop for no benefit on a single replica.
- **Consequences.** Limits reset on container restart or deploy, which is acceptable for 100 to 500 accounts.
- **Trigger to revisit.** Running 2 or more `sistema` replicas, or seeing abusive traffic burst across redeploys. Then move rate limits to Traefik middleware or a shared Redis/Postgres counter.

## ADR-006: Media uploads stay in PostgreSQL until 5 GB

- **Status.** Proposed (P1).
- **Context.** [uploads.ts](../src/platform/uploads.ts) validates magic bytes, enforces a 5 MB raw limit, converts supported formats to WebP, and writes `Bytes` into `StoredFile` (`arquivos`).
- **Decision.** Keep `StoredFile` in PostgreSQL during early growth so backups stay single-artifact (`pg_dump`) and no bucket configuration is required. Monitor `pg_total_relation_size('arquivos')` weekly.
- **Alternatives rejected.**
  - *Local filesystem uploads.* Breaks backup consistency with Postgres and complicates future multi-container moves.
  - *Immediate S3 migration.* Adds IAM keys, CORS, and orphan-cleanup workflows before media size causes pressure.
- **Consequences.** `pg_dump` size and Postgres buffer cache pressure grow with uploaded photos.
- **Trigger to revisit.** `arquivos` table exceeds 5 GB, `pg_dump` exceeds 10 minutes, or image delivery saturates Node.js memory. Then move storage behind an adapter to Cloudflare R2 or Backblaze B2 with CDN caching.

## ADR-007: Explicit secrets and fail-closed production config

- **Status.** Proposed (P0).
- **Context.** [secret.ts](../src/platform/crypto/secret.ts) generates a random file at `dados/.segredo` when `APP_SECRET` is empty or shorter than 16 characters. On a VPS where volumes can be misconfigured, losing that file permanently breaks decryption for `ConnectedAccount` tokens and `AiKey` rows. `BETTER_AUTH_SECRET`, when empty, is derived from `APP_SECRET`. [segredos.sh](../docker/segredos.sh) generates `CRON_SECRET` once if missing.
- **Decision.** Set `APP_SECRET` (32+ random characters), `CRON_SECRET`, `APP_URL`, `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `BILLING`, `STRIPE_MODE`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`, and `MONID_API_KEY` (or `DATAFORSEO_LOGIN` and `DATAFORSEO_PASSWORD`) explicitly in Dokploy environment variables. Store a copy of `APP_SECRET` in a password manager outside the VPS. Never change `APP_SECRET` without a token re-encryption migration.
- **Alternatives rejected.**
  - *Relying on `dados/.segredo`.* One accidental volume wipe destroys all customer Google OAuth connections.
- **Consequences.** Production configuration is auditable and survives container rebuilds.
- **Trigger to revisit.** Add KMS or envelope key rotation if enterprise customers require scheduled key rotation.

## ADR-008: Idempotent credit ledger and API replay

- **Status.** Adopted.
- **Context.** Financial correctness depends on preventing double charges, double top-ups, and duplicate side effects across retries and webhook redeliveries.
- **Decision.** Keep the existing database-enforced invariants:
  - Lock `CreditBalance` with `LOCK_BALANCE_ROW` (`increment: 0`) inside every debit and credit transaction ([ledger.ts](../src/features/gbp/ledger.ts)).
  - Enforce unique `(accountId, reference)` on `CreditMovement`.
  - Enforce unique `eventId` and `sessionId` on `StripeEvent`.
  - Enforce unique `(accountId, action, key)` on `ApiIdempotency` with 10-minute stale reservation recovery and 30-day retention ([idempotency-store.ts](../src/features/account-api/idempotency-store.ts)).
- **Alternatives rejected.**
  - *Application-level mutexes or check-then-write.* Unsafe under concurrent requests.
- **Consequences.** Safe retries across Stripe webhooks, UI double-clicks, cron replays, and MCP/REST agents. `databaseReplayStore.complete()` prunes expired rows only for the calling account, and `ApiIdempotency` has no `createdAt` index; add one and a periodic sweep if inactive accounts leave large replay rows.
- **Trigger to revisit.** Re-run the `verify-credit-ledger` formal verification skill whenever `ledger.ts`, `record.ts`, or `stripe/credit.ts` changes.

## ADR-009: DataForSEO queue versus live routing and unit economics

- **Status.** Proposed (P1).
- **Context.** Standard rank grids cost 600 micro-USD/point quoted via DataForSEO's async queue (`serp/google/maps/task_post` and `task_get/advanced/`), while premium and ultra grids call `serp/google/maps/live/advanced` at 2,000 micro-USD/point quoted ([scan.ts](../src/features/grid/scan.ts)). Every paid provider call logs actual cost in `ProviderCall.costMicroUsd`. Four proposed price adjustments already sit in `PENDING_INCREASES` ([prices.ts](../src/features/gbp/prices.ts)).
- **Decision.** Keep queue routing for standard grids and live routing for premium/ultra grids. Query `ProviderCall` monthly grouped by `endpoint` against `CreditMovement` debits per `item` so pack pricing maintains positive gross margin after Stripe fees and any `CREDIT_DISCOUNT_PERCENT` promotion.
- **Alternatives rejected.**
  - *Running all grids on live endpoints.* Over 3x provider cost for standard reads without user benefit on scheduled scans.
- **Consequences.** Predictable margins and visible cost drift if DataForSEO changes endpoint pricing.
- **Trigger to revisit.** If DataForSEO queue latency routinely exceeds the synchronous timeout on 9x9 or larger grids, split submission and polling into two background steps.

## ADR-010: Backups, restore drills, and observability

- **Status.** Proposed (P0).
- **Context.** `npm run backup` applies only to SQLite (`.env.example` lines 5 to 7); on a Postgres URL, `scripts/backup.mjs` refuses and tells you to use `pg_dump`. Nothing in the repository backs up Postgres, so internal PostgreSQL on a single VPS needs its own automated offsite backups. Error reporting exists: [errors.ts](../src/platform/observability/errors.ts) logs JSON to stderr and, with `SENTRY_DSN` set (documented in [hosted.md](hosted.md)), sends masked error envelopes to Sentry or GlitchTip. Background jobs report failures through `reportJobError` in [jobs.ts](../src/platform/observability/jobs.ts) with the job name and account id as tags, each cron route reports a run that throws, and a failed schema push in `prepare` is reported by `scripts/report-failure.mjs`. What is missing is a heartbeat: a cron that stops running sends nothing.
- **Decision.**
  1. Schedule a nightly `pg_dump -Fc` from Dokploy or host cron, encrypt or store in offsite S3-compatible storage (for example, Backblaze B2 or Cloudflare R2), and keep 14 daily plus 4 weekly copies.
  2. Run a real restore drill into a scratch Postgres database once per month to confirm backups are readable.
  3. Set `SENTRY_DSN` to a Sentry or GlitchTip project in production.
  4. Add an external uptime monitor on `GET /api/health` and dead-man's switch pings after each of the five cron jobs completes.
- **Alternatives rejected.**
  - *VPS disk snapshots only.* Same provider/account failure domain and harder to restore a single database cleanly.
- **Consequences.** Recovery point objective (RPO) is 24 hours (shorter with WAL archiving if needed later), and silent cron stops alert within one cycle.
- **Trigger to revisit.** Revenue or compliance requirements asking for RPO under 1 hour (enable continuous WAL archiving to object storage).

## ADR-011: Unlinked `accountId` tables and deletion integrity

- **Status.** Adopted.
- **Context.** Fourteen models store `accountId` without a foreign-key relation on `Account`: `OfferList`, `SiteAudit`, `ClientReport`, `ReportSchedule`, `AlertPreference`, `ProfileWatch`, `ProfileAlert`, `GridCampaignRun`, `AgencyClient`, `AgencyClientLocation`, `InsightsDay`, `InsightsMonth`, `SearchTermMonth`, and `AiVisibilitySchedule` ([prisma/models](../prisma/models)). Deleting an `Account` row alone would leave orphan records in those tables.
- **Decision.** Keep the single transactional deletion function: `removeAccountData` in [delete-account.ts](../src/features/account/delete-account.ts) deletes every model in `MODELS_WITHOUT_RELATION` ([unrelated-models.ts](../src/features/account/unrelated-models.ts)) and the account's `Config` rows before deleting the `Account`. [delete-account.test.ts](../src/features/account/delete-account.test.ts) fails when a model with `accountId` neither cascades nor appears on the list.
- **Alternatives rejected.**
  - *Leaving cleanup implicit.* Violates privacy deletion expectations and leaks disk space over time.
  - *Adding relations to every table now.* Needs a dedicated migration PR, and the test already guards the list.
- **Consequences.** Account deletion is complete and covered by a test that tracks schema changes.
- **Trigger to revisit.** A deletion that must span more rows than one transaction comfortably holds, or a decision to add `onDelete: Cascade` relations in a dedicated migration PR.

## ADR-012: Dokploy deployment hygiene

- **Status.** Adopted. The data directory was fixed in PR [#1](https://github.com/marcusbtc/openmapseo/pull/1).
- **Context.** A container started without `DATABASE_URL` used to keep SQLite in `/app/dados`, outside the volume that compose mounts at `/srv/dados`, and lost it on recreate. [next.config.ts](../next.config.ts) sets `typescript: { ignoreBuildErrors: true }`, so a Docker build succeeds with type errors.
- **Decision.**
  1. The image `CMD` in the [Dockerfile](../Dockerfile) defaults to `/srv/dados`. `src/platform/db/database-url.test.ts` checks that the default file sits on the mounted volume.
  2. Run the local CI from `AGENTS.md` (`npm ci`, `tsc --noEmit`, `npm run lint`, `npm test`, `npx next build`) before every merge, and verify `DATABASE_BUILD_URL` is set in Dokploy.
  3. Set `PRIVACY_EMAIL` (documented in [hosted.md](hosted.md)) and `SOURCE_CODE_URL` (documented in `.env.example`) in production to satisfy privacy and AGPL-3.0 obligations.
- **Alternatives rejected.**
  - *Deploying straight from `next build` without running `tsc`.* Lets type regressions break runtime routes silently.
- **Consequences.** Clean, reproducible Dokploy deployments.
- **Trigger to revisit.** Remove `ignoreBuildErrors: true` from `next.config.ts` once the build itself should gate types; `npm run typecheck` already covers the app and `extension/`.
