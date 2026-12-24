import type { ReactNode } from "react";

import { signed, toneOf } from "@/features/health/change";
import type { Translate } from "@/features/health/types";
import { dateFormatter } from "@/platform/i18n/dates";
import { count } from "@/ui/state/state";
import { Summary } from "@/ui/state/state-view";

import { CHECKS } from "./analyze";
import { openFixes, visualState } from "./fixes";
import type { AuditPoint, LatestAudit } from "./run";
import { SitePreview, type PreviewBusiness } from "./site-preview";
import type { AuditTranslator } from "./words";

function ScoreTrend({ points, day, t }: { points: readonly AuditPoint[]; day: Intl.DateTimeFormat; t: AuditTranslator }) {
  return (
    <ol className="site-trend" aria-label={t("trendLabel")}>
      {points.map((point, n) => (
        <li key={point.at.toISOString()} data-current={n === points.length - 1 ? "" : undefined} title={`${day.format(point.at)}: ${point.score}`}>
          <span className="site-trend-score">{point.score}</span>
          <i style={{ height: `${Math.max(4, point.score * 0.44)}px` }} aria-hidden="true" />
          <span className="site-trend-day">{day.format(point.at)}</span>
        </li>
      ))}
    </ol>
  );
}

const TREND_SHOWN = 5;

export function AuditHero({ latest, site, business, action, t, ts, language }: { latest: LatestAudit | null; site: string; business: PreviewBusiness; action: ReactNode; t: AuditTranslator; ts: Translate; language: string }) {
  const checks = latest?.result.checks ?? [];
  const fixes = openFixes(checks);
  const day = dateFormatter(language, { day: "numeric", month: "short" });
  const before = latest?.history.at(-2) ?? null;
  const delta = latest && before ? latest.result.score - before.score : null;
  return (
    <section className="site-hero" aria-labelledby="site-score-title" data-audit={latest ? "summary" : "first"}>
      <div className="site-hero-text">
        {latest ? (
          <>
            <h2 className="site-hero-label" id="site-score-title">
              {t("scoreLabel")}
            </h2>
            <p className="site-hero-score">
              <strong>{latest.result.score}</strong> <span>{t("scoreNote")}</span>
            </p>
            <p className="site-hero-verdict">{t("verdict", { n: fixes.length })}</p>
            {delta !== null && before ? (
              <p className="site-hero-change" data-tone={toneOf(delta)}>
                {delta === 0 ? t("changeNone", { date: day.format(before.at) }) : t("change", { delta: signed(delta), date: day.format(before.at) })}
              </p>
            ) : null}
            <Summary count={count(CHECKS.map((id) => visualState(checks.find((check) => check.id === id))))} ts={ts} />
            {latest.history.length > 1 ? <ScoreTrend points={latest.history.slice(-TREND_SHOWN)} day={day} t={t} /> : null}
          </>
        ) : (
          <>
            <h2 className="site-hero-pitch" id="site-score-title">
              {t("firstTitle")}
            </h2>
            <p className="site-hero-verdict">{t("firstText")}</p>
          </>
        )}
        <div className="site-hero-foot">
          {latest ? <p className="site-hero-date">{t("lastRun", { date: dateFormatter(language, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(latest.em) })}</p> : null}
          {action}
        </div>
      </div>
      <div className="site-stage">
        <SitePreview site={site} business={business} checks={checks} fixes={fixes} t={t} language={language} />
      </div>
    </section>
  );
}
