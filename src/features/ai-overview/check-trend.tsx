import type { ReactNode } from "react";

import type { Run } from "./store";
import type { AiTexts } from "./texts";

const MAX_CHECKS = 8;
const WAITING = ["second", "third", "fourth"];

export function CheckTrend({ runs, shortDay, t, children }: { runs: Run[]; shortDay: Intl.DateTimeFormat; t: AiTexts; children: ReactNode }) {
  const checks = runs.filter((run) => run.answered > 0).slice(-MAX_CHECKS);
  return (
    <section className="oml-card" aria-labelledby="ai-trend">
      <div className="ai-title">
        <h2 id="ai-trend" className="oml-h2">
          {t("trendTitle")}
        </h2>
        <p className="oml-s">{checks.length > 1 ? t("trendLede") : t("trendOne")}</p>
      </div>
      {checks.length ? (
        <ol className="ai-trend">
          {checks.map((run) => (
            <li key={run.run} title={t("trendBar", { n: run.citado, total: run.answered })}>
              <span className="ai-trend-count">
                <strong>{run.citado}</strong> {t("scoreOf", { total: run.answered })}
              </span>
              <span className="ai-trend-bar">
                <i style={{ height: `${(run.citado / run.answered) * 100}%` }} />
              </span>
              <span className="oml-s">{shortDay.format(run.feitaEm)}</span>
            </li>
          ))}
          {checks.length === 1 ? WAITING.map((check) => <li key={check} className="ai-trend-waiting" aria-hidden="true" />) : null}
        </ol>
      ) : null}
      {children}
    </section>
  );
}
