import { signed, toneOf } from "@/features/health/change";
import type { Translate } from "@/features/health/types";
import { dateFormatter } from "@/platform/i18n/dates";
import { count } from "@/ui/state/state";
import { Summary } from "@/ui/state/state-view";

import { VIEW_CHECKS, type AuditView } from "./analyze";
import { visualState } from "./fixes";
import type { AuditReading, AuditSide, SiteAudit } from "./reading";
import type { AuditPoint } from "./run";
import { RunAuditButton } from "./run-button";
import { ShopPreview } from "./shop-preview";
import { SitePreview } from "./site-preview";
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

function Score({ view, reading, t, ts, language }: { view: AuditView; reading: AuditReading; t: AuditTranslator; ts: Translate; language: string }) {
  const { score, checks, fixes, history } = reading;
  const day = dateFormatter(language, { day: "numeric", month: "short" });
  const before = history.at(-2);
  return (
    <>
      <h2 className="site-hero-label" id="site-score-title">
        {t(view === "shop" ? "shopScoreLabel" : "scoreLabel")}
      </h2>
      <p className="site-hero-score">
        <strong>{score}</strong> <span>{t("scoreNote")}</span>
      </p>
      <p className="site-hero-verdict">{t(view === "shop" ? "shopVerdict" : "verdict", { n: fixes.length })}</p>
      {before ? (
        <p className="site-hero-change" data-tone={toneOf(score - before.score)}>
          {t(score === before.score ? "changeNone" : "change", { delta: signed(score - before.score), date: day.format(before.at) })}
        </p>
      ) : null}
      <Summary count={count(VIEW_CHECKS[view].map((id) => visualState(checks.find((check) => check.id === id))))} ts={ts} />
      {before ? <ScoreTrend points={history.slice(-TREND_SHOWN)} day={day} t={t} /> : null}
    </>
  );
}

function Pitch({ kind, t }: { kind: Exclude<AuditSide["kind"], "read">; t: AuditTranslator }) {
  return (
    <>
      <h2 className="site-hero-pitch" id="site-score-title">
        {t(`${kind}Title`)}
      </h2>
      <p className="site-hero-verdict">{t(`${kind}Text`)}</p>
    </>
  );
}

function Preview({ audit, t, language }: { audit: SiteAudit; t: AuditTranslator; language: string }) {
  const drawn = { site: audit.site, checks: audit.reading?.checks ?? [], fixes: audit.reading?.fixes ?? [], t, language };
  return audit.view === "shop" ? <ShopPreview {...drawn} sample={audit.latest.result.shop?.sample ?? null} /> : <SitePreview {...drawn} business={audit.profile} />;
}

export function AuditHero({ audit, canRun, t, ts, language }: { audit: SiteAudit; canRun: boolean; t: AuditTranslator; ts: Translate; language: string }) {
  const { latest, profile } = audit;
  const when = dateFormatter(language, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return (
    <section className="site-hero" aria-labelledby="site-score-title" data-audit={audit.kind === "read" ? "summary" : "first"}>
      <div className="site-hero-text">
        {audit.kind === "read" ? <Score view={audit.view} reading={audit.reading} t={t} ts={ts} language={language} /> : <Pitch kind={audit.kind} t={t} />}
        <div className="site-hero-foot">
          {latest ? <p className="site-hero-date">{t("lastRun", { date: when.format(latest.em) })}</p> : null}
          {canRun ? (
            <RunAuditButton key={profile.id} profileId={profile.id} first={!latest} />
          ) : null}
        </div>
      </div>
      <div className="site-stage">
        <Preview audit={audit} t={t} language={language} />
      </div>
    </section>
  );
}
