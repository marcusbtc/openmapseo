import { getLocale, getTranslations } from "next-intl/server";

import type { Translate } from "@/features/health/types";
import { formatDate } from "@/platform/i18n/dates";
import Link from "@/ui/app/link";

import { Stars } from "./charts";
import type { Dashboard } from "./dashboard-data";
import type { KeywordMap, Performance, ReviewSummary, Rivals, Step } from "./dashboard-model";
import { HealthCard } from "./health-card";
import { aggregateHealth, type HomeProfile } from "./model";
import { NextSteps } from "./next-steps";
import { PerformanceChart } from "./performance-chart";
import { EmptyRankMap, RankMap, type RankMapView } from "./rank-map";
import { relativeTime } from "./relative-time";

type DashboardT = Awaited<ReturnType<typeof getTranslations<"app.dashboard">>>;
type Shared = { t: DashboardT; locale: string; ago: (date: Date) => string };

function mapView(map: KeywordMap, { t, locale, ago }: Shared): RankMapView {
  const percent = (value: number) => `${value.toLocaleString(locale)}%`;
  const { previous } = map;
  return {
    id: map.id,
    keyword: map.keyword,
    size: map.size,
    pins: map.pins,
    bands: map.bands,
    percent: percent(map.top3Percent),
    points: t("mapPointsOf", { n: map.inTop3, total: map.total }),
    nearAverage: map.nearAverage.toLocaleString(locale, { maximumFractionDigits: 1 }),
    readAgo: ago(map.readAt),
    before: previous
      ? {
          percent: percent(previous.top3Percent),
          since: formatDate(previous.readAt, locale, { day: "numeric", month: "short" }),
          direction: map.top3Percent > previous.top3Percent ? "up" : map.top3Percent < previous.top3Percent ? "down" : "same",
        }
      : null,
  };
}

