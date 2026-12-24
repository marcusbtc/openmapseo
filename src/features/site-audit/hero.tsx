import type { ReactNode } from "react";

import { signed, toneOf } from "@/features/health/change";
import type { Translate } from "@/features/health/types";
import { dateFormatter } from "@/platform/i18n/dates";
import { count } from "@/ui/state/state";
import { Summary } from "@/ui/state/state-view";

import { VIEW_CHECKS } from "./analyze";
import { visualState } from "./fixes";
import type { AuditReading } from "./reading";
import type { AuditPoint } from "./run";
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

export type HeroPitch = { title: string; text: string };

export function AuditHero({ reading, lastRun, pitch, preview, action, t, ts, language }: { reading: AuditReading | null; lastRun: Date | null; pitch: HeroPitch; preview: ReactNode; action: ReactNode; t: AuditTranslator; ts: Translate; language: string }) {
  const day = dateFormatter(language, { day: "numeric", month: "short" });
  const before = reading?.history.at(-2) ?? null;
  const delta = reading && before ? reading.score - before.score : null;
  return (
    <section className="site-hero" aria-labelledby="site-score-title" data-audit={reading ? "summary" : "first"}>
      <div className="site-hero-text">
        {reading ? (
          <>
            <h2 className="site-hero-label" id="site-score-title">
              {t(reading.view === "shop" ? "shopScoreLabel" : "scoreLabel")}
            </h2>
            <p className="site-hero-score">
              <strong>{reading.score}</strong> <span>{t("scoreNote")}</span>
            </p>
            <p className="site-hero-verdict">{t(reading.view === "shop" ? "shopVerdict" : "verdict", { n: reading.fixes.length })}</p>
            {delta !== null && before ? (
              <p className="site-hero-change" data-tone={toneOf(delta)}>
                {delta === 0 ? t("changeNone", { date: day.format(before.at) }) : t("change", { delta: signed(delta), date: day.format(before.at) })}
              </p>
            ) : null}
            <Summary count={count(VIEW_CHECKS[reading.view].map((id) => visualState(reading.checks.find((check) => check.id === id))))} ts={ts} />
            {reading.history.length > 1 ? <ScoreTrend points={reading.history.slice(-TREND_SHOWN)} day={day} t={t} /> : null}
          </>
        ) : (
          <>
            <h2 className="site-hero-pitch" id="site-score-title">
              {pitch.title}
            </h2>
            <p className="site-hero-verdict">{pitch.text}</p>
          </>
        )}
        <div className="site-hero-foot">
          {lastRun ? <p className="site-hero-date">{t("lastRun", { date: dateFormatter(language, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(lastRun) })}</p> : null}
          {action}
        </div>
      </div>
      <div className="site-stage">{preview}</div>
    </section>
  );
}
