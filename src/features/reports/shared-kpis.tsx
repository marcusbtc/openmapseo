import type { ReportData } from "@/features/reports/report-data";
import type { Translate } from "@/features/reports/report-sections";
import { Chip, delta, pct, type Delta } from "@/features/reports/shared-delta";

function Kpi({ rotulo, valor, sufixo, nota, d, vazio }: { rotulo: string; valor: string | null; sufixo?: string; nota: string; d?: Delta | null; vazio: string }) {
  return (
    <div className="rp-kpi">
      <div className="rp-kpi-top">
        <p className="rp-kpi-label">{rotulo}</p>
        <Chip d={d ?? null} />
      </div>
      {valor === null ? (
        <p className="rp-kpi-value" data-empty="">
          <span aria-hidden="true">—</span>
          <span className="rp-reader-only">{vazio}</span>
        </p>
      ) : (
        <p className="rp-kpi-value">
          {valor}
          {sufixo ? <span className="rp-kpi-suffix">{sufixo}</span> : null}
        </p>
      )}
      <p className="rp-kpi-note">{valor === null ? vazio : nota}</p>
    </div>
  );
}

export function SharedKpis({ d, t, num }: { d: ReportData; t: Translate; num: (n: number, houses?: number) => string }) {
  const first = d.grid?.keywords[0];

  return (
    <section className="rp-kpis" aria-label={t("ui.summary")}>
      <Kpi
        rotulo={t("ui.kpiHealth")}
        valor={d.health ? num(d.health.score) : null}
        nota={t("ui.kpiHealthNote")}
        d={d.health ? delta(d.health.score, d.health.previous, (n) => num(n)) : null}
        vazio={t("ui.kpiNone")}
      />
      <Kpi
        rotulo={t("ui.kpiRank")}
        valor={first ? num(first.average, 1) : null}
        nota={first ? t("ui.kpiRankNote", { keyword: first.keyword }) : ""}
        d={first ? delta(first.average, first.previous, (n) => num(n, 1), true) : null}
        vazio={t("ui.kpiNone")}
      />
      <Kpi
        rotulo={t("ui.kpiViews")}
        valor={d.insights ? num(d.insights.views) : null}
        nota={t("ui.kpiViewsNote")}
        d={d.insights ? pct(d.insights.views, d.insights.previous?.views) : null}
        vazio={t("ui.kpiNone")}
      />
      <Kpi
        rotulo={t("ui.kpiRating")}
        valor={d.reviews?.rating != null ? num(d.reviews.rating, 1) : null}
        sufixo="/5"
        nota={d.reviews?.total != null ? t("ui.kpiRatingNote", { n: d.reviews.total }) : ""}
        vazio={t("ui.kpiNone")}
      />
    </section>
  );
}
