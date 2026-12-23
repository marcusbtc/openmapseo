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
import estilos from "@/features/reviews/reviews.module.css";
import { ProfileFilters } from "@/features/reviews/profile-filters";
import { ProfileReviewItem } from "@/features/reviews/profile-review-item";
import { filterOf, hrefDe, um, type Search } from "@/features/reviews/profile-search";
import { readBusinessReviews, reviewsContext } from "@/features/reviews/account";
import "@/ui/app/reviews-posts.css";
import { BUSINESS_PARAM } from "@/features/businesses/address";
import { businessScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";
import { ConnectGoogle, ReviewsWithoutBusiness } from "@/features/reviews/connect-google";
import { ReviewTabs } from "@/features/reviews/tabs";
import { reviewsOf } from "@/features/reviews/review-scope";
import { queuedCount } from "@/features/reviews/inbox-store";
import { currentScope } from "@/features/team/scope";
import { autoProgressOf } from "@/features/reviews/auto-reply";
import type { AutoProgress } from "@/features/reviews/auto-reply-model";
import { PendingButton } from "@/features/reviews/pending-button";
import { fetchedCount } from "@/features/reviews/fetch-result";
import { ReviewGoalSection } from "@/features/review-goal/section";
import "@/features/review-goal/review-goal.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("reviews")) } };
}

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const screen = await businessScreen("/app/reviews", sp);
  if (screen.notice) return screen.notice;
  const [tt, ti, locale] = await Promise.all([getTranslations("app.reviews"), getTranslations("app.reviewsInbox"), getLocale()]);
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
  const owns = await reviewsOf(ctx.accountId, business, scope?.perfis !== null);
  const [state, google, queued, autoReplies] = await Promise.all([
    readBusinessReviews(ctx.accountId, owns),
    googleLink(ctx.accountId),
    queuedCount(ctx.accountId, business.googleLocation ? [business.googleLocation] : []),
    business.googleLocation ? autoProgressOf(ctx.accountId, business.googleLocation) : new Map<string, AutoProgress>(),
  ]);
  const notLinked = google.tipo === "conectado" && business.googleLocation === null;
  const errorCode = errorKey(um(sp.erro));
  const fetched = fetchedCount(sp);
  const error = errorCode ? t(errorCode) : null;
  const starLabel = (n: number) => t("stars", { n });
  const canPublish = (a: Review) => google.tipo === "conectado" && isGoogleReview(a.id) && a.id.startsWith(`${business.googleLocation}/`) && publishableText(a) !== null;
  const activeFilter = filterOf(sp);
  const list = filter(state.avaliacoes, activeFilter);
  const newItems = state.avaliacoes.filter((a) => a.sinal === "nova").length;
  const changed = state.avaliacoes.filter((a) => a.sinal === "mudou").length;
  const back = hrefDe(sp, {});
  const now = new Date();
  const none = state.avaliacoes.length === 0;
  const source = notLinked ? (
    <Link className="oml-btn" href="/app/connections">
      {t("openConnections")}
    </Link>
  ) : google.tipo === "conectado" ? (
    <form action={searchGoogleAction}>
      <input type="hidden" name="volta" value={back} />
      <input type="hidden" name={BUSINESS_PARAM} value={business.id} />
      <PendingButton className="oml-btn" pendingLabel={t("fetching")}>
        {t("fetchGoogle")}
      </PendingButton>
    </form>
  ) : (
    <ConnectGoogle google={google} t={t} />
  );

  return (
    <div className="oml-page ap">
      <PageHeader title={t("title")} lede={t("lede")}>
        <BusinessSelect />
        {none ? null : source}
      </PageHeader>
      <ReviewTabs current="profile" queued={queued} />
      <ReviewGoalSection accountId={ctx.accountId} profileId={business.id} />
      {google.tipo === "caiu" ? <p className="oml-notice">{t("googleDropped")}</p> : null}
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
      {newItems + changed > 0 ? (
        <div className={`oml-soft oml-row oml-sp ${estilos.band}`} role="status">
          <span className={estilos.bandText}>{changeNotice(t, newItems, changed)}</span>
          <form action={markSeenAction}>
            <input type="hidden" name="volta" value={back} />
            <input type="hidden" name={BUSINESS_PARAM} value={business.id} />
            <button className="oml-btn3 oml-sm" type="submit">
              {t("markSeen")}
            </button>
          </form>
        </div>
      ) : null}
      {none ? (
        <section className="oml-empty">
          <p className="oml-p">{notLinked ? t("notLinked", { name: business.name }) : google.tipo === "conectado" ? t("emptyConnected") : t("emptyDisconnected")}</p>
          {source}
        </section>
      ) : (
        <ProfileFilters t={t} starLabel={starLabel} sp={sp} activeFilter={activeFilter} creditos={state.creditos} />
      )}
      {!none && list.length === 0 ? (
        <section className="oml-empty">
          <p className="oml-p">{t("emptyFilter")}</p>
          <Link className="oml-btn2 oml-sm" href="/app/reviews">
            {t("clearFilters")}
          </Link>
        </section>
      ) : null}
      <ul className={estilos.list} aria-label={t("listLabel")}>
        {list.map((a) => (
          <ProfileReviewItem key={a.id} a={a} auto={autoReplies.get(a.id)} t={t} inboxT={inboxT} starLabel={starLabel} locale={locale} now={now} ctx={ctx} businessId={business.id} back={back} canPublish={canPublish(a)} />
        ))}
      </ul>
    </div>
  );
}
