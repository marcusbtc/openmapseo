import Link from "@/ui/app/link";
import { AskManager, OpenOnly } from "@/ui/app/opens";
import { getLocale, getTranslations } from "next-intl/server";
import { randomUUID } from "node:crypto";

import { PageHeader } from "@/ui/app/page-header";
import { textAi } from "@/platform/ai/saved";
import { originalReviewText } from "@/platform/google-business/review-text";
import type { Translate } from "@/features/health/types";

import { bulkDraftAction, syncAllAction } from "./inbox-actions";
import { bulkDraftCost, bulkDraftPrice, BULK_DRAFT_MAX } from "../bulk-drafts";
import { BulkDraftForm } from "./inbox-client";
import { canDraft, filterFromSearch, INBOX_PAGE, INBOX_STATES, pageOf, one, type InboxFilter, type InboxProfile, type InboxRow, type InboxSearch } from "./inbox";
import type { InboxAccess } from "./inbox-access";
import { countDraftable, inboxProfiles, listInbox, queueRows, syncMarks } from "./inbox-store";
import { countParam, inboxErrorKey, inboxHref, reasonKey } from "./inbox-view";
import { ReviewHead } from "../review-head";
import { ReviewTabs } from "../tabs";
import { readAutoSync } from "../sync/auto-sync";
import { AutoSyncPanel } from "../sync/auto-sync-panel";
import { readAutoReplies } from "../auto-reply/auto-reply";
import { AutoReplyNote, AutoReplyTag } from "../auto-reply/auto-reply-note";
import { AutoReplyPanel } from "../auto-reply/auto-reply-panel";
import { QUEUE_STATES } from "./inbox";
import { whenLabel } from "../ui";
import { SYNC_FRESH_MS, SYNC_LOCATIONS_PER_RUN, waitUntil } from "../sync/throttle";
import styles from "./inbox.module.css";
import { dateFormatter } from "@/platform/i18n/dates";
import { ActionForm, PendingButton } from "@/ui/state/action-form";

function Row({ row, t, now, locale, selectable }: { row: InboxRow; t: Translate; now: Date; locale: string; selectable: boolean }) {
  const text = originalReviewText(row.text);
  return (
    <li className={styles.row} data-review-row={row.state}>
      <ReviewHead
        author={row.author}
        stars={row.stars}
        starsLabel={t("stars", { n: row.stars })}
        meta={`${whenLabel(row.reviewedAt, now, locale)} · ${row.profileName}`}
        lead={
          selectable ? (
            <label className={styles.checkHit}>
              <input className={styles.check} type="checkbox" name="id" value={row.id} aria-label={t("selectReview", { author: row.author })} />
            </label>
          ) : null
        }
      >
        <AutoReplyTag auto={row.auto} t={t} />
        <span className="oml-tag" data-tone={row.googleReply ? "ok" : row.state === "none" || row.state === "failed" ? "warn" : undefined}>
          {row.state === "none" ? t(row.googleReply ? "filters.repliedYes" : "filters.unreplied") : t(`state.${row.state}`)}
        </span>
      </ReviewHead>
      <p className={text ? styles.text : "oml-s"}>{text || t("noText")}</p>
      {row.googleReply ? (
        <div className="oml-soft">
          <span className="oml-s">{t("googleReply")}</span>
          <p className={styles.reply}>{row.googleReply}</p>
        </div>
      ) : row.draft ? (
        <div className="oml-soft">
          <span className="oml-s">{t("draftLabel")}</span>
          <p className={styles.reply}>{row.draft}</p>
        </div>
      ) : null}
      <AutoReplyNote auto={row.auto} shown={row.googleReply} t={t} />
    </li>
  );
}

