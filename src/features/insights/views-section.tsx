import { GoalFunnel } from "./goal-funnel";
import type { Meta } from "./insights-filters";
import type { InsightsView } from "./insights-view";
import { TrendChart } from "./trend-chart";
import { Variation } from "./variation";

export function ViewsSection({ view, meta }: { view: InsightsView; meta: Meta }) {
  const { t, i, language, n, compare } = view;
  return (
    <section className="oml-card" aria-labelledby="ins-vistas">
      <div className="ins-top">
        <h2 id="ins-vistas" className="ins-label-large">
          {t("views")}
        </h2>
        <div className="ins-number-line">
          <span className="oml-num oml-num-l">{n(i.current.vistas)}</span>
          {compare ? <Variation current={i.current.vistas} previous={i.previous.vistas} t={t} language={language} shape="chip" /> : null}
        </div>
        {compare ? <p className="oml-s">{t("vsBefore", { n: n(i.previous.vistas), days: i.days })}</p> : null}
      </div>
      <TrendChart
        days={i.series.map((point) => point.start)}
        label={t(i.days === 30 ? "chartSplitDay" : i.days <= 180 ? "chartSplitWeek" : "chartSplitTwoWeeks", { maps: n(i.current.maps), search: n(i.current.busca) })}
        series={[
          { tone: "maps", label: t("mapsTotal"), values: i.series.map((point) => point.origins.mapsCelular + point.origins.mapsComputador) },
          { tone: "search", label: t("searchTotal"), values: i.series.map((point) => point.origins.buscaCelular + point.origins.buscaComputador) },
        ]}
      />
      <div className="ins-legend">
        <div className="oml-soft oml-compact ins-legend-item">
          <span className="ins-legend-name">
            <i className="ins-key" data-tone="maps" aria-hidden="true" />
            {t("mapsTotal")}
          </span>
          <span className="oml-num oml-num-s">{n(i.current.maps)}</span>
        </div>
        <div className="oml-soft oml-compact ins-legend-item">
          <span className="ins-legend-name">
            <i className="ins-key" data-tone="search" aria-hidden="true" />
            {t("searchTotal")}
          </span>
          <span className="oml-num oml-num-s">{n(i.current.busca)}</span>
        </div>
      </div>

      {i.current.vistas > 0 ? <GoalFunnel view={view} meta={meta} /> : null}
    </section>
  );
}
