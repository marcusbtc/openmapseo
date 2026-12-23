import Link from "@/ui/app/link";
import { getLocale, getTranslations } from "next-intl/server";

import { BUSINESS_PARAM, withBusiness } from "@/features/businesses/address";
import { BusinessSelect } from "@/features/businesses/business-select";
import type { ScopedBusiness } from "@/features/businesses/scoped-business";
import { PageHeader } from "@/ui/app/page-header";
import { originalReviewText } from "@/platform/google-business/review-text";
import type { Translate } from "@/features/health/types";

import { approveSelectedAction, discardSelectedAction } from "./inbox-actions";
import { APPROVE_MAX, PUBLISH_PER_RUN } from "./bulk-publish";
import { PendingButton } from "./inbox-client";
import { profileInInbox, QUEUE_STATES, type InboxRow, type InboxSearch } from "./inbox";
import type { InboxAccess } from "./inbox-access";
import { queueRows, recentlyPublished } from "./inbox-store";
import { countParam, inboxErrorKey, reasonKey } from "./inbox-view";
import { AutoReplyNote, AutoReplyTag } from "./auto-reply-note";
import { ReviewTabs } from "./tabs";
import { whenLabel } from "./ui";
import styles from "./inbox.module.css";

const DAY_MS = 24 * 60 * 60 * 1000;

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function QueueItem({ row, t, now, locale, editable }: { row: InboxRow; t: Translate; now: Date; locale: string; editable: boolean }) {
  const text = originalReviewText(row.text);
  const busy = row.state === "publishing";
  return (
    <li className={`oml-card oml-col ${styles.row}`} data-queue-row={row.state}>
      <div className={`oml-row ${styles.top}`}>
        {editable && !busy ? (
          <label className={styles.checkHit}>
            <input className={styles.check} type="checkbox" name="id" value={row.id} defaultChecked={row.state !== "failed"} aria-label={t("selectRow", { author: row.author })} />
          </label>
        ) : null}
        <div className={`oml-col ${styles.who}`}>
          <h2 className="oml-h3">{row.author}</h2>
          <span className="oml-s">
            {row.profileName} · {whenLabel(row.reviewedAt, now, locale)}
          </span>
        </div>
        <div className={`oml-row ${styles.tags}`}>
          <span className={`oml-mono ${styles.stars} ${row.stars <= 2 ? "oml-bad" : row.stars === 3 ? "oml-warn" : ""}`}>
            <span className={styles.sr}>{t("stars", { n: row.stars })}</span>
            <span aria-hidden="true">{t("outOfFive", { n: row.stars })}</span>
          </span>
          <span className="oml-tag">{t(`state.${row.state}`)}</span>
        </div>
      </div>
      {text ? <p className={`${styles.text} hang-quote`}>“{text}”</p> : <p className={`oml-s ${styles.text}`}>{t("noText")}</p>}
      {row.error ? (
        <p className="oml-notice" data-tone={row.state === "failed" ? "bad" : "warn"} role={row.state === "failed" ? "alert" : undefined}>
          <span>
            {t("failedReason", { reason: t(`reasons.${reasonKey(row.error.code)}`) })}
            {row.error.text ? ` ${t("googleSaid", { text: row.error.text })}` : null}
          </span>
        </p>
      ) : null}
      <AutoReplyNote auto={row.auto} shown={row.googleReply} t={t} />
      {editable && !busy ? (
        <label className="oml-lb">
          {t("editLabel", { author: row.author })}
          <textarea className={`oml-in ${styles.editor}`} name={`text:${row.id}`} defaultValue={row.draft ?? ""} maxLength={4000} rows={4} />
        </label>
      ) : (
        <div className="oml-soft">
          <span className="oml-s">{t("draftLabel")}</span>
          <p className={styles.reply}>{row.draft}</p>
        </div>
      )}
    </li>
  );
}