function InboxFilters({ sp, filter, anyFilter, profiles, t }: { sp: InboxSearch; filter: InboxFilter; anyFilter: boolean; profiles: InboxProfile[]; t: Translate }) {
  return (
    <form className={`oml-card ${styles.filters}`} method="get" action="/app/reviews/all" aria-label={t("filters.label")}>
      <label className="oml-lb">
        {t("filters.profile")}
        <select className="oml-in" name="p" defaultValue={filter.profileId ?? ""}>
          <option value="">{t("filters.allProfiles")}</option>
          {profiles.map((profile) => (
            <option key={profile.id} value={profile.id}>
              {profile.name}
            </option>
          ))}
        </select>
      </label>
      <label className="oml-lb">
        {t("filters.rating")}
        <select className="oml-in" name="e" defaultValue={one(sp.e) ?? ""}>
          <option value="">{t("filters.allRatings")}</option>
          <option value="45">{t("filters.goodRatings")}</option>
          {[5, 4, 3, 2, 1].map((n) => (
            <option key={n} value={String(n)}>
              {t("stars", { n })}
            </option>
          ))}
        </select>
      </label>
      <label className="oml-lb">
        {t("filters.replied")}
        <select className="oml-in" name="r" defaultValue={filter.replied === true ? "yes" : filter.replied === false ? "no" : ""}>
          <option value="">{t("filters.any")}</option>
          <option value="no">{t("filters.unreplied")}</option>
          <option value="yes">{t("filters.repliedYes")}</option>
        </select>
      </label>
      <label className="oml-lb">
        {t("filters.stage")}
        <select className="oml-in" name="s" defaultValue={filter.states?.[0] ?? ""}>
          <option value="">{t("filters.allStages")}</option>
          {INBOX_STATES.map((state) => (
            <option key={state} value={state}>
              {t(`state.${state}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="oml-lb">
        {t("filters.from")}
        <input className="oml-in" type="date" name="from" defaultValue={one(sp.from) ?? ""} />
      </label>
      <label className="oml-lb">
        {t("filters.to")}
        <input className="oml-in" type="date" name="to" defaultValue={one(sp.to) ?? ""} />
      </label>
      <div className={`oml-row ${styles.buttons}`}>
        <button className="oml-btn2" type="submit">
          {t("filters.apply")}
        </button>
        {anyFilter ? (
          <Link className="oml-btn3" href="/app/reviews/all">
            {t("filters.clear")}
          </Link>
        ) : null}
      </div>
    </form>
  );
}

function SyncStatus({ profiles, marks, t, now, locale }: { profiles: InboxProfile[]; marks: Awaited<ReturnType<typeof syncMarks>>; t: Translate; now: Date; locale: string }) {
  const formatTime = (date: Date) => dateFormatter(locale, { hour: "2-digit", minute: "2-digit" }).format(date);
  return (
    <details className="oml-fold oml-fold-box">
      <summary>{t("sync.title")}</summary>
      <ul className={styles.syncList}>
        {profiles.map((profile) => {
          const mark = marks.get(profile.location);
          const until = waitUntil(mark, false);
          return (
            <li key={profile.id} className={`oml-row ${styles.syncItem}`}>
              <span>{profile.name}</span>
              <span className="oml-s">
                {mark?.errorCode
                  ? t("sync.failed", { reason: t(`reasons.${reasonKey(mark.errorCode)}`) })
                  : mark?.lastSyncAt
                    ? `${t("sync.synced", { when: whenLabel(mark.lastSyncAt.toISOString(), now, locale), reviews: mark.reviewCount })}${until && until > now ? ` · ${t("sync.waiting", { time: formatTime(until) })}` : ""}`
                    : t("sync.never")}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="oml-hint">{t("sync.note", { minutes: SYNC_FRESH_MS / 60_000, n: SYNC_LOCATIONS_PER_RUN })}</p>
    </details>
  );
}

export async function InboxScreen({ sp, access }: { sp: InboxSearch; access: InboxAccess }) {
  const [tt, locale] = await Promise.all([getTranslations("app.reviewsInbox"), getLocale()]);
  const t = tt as unknown as Translate;
  const profiles = await inboxProfiles(access.accountId, access.allowed);
  const filter = filterFromSearch(sp);
  if (filter.profileId && !profiles.some((profile) => profile.id === filter.profileId)) filter.profileId = null;
  const page = pageOf(sp);
  const [inbox, queued, marks, goodCount, autoSync, autoReplies] = await Promise.all([
    listInbox(access.accountId, profiles, filter, { offset: (page - 1) * INBOX_PAGE, limit: INBOX_PAGE }),
    queueRows(access.accountId, profiles, QUEUE_STATES, 500).then((rows) => rows.length),
    syncMarks(access.accountId),
    countDraftable(access.accountId, profiles, { profileId: filter.profileId, minStars: 4 }),
    readAutoSync(access.accountId, { allowed: access.allowed }),
    readAutoReplies(access.accountId, profiles),
  ]);
  const price = bulkDraftPrice();
  const aiOn = (await textAi()) !== null;
  const goodBatch = Math.min(goodCount, BULK_DRAFT_MAX);
  const pages = Math.max(1, Math.ceil(inbox.total / INBOX_PAGE));
  const back = inboxHref(sp, {});
  const now = new Date();
  const errorKey = inboxErrorKey(one(sp.erro));
  const savedReply = one(sp.reply);
  const automationSaved = one(sp.auto) === "saved" || savedReply === "on" || savedReply === "off";
  const repliesOn = autoReplies.settings.filter((setting) => setting.state.status !== "off").length;
  const drafted = countParam(sp, "drafted");
  const synced = countParam(sp, "synced");
  const anyFilter = Boolean(filter.profileId || filter.stars || filter.replied !== null || filter.states || filter.since || filter.until);
  const neverFetched = inbox.total === 0 && !anyFilter && profiles.every((profile) => !marks.get(profile.location)?.lastSyncAt);

  const fetchButton = access.canReply && profiles.length ? (
    <ActionForm action={syncAllAction}>
      <input type="hidden" name="back" value={back} />
      <PendingButton className="oml-btn" pendingLabel={t("fetching")}>
        {t("fetch")}
      </PendingButton>
    </ActionForm>
  ) : null;

  return (
    <>
      <PageHeader title={t("title")} lede={t("lede")}>
        {fetchButton}
      </PageHeader>
      <ReviewTabs current="all" queued={queued} />
      {errorKey ? (
        <p className="oml-notice" data-tone="bad" role="alert">
          {t(`errors.${errorKey}`, { max: BULK_DRAFT_MAX })}
        </p>
      ) : null}
      {synced !== null ? (
        <p className="oml-notice" data-tone="ok" role="status">
          {t("done.sync", { synced, waiting: countParam(sp, "waiting") ?? 0 })}
        </p>
      ) : null}
      {drafted !== null ? (
        <p className="oml-notice" data-tone={countParam(sp, "failed") ? "warn" : "ok"} role="status">
          <span>
            {t("done.drafts", { drafted, failed: countParam(sp, "failed") ?? 0, skipped: countParam(sp, "skipped") ?? 0, charged: countParam(sp, "charged") ?? 0 })}{" "}
            {drafted > 0 ? <Link href="/app/reviews/queue">{t("queueLink")}</Link> : null}
          </span>
        </p>
      ) : null}
      {!access.canReply ? <p className="oml-notice" data-tone="warn">{t("readOnly")}</p> : null}
      {profiles.length === 0 ? (
        <section className="oml-empty">
          <p className="oml-p">{t("emptyProfiles")}</p>
          <OpenOnly to="/app/connections/businesses" instead={<AskManager className="oml-s" />}>
            <Link className="oml-btn" href="/app/connections/businesses">
              {t("connectProfiles")}
            </Link>
          </OpenOnly>
        </section>
      ) : (
        <>
          <div className="oml-folds">
            <details className="oml-fold oml-fold-box" open={automationSaved} data-automation="">
              <summary>
                <span className={styles.automation}>
                  {t("automation.title")} <span className="oml-s">{t("automation.state", { fetch: autoSync.frequency, n: repliesOn })}</span>
                </span>
              </summary>
              <AutoSyncPanel setting={autoSync} canEdit={access.canReply && access.allowed === null} back={back} saved={one(sp.auto) === "saved"} />
              <AutoReplyPanel overview={autoReplies} canEdit={access.canReply} aiOn={aiOn} back={back} selected={filter.profileId} saved={savedReply === "on" || savedReply === "off" ? savedReply : null} />
            </details>
            <SyncStatus profiles={profiles} marks={marks} t={t} now={now} locale={locale} />
          </div>
          <InboxFilters sp={sp} filter={filter} anyFilter={anyFilter} profiles={profiles} t={t} />
          {access.canReply && goodBatch > 0 ? (
            <ActionForm action={bulkDraftAction} className={`oml-row ${styles.bar}`}>
              <input type="hidden" name="back" value={back} />
              <input type="hidden" name="mode" value="unreplied45" />
              <input type="hidden" name="profile" value={filter.profileId ?? ""} />
              <input type="hidden" name="key" value={randomUUID()} />
              <input type="hidden" name="expected" value={bulkDraftCost(goodBatch, aiOn)} />
              <PendingButton className="oml-btn2 oml-sm">{t("draftGood", { count: goodBatch, credits: bulkDraftCost(goodBatch, aiOn) })}</PendingButton>
              {aiOn && price > 0 ? <span className="oml-hint">{t("costNote", { price })}</span> : null}
            </ActionForm>
          ) : null}
          {inbox.total === 0 ? (
            <section className="oml-empty" data-empty={anyFilter ? "filter" : neverFetched ? "never-fetched" : "none"}>
              <p className="oml-p">{anyFilter ? t("emptyFilter") : neverFetched ? t(access.canReply ? "emptyNeverFetched" : "emptyNeverFetchedReadOnly") : t("emptyReviews")}</p>
              {anyFilter ? (
                <Link className="oml-btn2 oml-sm" href="/app/reviews/all">
                  {t("filters.clear")}
                </Link>
              ) : (
                fetchButton
              )}
            </section>
          ) : (
            <BulkDraftForm action={bulkDraftAction} price={price} aiOn={aiOn} back={back} draftKey={randomUUID()} canDraft={access.canReply}>
              <p className="oml-s">{t("total", { n: inbox.total })}</p>
              <ul className={`oml-card oml-flush ${styles.list}`} aria-label={t("listLabel")}>
                {inbox.rows.map((row) => (
                  <Row key={row.id} row={row} t={t} now={now} locale={locale} selectable={access.canReply && canDraft(row)} />
                ))}
              </ul>
            </BulkDraftForm>
          )}
          {pages > 1 ? (
            <nav className={`oml-row ${styles.pages}`} aria-label={t("pagesLabel")}>
              {page > 1 ? (
                <Link className="oml-btn3 oml-sm" href={inboxHref(sp, { page: String(page - 1) })}>
                  {t("prev")}
                </Link>
              ) : (
                <span />
              )}
              <span className="oml-s">{t("pageInfo", { page, pages })}</span>
              {page < pages ? (
                <Link className="oml-btn3 oml-sm" href={inboxHref(sp, { page: String(page + 1) })}>
                  {t("next")}
                </Link>
              ) : (
                <span />
              )}
            </nav>
          ) : null}
        </>
      )}
    </>
  );
}