function PerformanceCard({ performance, connected, t, locale }: Shared & { performance: Performance | null; connected: boolean }) {
  const day = (iso: string) => formatDate(`${iso}T00:00:00Z`, locale, { day: "numeric", month: "short", timeZone: "UTC" });
  const range = (from: string, to: string) => `${day(from)} – ${day(to)}`;
  const previousDate = (index: number) => {
    const date = new Date(`${performance!.previousFrom}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + index);
    return day(date.toISOString().slice(0, 10));
  };
  return (
    <section className="oml-card db-performance" aria-labelledby="db-performance-title">
      <div className="db-head">
        <h2 id="db-performance-title" className="oml-h2">
          {t("performanceTitle")}
        </h2>
        {performance ? (
          <Link className="oml-btn3 oml-sm" href="/app/insights">
            {t("performanceOpen")}
          </Link>
        ) : null}
      </div>
      {performance ? (
        <PerformanceChart
          metrics={performance.metrics}
          dates={performance.days.map(day)}
          previousDates={performance.days.map((_, index) => previousDate(index))}
          range={range(performance.from, performance.to)}
          previousRange={range(performance.previousFrom, performance.previousTo)}
        />
      ) : (
        <div className="db-blank">
          <p className="oml-p">{t(connected ? "performanceWaiting" : "performanceConnect")}</p>
          <Link className="oml-btn2 oml-sm" href={connected ? "/app/insights" : "/app/connections"}>
            {t(connected ? "performanceOpen" : "performanceConnectAction")}
          </Link>
        </div>
      )}
    </section>
  );
}

function ReviewsCard({ profile, reviews, t, home, locale, ago }: Shared & { profile: HomeProfile; reviews: ReviewSummary | null; home: Translate }) {
  const rating = profile.nota?.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return (
    <section className="oml-card db-reviews" aria-labelledby="db-reviews-title">
      <div className="db-head">
        <h2 id="db-reviews-title" className="oml-h2">
          {t("reviewsTitle")}
        </h2>
        <Link className="oml-btn3 oml-sm" href="/app/reviews">
          {t("reviewsOpen")}
        </Link>
      </div>
      <div className="db-rating">
        <span className="db-rating-number">{rating ?? "–"}</span>
        <div className="db-rating-text">
          {profile.nota === null ? null : <Stars nota={profile.nota} aria={home("stars", { rating: rating! })} />}
          <span className="oml-s">
            {[profile.avaliacoes === null ? home("noRating") : t("reviewsCount", { n: profile.avaliacoes }), reviews ? t("reviewsRecent", { n: reviews.last30Days }) : null].filter(Boolean).join(" · ")}
          </span>
        </div>
      </div>
      {reviews ? (
        <ul className="db-review-list">
          {reviews.lines.map((line) => (
            <li key={line.id}>
              <div className="db-review-head">
                <span className="db-review-author">{line.author}</span>
                <Stars nota={line.stars} aria={home("stars", { rating: line.stars })} />
                <span className="oml-s">{ago(line.reviewedAt)}</span>
                <span className="oml-tag" data-tone={line.answered ? "ok" : "warn"}>
                  {t(line.answered ? "reviewAnswered" : "reviewWaiting")}
                </span>
              </div>
              {line.text ? <p className="db-review-text">{line.text}</p> : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="oml-p">{t("reviewsEmpty")}</p>
      )}
    </section>
  );
}

function RivalsCard({ rivals, t, locale }: Shared & { rivals: Rivals | null }) {
  return (
    <section className="oml-card db-rivals" aria-labelledby="db-rivals-title">
      <div className="db-head">
        <h2 id="db-rivals-title" className="oml-h2">
          {t("rivalsTitle")}
        </h2>
        {rivals ? (
          <Link className="oml-btn3 oml-sm" href="/app/competitors">
            {t("rivalsOpen")}
          </Link>
        ) : null}
      </div>
      {rivals ? (
        <>
          <p className="oml-s">{t("rivalsTerm", { term: rivals.term })}</p>
          <div className="oml-t-scroll">
            <table className="oml-t oml-t-tabular oml-t-open">
              <thead>
                <tr>
                  <th scope="col">{t("rivalsRank")}</th>
                  <th scope="col">{t("rivalsName")}</th>
                  <th scope="col" className="oml-t-num">
                    {t("rivalsRating")}
                  </th>
                  <th scope="col" className="oml-t-num">
                    {t("rivalsReviews")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rivals.lines.map((line) => (
                  <tr key={`${line.rank}-${line.name}`} className="db-rival" data-you={line.you ? "" : undefined}>
                    <td>{line.rank ?? t("rivalsOut")}</td>
                    <td>
                      {line.name}
                      {line.you ? <span className="db-you">{t("rivalsYou")}</span> : null}
                    </td>
                    <td className="oml-t-num">{line.rating?.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) ?? "–"}</td>
                    <td className="oml-t-num">{line.reviewCount?.toLocaleString(locale) ?? "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="db-blank">
          <p className="oml-p">{t("rivalsEmpty")}</p>
          <Link className="oml-btn2 oml-sm" href="/app/competitors">
            {t("stepRivalsAction")}
          </Link>
        </div>
      )}
    </section>
  );
}

export async function BusinessDashboard({ profile, dashboard, steps, connected, now }: { profile: HomeProfile; dashboard: Dashboard; steps: Step[]; connected: boolean; now: Date }) {
  const [t, home, health, locale] = await Promise.all([getTranslations("app.dashboard"), getTranslations("app.home"), getTranslations("app.health"), getLocale()]);
  const shared: Shared = { t, locale, ago: relativeTime(locale, now) };
  const homeText = home as unknown as Translate;
  const { maps, performance, reviews, rivals } = dashboard;
  return (
    <>
      <div className="db-top">
        {maps.length ? <RankMap key={profile.id} name={profile.nome} maps={maps.map((map) => mapView(map, shared))} /> : <EmptyRankMap name={profile.nome} />}
        <NextSteps steps={steps} lead={maps.length > 0} />
      </div>
      <div className="db-middle">
        <PerformanceCard {...shared} performance={performance} connected={connected} />
        <HealthCard t={homeText} health={aggregateHealth([profile])} viewedId={profile.id} itemName={(id) => (health as unknown as Translate)(`item.${id}`)} />
      </div>
      <div className="db-bottom">
        <ReviewsCard {...shared} profile={profile} reviews={reviews} home={homeText} />
        <RivalsCard {...shared} rivals={rivals} />
      </div>
    </>
  );
}
