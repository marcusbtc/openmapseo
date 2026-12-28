import { Users } from "lucide-react";

import { fill, pointLabel, type GridTexts } from "@/features/grid/grid-texts";
import type { GridView, WhoRow } from "@/features/grid/grid-view";
import { LEVEL_DEPTH, RANK_BAND_ATTR } from "@/features/grid/model";

const VISIBLE_ROWS = 10;

function WhoTable({
  rows,
  offset,
  view,
  texts,
  lang,
  label,
}: {
  rows: readonly WhoRow[];
  offset: ReadonlyMap<string, number>;
  view: GridView;
  texts: GridTexts;
  lang: string;
  label?: string;
}) {
  const oneDecimal = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const total = view.summary.total;
  const dense = view.size >= 11;
  const depth = LEVEL_DEPTH[view.level];
  return (
    <div className="oml-t-scroll">
      <table className="oml-t oml-t-fixed oml-t-min-xl oml-t-rowhead oml-t-open gr-table" aria-label={label} aria-labelledby={label ? undefined : "gr-quem-titulo"}>
        <thead>
          <tr>
            <th scope="col" className="gr-c-pos">
              #
            </th>
            <th scope="col">{texts.colBusiness}</th>
            <th scope="col" className="gr-c-pins">
              {texts.colPins}
            </th>
            <th scope="col" className="oml-t-num gr-c-num">
              {texts.colNearby}
            </th>
            <th scope="col" className="oml-t-num gr-c-metric">
              {texts.colArp}
            </th>
            <th scope="col" className="oml-t-num gr-c-metric">
              {texts.colAtrp}
            </th>
            <th scope="col" className="oml-t-num gr-c-num">
              {texts.colSolv}
            </th>
            <th scope="col" className="oml-t-num gr-c-num">
              {texts.colFound}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} data-you={row.you ? "" : undefined}>
              <td className="oml-mono gr-c-pos">{offset.get(row.key)}</td>
              <th scope="row">
                {row.name} {row.you ? <span className="oml-tag gr-you">{texts.you}</span> : null}
                {row.category ? <span className="oml-s gr-muted"> · {row.category}</span> : null}
              </th>
              <td className="gr-c-pins">
                <span
                  className="gr-mini"
                  role="img"
                  data-dense={dense ? "true" : "false"}
                  aria-label={fill(texts.pinsAria, { n: total, name: row.name })}
                  style={{ gridTemplateColumns: `repeat(${view.size}, var(--gr-mini))` }}
                >
                  {row.bands.map(({ band, point }) => (
                    <span
                      key={`${point.row}-${point.column}`}
                      data-band={RANK_BAND_ATTR[band]}
                      data-center={point.center ? "true" : undefined}
                      title={pointLabel(point, texts, depth, view.centerKm !== null)}
                      style={{ gridRow: point.row + 1, gridColumn: point.column + 1 }}
                    />
                  ))}
                </span>
              </td>
              <td className="oml-mono oml-t-num gr-c-highlight">{oneDecimal.format(row.summary.nearbyAverage)}</td>
              <td className="oml-mono oml-t-num">{row.metrics.arp === null ? texts.metricNone : oneDecimal.format(row.metrics.arp)}</td>
              <td className="oml-mono oml-t-num">{oneDecimal.format(row.metrics.atrp)}</td>
              <td className="oml-mono oml-t-num">
                {row.summary.noTopo3}
                <span className="gr-muted">/{total}</span> <span className="gr-pct">{row.summary.top3Percent}%</span>
              </td>
              <td className="oml-mono oml-t-num">
                {row.summary.found}
                <span className="gr-muted">/{total}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function WhoSection({ view, texts, lang }: { view: GridView; texts: GridTexts; lang: string }) {
  const { metrics } = view;
  const total = view.summary.total;
  const sample = view.source === "exemplo";
  const depth = LEVEL_DEPTH[view.level];
  const others = view.who.filter((row) => !row.you).length;
  const order = new Map(view.who.map((row, i) => [row.key, i + 1]));
  const first = view.who.filter((row, i) => i < VISIBLE_ROWS || row.you);
  const rest = view.who.filter((row, i) => i >= VISIBLE_ROWS && !row.you);

  return (
    <section className="oml-card" aria-labelledby="gr-quem-titulo">
      <div className="gr-who-head">
        <h2 id="gr-quem-titulo" className="oml-h2 oml-section-title">
          <span className="oml-section-icon" aria-hidden="true">
            <Users size={15} strokeWidth={1.85} />
          </span>
          <span>{texts.whoTitle}</span>
        </h2>
        <p className="oml-s">{fill(texts.whoLede, { n: total })}</p>
      </div>
      <WhoTable rows={first} offset={order} view={view} texts={texts} lang={lang} />
      {rest.length > 0 ? (
        <details className="oml-fold oml-fold-line">
          <summary>{fill(texts.whoMore, { n: rest.length })}</summary>
          <WhoTable rows={rest} offset={order} view={view} texts={texts} lang={lang} label={texts.whoRest} />
        </details>
      ) : null}
      {others === 0 ? <p className="oml-s">{sample ? texts.othersEmpty : fill(texts.othersNone, { n: depth })}</p> : null}
      <details className="oml-fold oml-fold-line">
        <summary>{texts.nearbyTitle}</summary>
        <p className="oml-s gr-width">{texts.nearbyNote}</p>
      </details>
      <details className="oml-fold oml-fold-line" data-grid="metrics-note">
        <summary>{texts.metricsTitle}</summary>
        <p className="oml-s gr-width">{fill(texts.metricsNote, { depth, miss: metrics.missRank })}</p>
      </details>
    </section>
  );
}
