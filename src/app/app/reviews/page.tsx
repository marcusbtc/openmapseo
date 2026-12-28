import { screenTitle } from "@/demo/health";
import { getLocale, getTranslations } from "next-intl/server";

import type { Metadata } from "next";
import Link from "@/ui/app/link";

import { PageHeader } from "@/ui/app/page-header";
import { filter, publishableText, type Review } from "@/features/reviews/machine";
import { changeNotice, errorKey } from "@/features/reviews/ui";
import type { Translate } from "@/features/health/types";
import { isGoogleReview } from "@/platform/google-business/replies-api";
import { googleLink } from "@/platform/google-business/replies";

import { searchGoogleAction, markSeenAction } from "@/features/reviews/actions";
import styles from "@/features/reviews/reviews.module.css";
import { ProfileFilters } from "@/features/reviews/profile-filters";
import { ProfileReviewItem } from "@/features/reviews/profile-review-item";
import { filterOf, hrefOf, LIST_ANCHOR, REVIEWS_PER_STEP, shownOf, sortOf, sortReviews, firstValue, type Search } from "@/features/reviews/profile-search";
import { ReviewsOverview } from "@/features/reviews/overview";
import { summarizeReviews } from "@/features/reviews/summary";
import { knownRatingOf } from "@/features/gbp/own-rating-store";
import { latestSentiments } from "@/features/sentiment/run";
import { readBusinessReviews, reviewsContext } from "@/features/reviews/account";
import "@/ui/app/reviews-posts.css";
import { BUSINESS_PARAM } from "@/ui/app/business-address";
import { businessScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";
import { ConnectGoogle, ReviewsWithoutBusiness } from "@/features/reviews/connect-google";
import { ReviewTabs } from "@/features/reviews/tabs";
import { reviewsOf } from "@/features/reviews/review-scope";
import { queuedCount } from "@/features/reviews/inbox/inbox-store";
import { currentScope } from "@/features/team/scope";
import { autoProgressOf } from "@/features/reviews/auto-reply/auto-reply";
import type { AutoProgress } from "@/features/reviews/auto-reply/auto-reply-model";
import { fetchedCount } from "@/features/reviews/sync/fetch-result";
import { ReviewGoalSection } from "@/features/review-goal/section";
import { ActionForm, PendingButton } from "@/ui/state/action-form";
import { WriterOnly } from "@/ui/app/writer";
import "@/features/review-goal/review-goal.css";
import { CleanAddress } from "@/ui/state/clean-address";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("reviews")) } };
}

