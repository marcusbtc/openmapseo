import type { TermTrend } from "@/features/insights/history";
import type { InsightsWithHistory } from "@/features/insights/history-store";

import type { InsightsT } from "./insights-view";

function TrendList({ title, items, t, n, idioma, tone }: { title: string; items: TermTrend[]; t: InsightsT; n: (x: number) => string; idioma: string; tone: "ok" | "bad" }) {
  return (
    <div className="oml-col">
      <h3 className="oml-h3">{title}</h3>
      {items.length ? (
        <ol className="ins-terms">
          {items.map((k) => (
            <li key={k.term} className="oml-li">
              <span className="ins-term">{k.term}</span>
              <span className={`ins-term-value oml-${tone}`}>
                {t("trendChange", { change: `${k.change > 0 ? "+" : "−"}${n(Math.abs(k.change))}`, before: n(k.before), recent: n(k.recent) })}
                {k.percent !== null ? ` · ${k.percent > 0 ? "+" : "−"}${Math.abs(k.percent).toLocaleString(idioma, { maximumFractionDigits: 1 })}%` : null}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="oml-s">{t("trendNone")}</p>
      )}
    </div>
  );
}

export function Trends({ i, t, n, idioma, fmtMes }: { i: InsightsWithHistory; t: InsightsT; n: (x: number) => string; idioma: string; fmtMes: (am: string) => string }) {
  const tr = i.trends;
  return (
    <section className="oml-card" aria-labelledby="ins-trends" data-insights="trends">
      <div className="oml-sp ins-head">
        <h2 id="ins-trends" className="oml-h2">
          {t("trendsTitle")}
        </h2>
        <p className="oml-s">{t("trendsRange", { recent: `${fmtMes(tr.recent.from)} – ${fmtMes(tr.recent.to)}`, before: `${fmtMes(tr.before.from)} – ${fmtMes(tr.before.to)}` })}</p>
      </div>
      {tr.ready ? (
        <div className="oml-g2 oml-g-stack">
          <TrendList title={t("rising")} items={tr.rising} t={t} n={n} idioma={idioma} tone="ok" />
          <TrendList title={t("falling")} items={tr.falling} t={t} n={n} idioma={idioma} tone="bad" />
        </div>
      ) : (
        <p className="oml-s">{t("trendsWaiting", { n: tr.missing })}</p>
      )}
      <p className="oml-s">{t("trendsHint")}</p>
    </section>
  );
}
