import type { getTranslations } from "next-intl/server";

import type { RankState } from "@/features/organic-rank/store";

type RankTexts = Awaited<ReturnType<typeof getTranslations<"app.rankings">>>;

export function RankTrend({ runs, t, dayHour, number }: { runs: RankState["runs"]; t: RankTexts; dayHour: Intl.DateTimeFormat; number: Intl.NumberFormat }) {
  return (
    <section className="oml-card" aria-labelledby="pos-tendencia">
      <h2 id="pos-tendencia" className="oml-h3">
        {t("trendTitle")}
      </h2>
      <ul className="cx-report-list">
        {runs.map((r) => (
          <li key={r.run} className="oml-li">
            <span className="oml-s">{dayHour.format(r.feitaEm)}</span>
            <span className="oml-s">
              {t(`countries.${r.pais}`)} · {t(`devices.${r.dispositivo}`)} · {t("trendRow", { found: r.achadas, total: r.readItems })}
              {r.achadas ? ` · ${t("trendAverage", { average: number.format(Math.round((r.positionSum / r.achadas) * 10) / 10) })}` : null}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
