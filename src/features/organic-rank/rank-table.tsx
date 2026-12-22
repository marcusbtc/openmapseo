import type { getTranslations } from "next-intl/server";

import { band, change, DEPTH, urlPath, type Point, type RankRow } from "@/features/organic-rank/read";

type RankTexts = Awaited<ReturnType<typeof getTranslations<"app.rankings">>>;

function History({ pontos, rotulo }: { pontos: Point[]; rotulo: string }) {
  if (pontos.length < 2) return <span className="oml-s">—</span>;
  const width = 96;
  const height = 28;
  const background = DEPTH + 1;
  const step = width / (pontos.length - 1);
  const y = (p: number | null) => 2 + ((Math.min(p ?? background, background) - 1) / (background - 1)) * (height - 4);
  const path = pontos.map((p, i) => `${i ? "L" : "M"}${(i * step).toFixed(1)} ${y(p.posicao).toFixed(1)}`).join(" ");
  const last = pontos[pontos.length - 1];
  return (
    <svg className="cx-position-row" width={width} height={height} viewBox={`-2 0 ${width + 4} ${height}`} role="img" aria-label={rotulo}>
      <path d={path} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={(pontos.length - 1) * step} cy={y(last.posicao)} r="2.5" fill="currentColor" />
    </svg>
  );
}

export function RankTable({ rows, t, day }: { rows: RankRow[]; t: RankTexts; day: Intl.DateTimeFormat }) {
  const outside = t("outside", { max: DEPTH });
  const rankText = (p: number | null) => (p === null ? outside : `${p}`);

  return (
    <section className="oml-card cx-report-card-table">
      <div className="oml-t-scroll" role="region" aria-label={t("tableLabel")} tabIndex={0}>
        <table className="oml-t oml-t-min-xl">
          <thead>
            <tr>
              <th scope="col">{t("colKeyword")}</th>
              <th scope="col">{t("colPosition")}</th>
              <th scope="col">{t("colChange")}</th>
              <th scope="col">{t("colBest")}</th>
              <th scope="col">{t("colPage")}</th>
              <th scope="col">{t("colAhead")}</th>
              <th scope="col">{t("colHistory")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((l) => {
              const m = change(l.atual.rank, l.anterior);
              const path = urlPath(l.atual.url);
              return (
                <tr key={`${l.palavra}|${l.pais}|${l.dispositivo}`}>
                  <td>
                    <div className="oml-col cx-report-text">
                      <span>{l.palavra}</span>
                      <span className="oml-s">
                        {t(`countries.${l.pais}`)} · {t(`devices.${l.dispositivo}`)} · {day.format(l.feitaEm)}
                      </span>
                    </div>
                  </td>
                  <td>
                    {l.atual.rank !== null ? (
                      <span className={`oml-pin oml-${band(l.atual.rank)}`}>{l.atual.rank}</span>
                    ) : (
                      <span className="oml-s cx-position-short">{outside}</span>
                    )}
                  </td>
                  <td className={`cx-position-short${m ? (m.tipo === "subiu" || m.tipo === "entrou" ? " oml-ok" : " oml-bad") : ""}`}>
                    {m === null
                      ? "—"
                      : m.tipo === "subiu"
                        ? t("up", { n: m.houses })
                        : m.tipo === "caiu"
                          ? t("down", { n: m.houses })
                          : m.tipo === "entrou"
                            ? t("entered")
                            : t("left")}
                  </td>
                  <td className="cx-position-short">{l.best ?? "—"}</td>
                  <td className="cx-position-page">
                    {l.atual.url && path ? (
                      <a href={l.atual.url} target="_blank" rel="noopener noreferrer nofollow" title={l.atual.title ?? undefined}>
                        {path}
                      </a>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td>{l.atual.ahead.length ? l.atual.ahead.map((f) => f.domain).join(", ") : "—"}</td>
                  <td>
                    <History
                      pontos={l.history}
                      rotulo={t("historyLabel", { keyword: l.palavra, positions: l.history.map((p) => rankText(p.posicao)).join(", ") })}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
