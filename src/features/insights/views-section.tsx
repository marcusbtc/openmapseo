import type { Insights } from "@/platform/google-business/performance-api";

import { axisLabelWidth, axisLabels } from "./axis";
import { GoalFunnel } from "./goal-funnel";
import type { Meta } from "./insights-filters";
import type { InsightsView } from "./insights-view";
import { Variation } from "./variation";

function niceCeiling(max: number) {
  if (max <= 0) return 3;
  const pot = 10 ** Math.floor(Math.log10(max));
  for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8]) if (m * pot >= max) return Math.max(3, m * pot);
  return Math.max(3, 10 * pot);
}

function curve(pts: Array<[number, number]>) {
  if (!pts.length) return "";
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let k = 1; k < pts.length; k += 1) {
    const [x0, y0] = pts[k - 1];
    const [x1, y1] = pts[k];
    const m = (x1 - x0) / 2;
    d += ` C${(x0 + m).toFixed(1)},${y0.toFixed(1)} ${(x1 - m).toFixed(1)},${y1.toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`;
  }
  return d;
}

function Chart({
  serie,
  rotulo,
  mapsLabel,
  searchLabel,
  fmtData,
  fmtNum,
  compact,
}: {
  serie: Insights["serie"];
  rotulo: string;
  mapsLabel: string;
  searchLabel: string;
  fmtData: (iso: string) => string;
  fmtNum: (v: number) => string;
  compact: (n: number) => string;
}) {
  if (!serie.length) return null;
  const L = 1000;
  const A = 200;
  const maps = serie.map((p) => p.origins.mapsCelular + p.origins.mapsComputador);
  const search = serie.map((p) => p.origins.buscaCelular + p.origins.buscaComputador);
  const ceiling = niceCeiling(Math.max(0, ...maps, ...search));
  const x = (ix: number) => (serie.length <= 1 ? L / 2 : (ix / (serie.length - 1)) * L);
  const y = (v: number) => A - (v / ceiling) * (A - 4);
  const row = (vals: number[]) => curve(vals.map((v, ix) => [x(ix), y(v)]));
  const area = (vals: number[]) => `${row(vals)} L${x(vals.length - 1)},${A} L${x(0)},${A} Z`;
  const levels = [0, 1, 2, 3].map((k) => (ceiling * k) / 3);
  const dates = serie.map((p) => fmtData(p.inicio));
  const ticks = axisLabels(serie.length, axisLabelWidth(dates));
  const last = serie.length - 1;
  return (
    <figure className="ins-chart">
      <div className="ins-chart-area">
        <div className="ins-chart-y" aria-hidden="true">
          {levels.map((v) => (
            <span key={v} style={{ top: `${(y(v) / A) * 100}%` }}>
              {compact(v)}
            </span>
          ))}
        </div>
        <svg viewBox={`0 0 ${L} ${A}`} preserveAspectRatio="none" role="img" aria-label={rotulo}>
          {levels.map((v) => (
            <line key={v} x1="0" x2={L} y1={y(v)} y2={y(v)} className="ins-grid" vectorEffect="non-scaling-stroke" />
          ))}
          <path d={area(maps)} className="ins-area--maps" />
          <path d={area(search)} className="ins-area--search" />
          <path d={row(maps)} className="ins-line ins-line--maps" vectorEffect="non-scaling-stroke" />
          <path d={row(search)} className="ins-line ins-line--search" vectorEffect="non-scaling-stroke" />
          {maps.map((v, ix) => (
            <circle key={`maps-${serie[ix].inicio}`} cx={x(ix)} cy={y(v)} r="3.5" className="ins-dot ins-dot--maps" vectorEffect="non-scaling-stroke">
              <title>{`${fmtData(serie[ix].inicio)} · ${mapsLabel}: ${fmtNum(v)}`}</title>
            </circle>
          ))}
          {search.map((v, ix) => (
            <circle key={`search-${serie[ix].inicio}`} cx={x(ix)} cy={y(v)} r="3.5" className="ins-dot ins-dot--search" vectorEffect="non-scaling-stroke">
              <title>{`${fmtData(serie[ix].inicio)} · ${searchLabel}: ${fmtNum(v)}`}</title>
            </circle>
          ))}
        </svg>
      </div>
      <figcaption className="ins-chart-x" aria-hidden="true">
        {ticks.map(({ index, tiers }) => (
          <span key={index} style={{ left: `${(x(index) / L) * 100}%` }} data-axis={tiers.join(" ")} data-edge={index === 0 ? "start" : index === last ? "end" : undefined}>
            {dates[index]}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

export function ViewsSection({ view, meta }: { view: InsightsView; meta: Meta }) {
  const { t, i, idioma, n, compare } = view;
  const cf = new Intl.NumberFormat(idioma, { notation: "compact", maximumFractionDigits: 1 });
  const df = new Intl.DateTimeFormat(idioma, { day: "numeric", month: "short", timeZone: "UTC" });
  const fmtData = (iso: string) => df.format(new Date(`${iso}T00:00:00Z`));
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
      <Chart
        serie={i.serie}
        rotulo={t(i.dias === 30 ? "chartSplitDay" : i.dias <= 180 ? "chartSplitWeek" : "chartSplitTwoWeeks", { maps: n(i.atual.maps), search: n(i.atual.busca) })}
        mapsLabel={t("mapsTotal")}
        searchLabel={t("searchTotal")}
        fmtData={fmtData}
        fmtNum={n}
        compact={(v) => cf.format(v)}
      />
      <div className="ins-legend">
        <div className="oml-soft oml-compact ins-legend-item">
          <span className="ins-legend-name">
            <i className="ins-swatch ins-swatch--maps" aria-hidden="true" />
            {t("mapsTotal")}
          </span>
          <span className="oml-num oml-num-s">{n(i.atual.maps)}</span>
        </div>
        <div className="oml-soft oml-compact ins-legend-item">
          <span className="ins-legend-name">
            <i className="ins-swatch ins-swatch--search" aria-hidden="true" />
            {t("searchTotal")}
          </span>
          <span className="oml-num oml-num-s">{n(i.atual.busca)}</span>
        </div>
      </div>

      {i.atual.vistas > 0 ? <GoalFunnel view={view} meta={meta} /> : null}
    </section>
  );
}
