import { GitCompare } from "lucide-react";
import Link from "next/link";

import type { Comparison } from "./history-model";
import { CheckWord, checkNames } from "./history-view";
import { dateTime } from "./screen";
import type { Translate } from "./types";

function ChangeTable({ comparison, t, ts, locale, rows, label }: { comparison: Comparison; t: Translate; ts: Translate; locale: string; rows: Comparison["changed"]; label: string }) {
  return (
    <div className="oml-t-scroll" role="region" aria-label={label} tabIndex={0}>
      <table className="oml-t health-table health-compare-table">
        <thead>
          <tr>
            <th scope="col">{t("history.checkColumn")}</th>
            <th scope="col">{dateTime(comparison.from.readAt, locale)}</th>
            <th scope="col">{dateTime(comparison.to.readAt, locale)}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <th scope="row">{t(`item.${row.id}`)}</th>
              <td>
                <CheckWord state={row.before} ts={ts} />
              </td>
              <td>
                <CheckWord state={row.after} ts={ts} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ComparisonCard({ comparison, t, ts, locale, latestHref }: { comparison: Comparison; t: Translate; ts: Translate; locale: string; latestHref: string }) {
  const { from, to, delta } = comparison;
  const unchanged = comparison.unchanged.map((id) => ({ id, before: from.checks[id]!, after: to.checks[id]! }));
  return (
    <section className="oml-card health-panel health-compare" aria-labelledby="saude-comparar-titulo" data-health="comparison">
      <h2 className="oml-h2 oml-section-title" id="saude-comparar-titulo">
        <span className="oml-section-icon" aria-hidden="true">
          <GitCompare size={15} strokeWidth={1.8} />
        </span>
        {t("history.compareHeading", { from: dateTime(from.readAt, locale), to: dateTime(to.readAt, locale) })}
      </h2>
      <p className="health-compare-score">
        <strong>{t("history.scoreChange", { from: from.score, to: to.score })}</strong>
        <span className="health-delta" data-tone={delta > 0 ? "up" : delta < 0 ? "down" : undefined}>
          {delta === 0 ? t("history.sameScore") : t("history.delta", { delta: `${delta > 0 ? "+" : "−"}${Math.abs(delta)}` })}
        </span>
      </p>
      {comparison.gained !== null && comparison.lost !== null ? (
        <p className="oml-s health-support" data-health="points">
          {t("history.gained", { n: comparison.gained })} · {t("history.lost", { n: comparison.lost })}
        </p>
      ) : (
        <p className="oml-s health-support">{t("history.pointsUnknown")}</p>
      )}
      {comparison.changed.length > 0 ? (
        <>
          <h3 className="oml-section-title health-section">{t("history.changedTitle", { n: comparison.changed.length })}</h3>
          <ChangeTable comparison={comparison} rows={comparison.changed} label={t("history.changedTitle", { n: comparison.changed.length })} t={t} ts={ts} locale={locale} />
        </>
      ) : (
        <p className="oml-s health-support">{t("history.noChange")}</p>
      )}
      {unchanged.length > 0 ? (
        <details className="oml-fold">
          <summary>{t("history.unchangedFold", { n: unchanged.length })}</summary>
          <ChangeTable comparison={comparison} rows={unchanged} label={t("history.unchangedFold", { n: unchanged.length })} t={t} ts={ts} locale={locale} />
        </details>
      ) : null}
      {comparison.notCompared.length > 0 ? <p className="oml-notice">{t("history.notCompared", { checks: checkNames(comparison.notCompared, t) })}</p> : null}
      <Link href={latestHref}>{t("history.openLatest")}</Link>
    </section>
  );
}
