import { Activity, ArrowDown, ArrowRight, ArrowUp, Eye, Star, Users, type LucideIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import Link from "@/ui/app/link";

import { Stars } from "./charts";
import type { HealthTrend, Performance, Trend } from "./dashboard-model";

const WIDTH = 170;
const HEIGHT = 34;

function Sparkline({ values }: { values: readonly number[] }) {
  if (values.length < 2) return null;
  const high = Math.max(...values);
  const spread = high - Math.min(...values);
  const low = Math.max(0, Math.min(...values) - Math.max(spread, high * 0.1));
  const y = (value: number) => HEIGHT - 2 - ((value - low) / (high - low || 1)) * (HEIGHT - 5);
  const line = values.map((value, index) => `${index ? "L" : "M"}${((index / (values.length - 1)) * WIDTH).toFixed(1)} ${y(value).toFixed(1)}`).join("");
  return (
    <svg className="db-spark" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={`${line}V${HEIGHT}H0Z`} />
      <path d={line} />
    </svg>
  );
}

function Stat({ icon: Icon, label, href, title, children }: { icon: LucideIcon; label: string; href: string | null; title?: string; children: ReactNode }) {
  const content = (
    <>
      <span className="db-stat-label">
        <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
        {label}
      </span>
      {children}
    </>
  );
  return href ? (
    <Link className="oml-card db-stat" href={href} title={title}>
      {content}
    </Link>
  ) : (
    <div className="oml-card db-stat">{content}</div>
  );
}

function Change({ amount, words, children }: { amount: number; words: { up: string; down: string }; children: string }) {
  const Arrow = amount > 0 ? ArrowUp : ArrowDown;
  return (
    <span className="db-stat-change" data-direction={amount > 0 ? "up" : "down"}>
      <Arrow size={14} strokeWidth={2} aria-hidden="true" />
      <span className="cx-only-reader">{amount > 0 ? words.up : words.down} </span>
      {children}
    </span>
  );
}

const Missing = ({ children, link }: { children: string; link?: string }) => (
  <>
    <span className="db-stat-missing">{children}</span>
    {link ? (
      <span className="db-stat-link">
        {link}
        <ArrowRight size={14} strokeWidth={2} aria-hidden="true" />
      </span>
    ) : null}
  </>
);

export type StatCardsProps = { rating: number | null; reviews: number | null; performance: Performance | null; health: HealthTrend | null; connected: boolean; shared?: boolean; locale: string; day: (date: Date) => string };

export async function StatCards({ rating, reviews, performance, health, connected, shared = false, locale, day }: StatCardsProps) {
  const [t, home] = await Promise.all([getTranslations("app.dashboard"), getTranslations("app.home")]);
  const number = new Intl.NumberFormat(locale);
  const words = { up: t("up"), down: t("down") };
  const stars = rating?.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  const traffic = (icon: LucideIcon, label: string, trend: Trend | undefined) => (
    <Stat icon={icon} label={label} href={connected && !shared ? "/app/insights" : null} title={t("monthMeaning")}>
      {connected && trend ? (
        <>
          <span className="db-stat-number">{number.format(trend.total)}</span>
          {trend.change ? (
            <Change amount={trend.change} words={words}>
              {t("monthChange", { n: number.format(Math.abs(trend.change)) })}
            </Change>
          ) : (
            <span className="db-stat-detail">{t(trend.change === null ? "monthOnly" : "monthSame")}</span>
          )}
          <Sparkline values={trend.line} />
        </>
      ) : connected ? (
        <Missing link={shared ? undefined : t("statFetch")}>{t("statNoNumbers")}</Missing>
      ) : (
        <Missing>{t("statConnect")}</Missing>
      )}
    </Stat>
  );

  return (
    <div className="db-stats">
      {traffic(Users, t("statContacts"), performance?.contacts)}
      {traffic(Eye, t("statViews"), performance?.views)}
      <Stat icon={Star} label={t("statRating")} href={connected && !shared ? "/app/reviews" : null}>
        {rating !== null && rating > 0 ? (
          <>
            <span className="db-stat-number">{stars}</span>
            <span className="db-stat-detail">{t("statReviews", { n: reviews ?? 0 })}</span>
            <span className="db-stat-stars">
              <Stars rating={rating} aria={home("stars", { rating: stars ?? "" })} />
            </span>
          </>
        ) : (
          <Missing>{t("statNoRating")}</Missing>
        )}
      </Stat>
      <Stat icon={Activity} label={home("healthTitle")} href={shared ? null : "/app/health"}>
        {health ? (
          <>
            <span className="db-stat-number">{health.score}</span>
            {health.change?.points ? (
              <Change amount={health.change.points} words={words}>
                {t("pointsSince", { n: Math.abs(health.change.points), date: day(health.change.since) })}
              </Change>
            ) : (
              <span className="db-stat-detail">{health.change ? t("sameSince", { date: day(health.change.since) }) : t("statFirstReading")}</span>
            )}
            <Sparkline values={health.line} />
          </>
        ) : (
          <Missing link={shared ? undefined : t("statReadHealth")}>{t("statNoReading")}</Missing>
        )}
      </Stat>
    </div>
  );
}