const SAID_ONCE = ["erro", "fetched"];

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const screen = await businessScreen("/app/reviews", sp);
  if (screen.notice) return screen.notice;
  const [tt, ti, themeT, locale] = await Promise.all([getTranslations("app.reviews"), getTranslations("app.reviewsInbox"), getTranslations("app.reviewThemes"), getLocale()]);
  const t = tt as unknown as Translate;
  const inboxT = ti as unknown as Translate;
  const ctx = await reviewsContext();
  if (!ctx) {
    return (
      <div className="oml-page ap">
        <PageHeader title={t("title")} lede={t("noAccount")} />
      </div>
    );
  }
  const { business } = screen;
  if (!business) return <ReviewsWithoutBusiness google={await googleLink(ctx.accountId)} t={t} inboxT={inboxT} />;
  const scope = await currentScope();
  const owns = await reviewsOf(ctx.accountId, business, scope?.profiles !== null);
  const [state, google, queued, autoReplies, own, sentiments] = await Promise.all([
    readBusinessReviews(ctx.accountId, owns),
    googleLink(ctx.accountId),
    queuedCount(ctx.accountId, business.googleLocation ? [business.googleLocation] : []),
    business.googleLocation ? autoProgressOf(ctx.accountId, business.googleLocation) : new Map<string, AutoProgress>(),
    knownRatingOf(ctx.accountId, business.id),
    latestSentiments(ctx.accountId, business.id),
  ]);
  const notLinked = google.type === "conectado" && business.googleLocation === null;
  const errorCode = errorKey(firstValue(sp.erro));
  const fetched = fetchedCount(sp);
  const error = errorCode ? t(errorCode) : null;
  const starLabel = (n: number) => t("stars", { n });
  const canPublish = (a: Review) => google.type === "conectado" && isGoogleReview(a.id) && a.id.startsWith(`${business.googleLocation}/`) && publishableText(a) !== null;
  const activeFilter = filterOf(sp);
  const now = new Date();
  const summary = summarizeReviews(state.avaliacoes, now);
  const order = sortOf(sp);
  const list = sortReviews(filter(state.avaliacoes, activeFilter), order);
  const shown = list.slice(0, shownOf(sp));
  const back = hrefOf(sp, {});
  const none = state.avaliacoes.length === 0;
  const canReply = google.type === "conectado" && !notLinked;
  const fetchLook = canReply && summary.waiting > 0 ? "oml-btn2" : "oml-btn";
  const source = notLinked ? (
    <Link className="oml-btn" href="/app/connections">
      {t("openConnections")}
    </Link>
  ) : google.type === "conectado" ? (
    <WriterOnly>
      <ActionForm action={searchGoogleAction}>
        <input type="hidden" name="volta" value={back} />
        <input type="hidden" name={BUSINESS_PARAM} value={business.id} />
        <PendingButton className={fetchLook} pendingLabel={t("fetching")}>
          {t("fetchGoogle")}
        </PendingButton>
      </ActionForm>
    </WriterOnly>
  ) : (
    <WriterOnly>
      <ConnectGoogle google={google} t={t} />
    </WriterOnly>
  );

  return (
    <div className="oml-page ap">
      <PageHeader title={t("title")} lede={t("lede")}>
        <BusinessSelect />
        {none ? null : source}
      </PageHeader>
      <ReviewTabs current="profile" queued={queued} />
      <CleanAddress params={SAID_ONCE} />
      {google.type === "caiu" ? <p className="oml-notice" data-tone="warn">{t("googleDropped")}</p> : null}
      {notLinked && !none ? <p className="oml-notice">{t("notLinked", { name: business.name })}</p> : null}
      {fetched !== null ? (
        <p className="oml-notice" data-tone="ok" role="status">
          {t("fetchDone", { n: fetched })}
        </p>
      ) : null}
      {error ? (
        <p className="oml-notice" data-tone="bad" role="alert">
          {error}
        </p>
      ) : null}
      {none ? (
        <section className="oml-empty">
          <p className="oml-p">{notLinked ? t("notLinked", { name: business.name }) : google.type === "conectado" ? t("emptyConnected") : t("emptyDisconnected")}</p>
          {source}
        </section>
      ) : (
        <ReviewsOverview summary={summary} own={own} themes={sentiments.own?.status === "ready" ? sentiments.own.themes : []} sp={sp} main={canReply} t={t} themeT={themeT as unknown as Translate} locale={locale} />
      )}
      <ReviewGoalSection accountId={ctx.accountId} profileId={business.id} />
      {none ? null : <ProfileFilters t={t} starLabel={starLabel} sp={sp} activeFilter={activeFilter} order={order} summary={summary} />}
      {summary.created + summary.changed > 0 ? (
        <div className={styles.changes} role="status">
          <span className="oml-s">{changeNotice(t, summary.created, summary.changed)}</span>
          <WriterOnly>
            <ActionForm action={markSeenAction}>
              <input type="hidden" name="volta" value={back} />
              <input type="hidden" name={BUSINESS_PARAM} value={business.id} />
              <PendingButton className="oml-btn3 oml-sm">
                {t("markSeen")}
              </PendingButton>
            </ActionForm>
          </WriterOnly>
        </div>
      ) : null}
      {!none && list.length === 0 ? (
        <section id={LIST_ANCHOR.slice(1)} className="oml-empty">
          <p className="oml-p">{t("emptyFilter")}</p>
          <Link className="oml-btn2 oml-sm" href="/app/reviews" scroll={false}>
            {t("clearFilters")}
          </Link>
        </section>
      ) : null}
      {shown.length ? (
        <div id={LIST_ANCHOR.slice(1)} className={`oml-card oml-flush ${styles.listCard}`}>
          <ul className={styles.list} aria-label={t("listLabel")}>
            {shown.map((a) => (
              <ProfileReviewItem key={a.id} a={a} auto={autoReplies.get(a.id)} t={t} inboxT={inboxT} starLabel={starLabel} locale={locale} now={now} ctx={ctx} businessId={business.id} back={back} canPublish={canPublish(a)} />
            ))}
          </ul>
          <div className={styles.more}>
            <span className="oml-s">
              {[t("shown", { shown: shown.length, total: list.length }), state.creditos > 0 ? t("creditsSpent", { n: state.creditos }) : null].filter(Boolean).join(" · ")}
            </span>
            {shown.length < list.length ? (
              <Link className="oml-btn2 oml-sm" href={hrefOf(sp, { n: String(shown.length + REVIEWS_PER_STEP) })} scroll={false}>
                {t("showMore", { n: Math.min(REVIEWS_PER_STEP, list.length - shown.length) })}
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
