import { ArrowRight, Star } from "lucide-react";

import type { OwnRating } from "@/features/gbp/own-rating";
import type { Translate } from "@/features/health/types";
import { Stars } from "@/features/home/charts";
import { reviewGoal } from "@/features/review-goal/goal";
import type { ThemeShare } from "@/features/sentiment/themes";
import Link from "@/ui/app/link";
import { WriterOnly } from "@/ui/app/writer";

import { MonthsChart } from "./months-chart";
import styles from "./overview.module.css";
import { hrefOf, LIST_ANCHOR, firstValue, type Search } from "./profile-search";
import { themeSides, type ReviewsSummary } from "./summary";

type Shared = { summary: ReviewsSummary; t: Translate; locale: string };

const tenths = (value: number, locale: string) => value.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function nextTenth(rating: number, count: number): { target: number; needed: number } | null {
  const target = Math.round((rating + 0.1) * 10) / 10;
  if (target >= 5) return null;
  const { needed } = reviewGoal({ rating, count, target });
  return needed ? { target, needed } : null;
}

function RatingCard({ summary, own, sp, t, locale }: Shared & { own: OwnRating; sp: Search }) {
  const rating = own.rating ?? summary.average;
  const goal = own.rating !== null && own.reviewCount ? nextTenth(own.rating, own.reviewCount) : null;
  const partial = own.reviewCount !== null && own.reviewCount > summary.total;
  const chosen = firstValue(sp.e);
  return (
    <section className="oml-card" aria-labelledby="reviews-rating-title">
      <h2 id="reviews-rating-title" className="oml-h2">
        {t("overview.ratingTitle")}
      </h2>
      {rating === null ? null : (
        <div className={styles.score}>
          <span className={styles.big}>{tenths(rating, locale)}</span>
          <div className={styles.scoreText}>
            <Stars rating={rating} aria={t("overview.ratingAria", { rating: tenths(rating, locale) })} />
            <span className="oml-s">{own.rating !== null && own.reviewCount !== null ? t("overview.onGoogle", { n: own.reviewCount }) : t("overview.fetchedHere", { n: summary.total })}</span>
          </div>
        </div>
      )}
      <ul className={styles.ratings} aria-label={t("overview.ratingsLabel")}>
        {summary.ratings.map(({ stars, count, percent }) => {
          const current = chosen === String(stars);
          return (
            <li key={stars}>
              <Link className={styles.ratingRow} href={`${hrefOf(sp, { e: current ? null : String(stars) })}${LIST_ANCHOR}`} aria-current={current ? "true" : undefined}>
                <span className="cx-only-reader">{t("overview.ratingRow", { stars, n: count, percent })}</span>
                <span className={styles.ratingName} aria-hidden="true">
                  {stars}
                  <Star size={16} fill="var(--color-star)" color="var(--color-star)" aria-hidden="true" />
                </span>
                <span className="oml-bar">
                  <i style={{ width: `${percent}%` }} />
                </span>
                <span className={styles.ratingCount} aria-hidden="true">{count.toLocaleString(locale)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      {partial ? <p className="oml-hint">{t("overview.partial", { n: summary.total })}</p> : null}
      {goal ? <p className={styles.goal}>{t("overview.goal", { n: goal.needed, target: tenths(goal.target, locale) })}</p> : null}
    </section>
  );
}

function PaceCard({ summary, t, locale }: Shared) {
  return (
    <section className={`oml-card ${styles.pace}`} aria-labelledby="reviews-pace-title">
      <h2 id="reviews-pace-title" className="oml-h2">
        {t("overview.monthsTitle")}
      </h2>
      <p className={styles.fact}>
        <span className={styles.number}>{summary.last30Days.toLocaleString(locale)}</span>
        <span className="oml-s">{t("overview.last30", { before: summary.previous30Days })}</span>
      </p>
      <MonthsChart months={summary.months} t={t} locale={locale} />
    </section>
  );
}

function RepliesCard({ summary, main, t, locale }: Shared & { main: boolean }) {
  const { waiting, waitingLow, drafts, approved } = summary;
  const lines = [
    { key: "waitingLow", n: waitingLow, href: hrefOf({}, { s: "1", e: "low" }) },
    { key: "drafts", n: drafts, href: hrefOf({}, { f: "aguardando" }) },
    { key: "approved", n: approved, href: hrefOf({}, { f: "aprovada" }) },
  ].filter((line) => line.n > 0);
  return (
    <section className={`oml-card ${styles.replies}`} aria-labelledby="reviews-replies-title">
      <h2 id="reviews-replies-title" className="oml-h2">
        {t("overview.repliesTitle")}
      </h2>
      <p className={styles.fact}>
        <span className={styles.number}>{waiting.toLocaleString(locale)}</span>
        <span className="oml-s">{t("overview.waiting", { n: waiting })}</span>
      </p>
      <div className={styles.rate}>
        <span className="oml-bar">
          <i style={{ width: `${summary.answeredPercent}%` }} />
        </span>
        <span className="oml-s">{t("overview.answered", { percent: summary.answeredPercent, answered: summary.answered, total: summary.total })}</span>
      </div>
      {lines.length ? (
        <ul className={styles.lines}>
          {lines.map((line) => (
            <li key={line.key}>
              <Link className={styles.line} href={`${line.href}${LIST_ANCHOR}`}>
                {t(`overview.lines.${line.key}`, { n: line.n })}
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {waiting ? (
        <WriterOnly>
          <Link className={`${main ? "oml-btn" : "oml-btn2"} ${styles.reply}`} href={`${hrefOf({}, { s: "1" })}${LIST_ANCHOR}`}>
            {t("overview.reply")}
          </Link>
        </WriterOnly>
      ) : null}
    </section>
  );
}

function ThemesCard({ themes, t, themeT }: { themes: readonly ThemeShare[]; t: Translate; themeT: Translate }) {
  const { praised, criticized } = themeSides(themes);
  if (!praised.length && !criticized.length) return null;
  const highest = Math.max(...praised.map((theme) => theme.positive), ...criticized.map((theme) => theme.negative));
  const side = (part: "good" | "low", title: string, items: ThemeShare[], marks: (theme: ThemeShare) => number, label: string) =>
    items.length ? (
      <div className={styles.side}>
        <h3 className="oml-s">{title}</h3>
        <ul>
          {items.map((item) => (
            <li key={item.theme}>
              <strong>{themeT(`themes.${item.theme}`)}</strong>
              <span className={styles.themeBar} aria-hidden="true">
                <i data-part={part} style={{ width: `${(marks(item) / highest) * 100}%` }} />
              </span>
              <span className="oml-s">{t(label, { n: marks(item) })}</span>
            </li>
          ))}
        </ul>
      </div>
    ) : null;
  return (
    <section className="oml-card" aria-labelledby="reviews-themes-title">
      <div className={styles.themesHead}>
        <h2 id="reviews-themes-title" className="oml-h2">
          {t("overview.themesTitle")}
        </h2>
        <Link className="oml-btn3 oml-sm" href="/app/reviews/themes">
          {t("overview.themesOpen")}
        </Link>
      </div>
      <div className={styles.sides}>
        {side("good", t("overview.praised"), praised, (theme) => theme.positive, "overview.praise")}
        {side("low", t("overview.criticized"), criticized, (theme) => theme.negative, "overview.criticism")}
      </div>
    </section>
  );
}

export function ReviewsOverview({ summary, own, themes, sp, main, t, themeT, locale }: Shared & { own: OwnRating; themes: readonly ThemeShare[]; sp: Search; main: boolean; themeT: Translate }) {
  return (
    <>
      <div className={styles.grid}>
        <RatingCard summary={summary} own={own} sp={sp} t={t} locale={locale} />
        <PaceCard summary={summary} t={t} locale={locale} />
        <RepliesCard summary={summary} main={main} t={t} locale={locale} />
      </div>
      <ThemesCard themes={themes} t={t} themeT={themeT} />
    </>
  );
}
