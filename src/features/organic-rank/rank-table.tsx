import { band, change, DEPTH, urlPath, type Point, type RankRow } from "@/features/organic-rank/read";
import { pageOf } from "@/features/organic-rank/standing";
import { rowAnchor, type RankTexts } from "@/features/organic-rank/texts";

import { MoveMark } from "./move";

const WIDTH = 132;
const HEIGHT = 40;
const EDGE = 4;

const heightOf = (rank: number | null) => EDGE + (Math.log(rank ?? DEPTH + 1) / Math.log(DEPTH + 1)) * (HEIGHT - 2 * EDGE);
const FIRST_PAGE_HEIGHT = heightOf(10.5);

function History({ points, label, describe }: { points: Point[]; label: string; describe: (point: Point) => string }) {
  const step = WIDTH / (points.length - 1);
  const line = points.map((point, index) => `${index ? "L" : "M"}${(index * step).toFixed(1)} ${heightOf(point.posicao).toFixed(1)}`).join(" ");
  const last = points[points.length - 1];
  return (
    <svg className="rk-history" width={WIDTH + 8} height={HEIGHT} viewBox={`-4 0 ${WIDTH + 8} ${HEIGHT}`} role="img" aria-label={label}>
      <rect className="rk-history-page" x={-4} y={0} width={WIDTH + 8} height={FIRST_PAGE_HEIGHT} rx={4} />
      <path d={line} />
      <circle cx={WIDTH} cy={heightOf(last.posicao)} r={4} />
      {points.map((point, index) => (
        <rect key={index} className="rk-history-hit" x={index * step - step / 2} y={0} width={step} height={HEIGHT}>
          <title>{describe(point)}</title>
        </rect>
      ))}
    </svg>
  );
}

function Moved({ row, t }: { row: RankRow; t: RankTexts }) {
  if (row.anterior === undefined) return <span className="oml-s">{t("firstCheck")}</span>;
  const move = change(row.atual.rank, row.anterior);
  if (!move) return <span className="oml-s">{t("same")}</span>;
  return (
    <span className="rk-moved">
      <MoveMark move={move} t={t} />
      <span className="oml-s">{row.anterior === null ? t("wasOutside") : t("was", { rank: row.anterior })}</span>
    </span>
  );
}

export function RankTable({ rows, t, day, setting }: { rows: RankRow[]; t: RankTexts; day: Intl.DateTimeFormat; setting: string }) {
  const outside = t("outside", { max: DEPTH });
  const rankText = (rank: number | null) => (rank === null ? outside : `${rank}`);
  const latest = day.format(Math.max(...rows.map((row) => row.feitaEm.getTime())));

  return (
    <section className="oml-card cx-report-card-table" aria-labelledby="rk-table">
      <div className="rk-title rk-words-head">
        <h2 id="rk-table" className="oml-h2">
          {t("tableLabel")}
        </h2>
        <p className="oml-s">
          {setting} · {latest}
        </p>
      </div>
      <div className="oml-t-scroll" role="region" aria-label={t("tableLabel")} tabIndex={0}>
        <table className="oml-t oml-t-rowhead oml-t-open oml-t-min-xl oml-t-stack">
          <thead>
            <tr>
              <th scope="col">{t("colKeyword")}</th>
              <th scope="col">{t("colPosition")}</th>
              <th scope="col">{t("colChange")}</th>
              <th scope="col">{t("colHistory")}</th>
              <th scope="col">{t("colAhead")}</th>
              <th scope="col">{t("colPage")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const { rank, url, title, ahead } = row.atual;
              const path = urlPath(url);
              const checkedOn = day.format(row.feitaEm);
              return (
                <tr key={`${row.palavra}|${row.pais}|${row.dispositivo}`} id={rowAnchor(index)} className="rk-row">
                  <th scope="row" className="rk-word">
                    {row.palavra}
                    {checkedOn === latest ? null : <span className="oml-s">{checkedOn}</span>}
                  </th>
                  <td data-label={t("colPosition")}>
                    {rank === null ? (
                      <span className="oml-s">{outside}</span>
                    ) : (
                      <span className="rk-place">
                        <span className={`oml-pin oml-${band(rank)}`}>{rank}</span>
                        <span className="oml-s">{t("pageNumber", { page: pageOf(rank) })}</span>
                      </span>
                    )}
                  </td>
                  <td data-label={t("colChange")}>
                    <Moved row={row} t={t} />
                  </td>
                  <td data-label={t("colHistory")}>
                    {row.history.length < 2 ? (
                      <span className="oml-s">{t("historyLater")}</span>
                    ) : (
                      <span className="rk-path">
                        <History
                          points={row.history}
                          label={t("historyLabel", { keyword: row.palavra, positions: row.history.map((point) => rankText(point.posicao)).join(", ") })}
                          describe={(point) => `${day.format(point.feitaEm)}: ${rankText(point.posicao)}`}
                        />
                        {row.best === null ? null : <span className="oml-s">{t("best", { rank: row.best })}</span>}
                      </span>
                    )}
                  </td>
                  <td data-label={t("colAhead")}>
                    {ahead.length ? (
                      <ol className="rk-ahead">
                        {ahead.map((site) => (
                          <li key={site.domain}>
                            <span>{site.rank}</span>
                            {site.domain}
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <span className="oml-s">{rank === 1 ? t("nobodyAhead") : "—"}</span>
                    )}
                  </td>
                  <td className="rk-page" data-label={t("colPage")}>
                    {url && path ? (
                      <a href={url} target="_blank" rel="noopener noreferrer nofollow" title={title ?? undefined}>
                        {path === "/" ? t("homePage") : path}
                      </a>
                    ) : (
                      <span className="oml-s">{t("noPage")}</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rows.some((row) => row.history.length > 1) ? <p className="oml-s rk-words-key">{t("historyNote")}</p> : null}
    </section>
  );
}
