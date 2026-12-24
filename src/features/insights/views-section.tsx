import { GoalFunnel } from "./goal-funnel";
import type { Meta } from "./insights-filters";
import type { InsightsView } from "./insights-view";
import { TrendChart } from "./trend-chart";
import { Variation } from "./variation";

export function ViewsSection({ view, meta }: { view: InsightsView; meta: Meta }) {
  const { t, i, idioma, n, compare } = view;
  return (
    <section className="oml-card" aria-labelledby="ins-vistas">
      <div className="ins-top">
        <h2 id="ins-vistas" className="ins-label-large">
          {t("views")}
        </h2>
        <div className="ins-number-line">
          <span className="oml-num oml-num-l">{n(i.atual.vistas)}</span>
          {compare ? <Variation atual={i.atual.vistas} anterior={i.anterior.vistas} t={t} idioma={idioma} shape="chip" /> : null}
        </div>
        {compare ? <p className="oml-s">{t("vsBefore", { n: n(i.anterior.vistas), days: i.dias })}</p> : null}
      </div>
      <TrendChart
        days={i.serie.map((point) => point.inicio)}
        label={t(i.dias === 30 ? "chartSplitDay" : i.dias <= 180 ? "chartSplitWeek" : "chartSplitTwoWeeks", { maps: n(i.atual.maps), search: n(i.atual.busca) })}
        series={[
          { tone: "maps", label: t("mapsTotal"), values: i.serie.map((point) => point.origins.mapsCelular + point.origins.mapsComputador) },
          { tone: "search", label: t("searchTotal"), values: i.serie.map((point) => point.origins.buscaCelular + point.origins.buscaComputador) },
        ]}
      />
      <div className="ins-legend">
        <div className="oml-soft oml-compact ins-legend-item">
          <span className="ins-legend-name">
            <i className="ins-key" data-tone="maps" aria-hidden="true" />
            {t("mapsTotal")}
          </span>
          <span className="oml-num oml-num-s">{n(i.atual.maps)}</span>
        </div>
        <div className="oml-soft oml-compact ins-legend-item">
          <span className="ins-legend-name">
            <i className="ins-key" data-tone="search" aria-hidden="true" />
            {t("searchTotal")}
          </span>
          <span className="oml-num oml-num-s">{n(i.atual.busca)}</span>
        </div>
      </div>

      {i.atual.vistas > 0 ? <GoalFunnel view={view} meta={meta} /> : null}
    </section>
  );
}