export async function QueueScreen({ sp, access, business }: { sp: InboxSearch; access: InboxAccess; business: ScopedBusiness | null }) {
  const [tt, locale] = await Promise.all([getTranslations("app.reviewsInbox"), getLocale()]);
  const t = tt as unknown as Translate;
  const profiles = business ? profileInInbox(business) : [];
  const now = new Date();
  const [rows, recent] = await Promise.all([queueRows(access.accountId, profiles, QUEUE_STATES, 100), recentlyPublished(access.accountId, profiles, new Date(now.getTime() - DAY_MS))]);
  const errorKey = inboxErrorKey(one(sp.erro));
  const published = countParam(sp, "published");
  const discarded = countParam(sp, "discarded");

  return (
    <>
      <PageHeader title={t("queue.title")} lede={t("queue.lede", { n: PUBLISH_PER_RUN })}>
        <BusinessSelect />
      </PageHeader>
      <ReviewTabs current="queue" queued={rows.length} />
      {errorKey ? (
        <p className="oml-notice" data-tone="bad" role="alert">
          {t(`errors.${errorKey}`, { max: APPROVE_MAX })}
        </p>
      ) : null}
      {published !== null ? (
        <p className="oml-notice" data-tone={countParam(sp, "failed") ? "warn" : "ok"} role="status">
          {t("done.publish", { published, failed: countParam(sp, "failed") ?? 0, skipped: countParam(sp, "skipped") ?? 0, queued: countParam(sp, "queued") ?? 0 })}
        </p>
      ) : null}
      {discarded !== null ? (
        <p className="oml-notice" data-tone="ok" role="status">
          {t("done.discarded", { n: discarded })}
        </p>
      ) : null}
      {!access.canReply ? <p className="oml-notice" data-tone="warn">{t("readOnly")}</p> : null}
      {rows.length === 0 ? (
        <section className="oml-empty">
          <p className="oml-p">{t("queue.empty")}</p>
          <Link className="oml-btn" href={business ? `/app/reviews/all?r=no&p=${business.id}` : "/app/reviews/all?r=no"}>
            {t("queue.emptyAction")}
          </Link>
        </section>
      ) : (
        <form action={approveSelectedAction} className="oml-col">
          <input type="hidden" name="back" value={withBusiness("/app/reviews/queue", business?.id ?? null)} />
          <input type="hidden" name={BUSINESS_PARAM} value={business?.id} />
          <ul className={styles.list} aria-label={t("queue.listLabel")}>
            {rows.map((row) => (
              <QueueItem key={row.id} row={row} t={t} now={now} locale={locale} editable={access.canReply} />
            ))}
          </ul>
          {access.canReply ? (
            <div className={`oml-row ${styles.bar}`}>
              <PendingButton className="oml-btn">{t("queue.approve")}</PendingButton>
              <PendingButton className="oml-btn3" formAction={discardSelectedAction}>
                {t("queue.discard")}
              </PendingButton>
              <span className="oml-hint">{t("queue.capNote", { n: PUBLISH_PER_RUN, max: APPROVE_MAX })}</span>
            </div>
          ) : null}
        </form>
      )}
      <section className="oml-card oml-col" aria-labelledby="queue-recent">
        <h2 id="queue-recent" className="oml-h2">
          {t("queue.recent")}
        </h2>
        {recent.length ? (
          <ul className={styles.syncList}>
            {recent.map((row) => (
              <li key={row.id} className={`oml-col ${styles.row}`} data-published-row="">
                <span className="oml-s">
                  {row.profileName} · {row.author} · {t("queue.publishedAt", { when: row.publishedAt ? whenLabel(row.publishedAt, now, locale) : "" })} <AutoReplyTag auto={row.auto} t={t} />
                </span>
                <p className={styles.reply}>{row.googleReply}</p>
                <AutoReplyNote auto={row.auto} shown={row.googleReply} t={t} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="oml-s">{t("queue.recentEmpty")}</p>
        )}
      </section>
    </>
  );
}
