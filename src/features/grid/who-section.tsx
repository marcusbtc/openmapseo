import { Users } from "lucide-react";

import { fill, pointLabel, type GridTexts } from "@/features/grid/grid-texts";
import type { VistaGrade, WhoRow } from "@/features/grid/grid-view";
import { LEVEL_DEPTH, RANK_BAND_ATTR } from "@/features/grid/model";

const VISIBLE_ROWS = 10;

function WhoTable({
  rows,
  offset,
  vista,
  texts,
  lang,
  label,
}: {
  rows: readonly WhoRow[];
  offset: ReadonlyMap<string, number>;
  vista: VistaGrade;
  texts: GridTexts;
  lang: string;
  label?: string;
}) {
  const um = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const total = vista.resumo.total;
  const dense = vista.tamanho >= 11;
  const depth = LEVEL_DEPTH[vista.level];
  return (
    <div className="oml-t-scroll">
      <table className="oml-t oml-t-fixed oml-t-min-m oml-t-rowhead oml-t-open gr-table" aria-label={label} aria-labelledby={label ? undefined : "gr-quem-titulo"}>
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
            <tr key={row.chave} data-you={row.voce ? "" : undefined}>
              <td className="oml-mono gr-c-pos">{offset.get(row.chave)}</td>
              <th scope="row">
                {row.nome} {row.voce ? <span className="oml-tag gr-you">{texts.you}</span> : null}
                {row.categoria ? <span className="oml-s gr-muted"> · {row.categoria}</span> : null}
              </th>
              <td className="gr-c-pins">
                <span
                  className="gr-mini"
                  role="img"
                  data-dense={dense ? "true" : "false"}
                  aria-label={fill(texts.pinsAria, { n: total, name: row.nome })}
                  style={{ gridTemplateColumns: `repeat(${vista.tamanho}, var(--gr-mini))` }}
                >
                  {row.bands.map(({ band, rotulo }) => (
                    <span
                      key={`${rotulo.row}-${rotulo.column}`}
                      data-band={RANK_BAND_ATTR[band]}
                      data-center={rotulo.center ? "true" : undefined}
                      title={pointLabel(rotulo, texts, depth, vista.centerKm !== null)}
                      style={{ gridRow: rotulo.row + 1, gridColumn: rotulo.column + 1 }}
                    />
                  ))}
                </span>
              </td>
              <td className="oml-mono oml-t-num gr-c-highlight">{um.format(row.resumo.nearbyAverage)}</td>
              <td className="oml-mono oml-t-num">{row.metrics.arp === null ? texts.metricNone : um.format(row.metrics.arp)}</td>
              <td className="oml-mono oml-t-num">{um.format(row.metrics.atrp)}</td>
              <td className="oml-mono oml-t-num">
                {row.resumo.noTopo3}
                <span className="gr-muted">/{total}</span> <span className="gr-pct">{row.resumo.top3Percent}%</span>
              </td>
              <td className="oml-mono oml-t-num">
                {row.resumo.found}
                <span className="gr-muted">/{total}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function WhoSection({ vista, texts, lang }: { vista: VistaGrade; texts: GridTexts; lang: string }) {
  const { metrics } = vista;
  const total = vista.resumo.total;
  const sample = vista.fonte === "exemplo";
  const depth = LEVEL_DEPTH[vista.level];
  const others = vista.quem.filter((row) => !row.voce).length;
  const order = new Map(vista.quem.map((row, i) => [row.chave, i + 1]));
  const first = vista.quem.filter((row, i) => i < VISIBLE_ROWS || row.voce);
  const rest = vista.quem.filter((row, i) => i >= VISIBLE_ROWS && !row.voce);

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
      <WhoTable rows={first} offset={order} vista={vista} texts={texts} lang={lang} />
      {rest.length > 0 ? (
        <details className="oml-fold oml-fold-line">
          <summary>{fill(texts.whoMore, { n: rest.length })}</summary>
          <WhoTable rows={rest} offset={order} vista={vista} texts={texts} lang={lang} label={texts.whoRest} />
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
