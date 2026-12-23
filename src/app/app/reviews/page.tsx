import { screenTitle } from "@/demo/health";
import { getLocale, getTranslations } from "next-intl/server";

import type { Metadata } from "next";
import Link from "next/link";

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
import { reviewsContext, readAccount } from "@/features/reviews/account";
import "@/ui/app/reviews-posts.css";
import { clientGuard } from "@/features/team/guard";
import { ReviewTabs } from "@/features/reviews/tabs";
import { reviewLocations, visibleState } from "@/features/reviews/review-scope";
import { queuedCount } from "@/features/reviews/inbox-store";
import { currentScope } from "@/features/team/scope";
import { autoProgressOf } from "@/features/reviews/auto-reply";
import { PendingButton } from "@/features/reviews/pending-button";
import { fetchedCount } from "@/features/reviews/fetch-result";
import { ReviewGoalSection } from "@/features/review-goal/section";
import "@/features/review-goal/review-goal.css";

const CONNECT = "/api/app/connect/google-empresa";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("reviews")) } };
}

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const lockout = await clientGuard();
  if (lockout) return lockout;
  const [sp, tt, ti, locale] = await Promise.all([searchParams, getTranslations("app.reviews"), getTranslations("app.reviewsInbox"), getLocale()]);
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
  const scope = await currentScope();
  const locations = scope ? await reviewLocations(scope) : [];
  const [stored, google, queued, autoReplies] = await Promise.all([readAccount(ctx.accountId), googleLink(ctx.accountId), queuedCount(ctx.accountId, locations), autoProgressOf(ctx.accountId)]);
  const state = visibleState(stored, locations);
  const errorCode = errorKey(um(sp.erro));
  const fetched = fetchedCount(sp);
  const error = errorCode ? t(errorCode) : null;
  const starLabel = (n: number) => t("stars", { n });
  const canPublish = (a: Review) => google.tipo === "conectado" && isGoogleReview(a.id) && publishableText(a) !== null;
  const activeFilter = filterOf(sp);
  const list = filter(state.avaliacoes, activeFilter);
  const newItems = state.avaliacoes.filter((a) => a.sinal === "nova").length;
  const changed = state.avaliacoes.filter((a) => a.sinal === "mudou").length;
  const back = hrefDe(sp, {});
  const now = new Date();
  const none = state.avaliacoes.length === 0;
  const source =
    google.tipo === "conectado" ? (
      <form action={searchGoogleAction}>
        <input type="hidden" name="volta" value={back} />
        <PendingButton className="oml-btn" pendingLabel={t("fetching")}>
          {t("fetchGoogle")}
        </PendingButton>
      </form>
    ) : (
      <a className="oml-btn" href={google.oauth ? CONNECT : "/app/connections"} data-connect-google="">
        {t("connectGoogle")}
      </a>
    );

  return (
    <div className="oml-page ap">
      <PageHeader title={t("title")} lede={t("lede")}>
        {none ? null : source}
      </PageHeader>
      <ReviewTabs current="profile" queued={queued} />
      <ReviewGoalSection accountId={ctx.accountId} />
      {google.tipo === "caiu" ? <p className="oml-notice">{t("googleDropped")}</p> : null}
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
            <button className="oml-btn3 oml-sm" type="submit">
              {t("markSeen")}
            </button>
          </form>
        </div>
      ) : null}
      {none ? (
        <section className="oml-empty">
          <p className="oml-p">{google.tipo === "conectado" ? t("emptyConnected") : t("emptyDisconnected")}</p>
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
          <ProfileReviewItem key={a.id} a={a} auto={autoReplies.get(a.id)} t={t} inboxT={inboxT} starLabel={starLabel} locale={locale} now={now} ctx={ctx} back={back} canPublish={canPublish(a)} />
        ))}
      </ul>
    </div>
  );
}
