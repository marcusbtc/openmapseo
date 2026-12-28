import Link from "@/ui/app/link";
import { getTranslations } from "next-intl/server";

import type { GridEngine } from "@/features/ai-overview/read";
import { mosaicSlot, osmMosaic } from "@/features/grid/lattice";
import { RANK_BAND_ATTR } from "@/features/grid/model";
import { TableScroll } from "@/ui/app/table-scroll";

import { pointViews, summarizeGrid } from "./model";
import type { AiGridRunSummary, AiGridRunView } from "./store";

const MAX_ANSWERS = 1_200;

function href(run: string, engine: GridEngine | null): string {
  const params = new URLSearchParams({ run });
  if (engine) params.set("engine", engine);
  return `/app/ai-overview/grid?${params.toString()}`;
}

export async function AiGridResult({ run, engine, business, day }: { run: AiGridRunView; engine: GridEngine | null; business: string; day: (d: Date) => string }) {
  const t = await getTranslations("app.aiGrid");
  const ta = await getTranslations("app.aiOverview");
  const shown = engine && run.engines.includes(engine) ? engine : null;
  const cells = shown ? run.cells.filter((c) => c.engine === shown) : run.cells;
  const summary = shown ? summarizeGrid(cells, business) : run.summary;
  const points = pointViews(cells);
  const mosaic = osmMosaic(points, run.spacing);
  const middle = (run.size - 1) / 2;
  const centerAnswers = cells.filter((c) => c.row === middle && c.column === middle && c.ok && c.hasAnswer);

  return (
    <>
      <p className="oml-s" data-ai="grid-meta">
        {t("resultLine", { prompt: run.prompt, size: run.size, km: run.spacing / 1000, when: day(run.doneAt) })}
        {run.scheduled ? ` · ${t("scheduledTag")}` : null}
      </p>
      {run.engines.length > 1 ? (
        <nav className="oml-seg" aria-label={t("engineFilter")}>
          <Link href={href(run.id, null)} aria-current={shown === null ? "page" : undefined}>
            {t("allEngines")}
          </Link>
          {run.engines.map((e) => (
            <Link key={e} href={href(run.id, e)} aria-current={shown === e ? "page" : undefined}>
              {ta(`engines.${e}`)}
            </Link>
          ))}
        </nav>
      ) : null}
      <div className="gr-body">
        <section className="gr-map-frame" aria-label={t("mapLabel")}>
          <div className="gr-map" data-dense={run.size > 3 ? "true" : "false"} style={{ aspectRatio: `${mosaic.width} / ${mosaic.height}` }}>
            <div className="gr-tiles" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${mosaic.columns}, 1fr)`, gridTemplateRows: `repeat(${mosaic.rows}, 1fr)` }}>
              {mosaic.tiles.map((tile) => (
                <img key={`${tile.x}-${tile.y}`} alt="" src={tile.url} width={256} height={256} />
              ))}
            </div>
            {points.map((point) => {
              const slot = mosaicSlot(point, mosaic);
              return (
                <span
                  key={`${point.row}-${point.column}`}
                  className="cx-grid-dot"
                  role="img"
                  data-band={RANK_BAND_ATTR[point.band]}
                  data-center={point.row === middle && point.column === middle ? "true" : undefined}
                  style={{ left: `${slot.left}%`, top: `${slot.top}%` }}
                  aria-label={point.best ? t("pointNamed", { n: point.best, mentioned: point.mentioned, checked: point.checked }) : t("pointNotNamed", { checked: point.checked })}
                >
                  {point.best ?? "—"}
                </span>
              );
            })}
          </div>
          <p className="oml-s">{t("legend")}</p>
          <p className="oml-s">
            {t("mapCredit")} <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>
          </p>
        </section>
        <div className="gr-side">
          <section className="oml-card gr-numbers" aria-label={t("numbersLabel")}>
            <div className="gr-number" data-ai="saiv">
              <span className="oml-s">{t("saiv")}</span>
              <span className="oml-num">{summary.saiv}%</span>
              <span className="oml-hint">{t("saivHint", { mentioned: summary.mentioned, answers: summary.answers })}</span>
            </div>
            <div className="gr-number">
              <span className="oml-s">{t("averagePosition")}</span>
              <span className="oml-num">{summary.averagePosition ?? "—"}</span>
              <span className="oml-hint">{t("averagePositionHint")}</span>
            </div>
            {summary.byEngine.map((e) => (
              <div key={e.engine} className="gr-number">
                <span className="oml-s">{ta(`engines.${e.engine}`)}</span>
                <span className="oml-num">{e.saiv}%</span>
                <span className="oml-hint">{t("saivHint", { mentioned: e.mentioned, answers: e.answers })}</span>
              </div>
            ))}
            <div className="gr-number" data-ai="sentiment">
              <span className="oml-s">{t("sentimentLabel")}</span>
              <span className="oml-p">{t("sentimentLine", summary.sentiment)}</span>
              <span className="oml-hint">{t("sentimentHint")}</span>
            </div>
          </section>
          {summary.failed > 0 ? <p className="oml-s">{t("failedNote", { n: summary.failed })}</p> : null}
        </div>
      </div>
      {summary.competitors.length ? (
        <section className="oml-card" aria-labelledby="ai-grid-voice" data-ai="grid-voice">
          <div className="gr-who-head">
            <h2 id="ai-grid-voice" className="oml-h3">
              {t("voiceTitle")}
            </h2>
            <p className="oml-s">{t("voiceLede")}</p>
          </div>
          <TableScroll label={t("voiceTitle")}>
            <table className="oml-t">
              <thead>
                <tr>
                  <th scope="col">{t("colBusiness")}</th>
                  <th scope="col">{t("colShare")}</th>
                  <th scope="col">{t("colAnswers")}</th>
                </tr>
              </thead>
              <tbody>
                {summary.competitors.map((c) => (
                  <tr key={c.name}>
                    <td className={c.you ? "oml-ok" : undefined}>{c.you ? ta("voiceYou", { name: c.name }) : c.name}</td>
                    <td>{c.percent}%</td>
                    <td>{c.answers}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </section>
      ) : null}
      {centerAnswers.length ? (
        <section className="oml-card" aria-labelledby="ai-grid-said">
          <h2 id="ai-grid-said" className="oml-h3">
            {t("saidTitle")}
          </h2>
          <ul className="cx-report-list">
            {centerAnswers.map((c) => (
              <li key={c.engine} className="oml-li">
                <details className="oml-col cx-report-text">
                  <summary className="oml-h3">
                    {ta(`engines.${c.engine}`)} · {c.cited ? (c.position ? ta("positionShort", { n: c.position }) : ta("named")) : ta("notNamed")}
                    {c.sentiment ? ` · ${ta(`sentiment.${c.sentiment}`)}` : null}
                  </summary>
                  {c.sentence ? <p className="oml-s">{t("sentenceLabel", { sentence: c.sentence })}</p> : null}
                  <p className="oml-s cx-report-reply">{c.text.length > MAX_ANSWERS ? `${c.text.slice(0, MAX_ANSWERS).trimEnd()}…` : c.text}</p>
                  {c.sources.length ? (
                    <p className="oml-s">
                      {ta("sourcesShort")} {c.sources.join(", ")}
                    </p>
                  ) : null}
                </details>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

export async function AiGridHistory({ runs, current, day }: { runs: AiGridRunSummary[]; current: string | null; day: (d: Date) => string }) {
  const t = await getTranslations("app.aiGrid");
  if (!runs.length) return null;
  return (
    <section className="oml-card" aria-labelledby="ai-grid-history" data-ai="grid-history">
      <h2 id="ai-grid-history" className="oml-h3">
        {t("historyTitle")}
      </h2>
      <ul className="cx-report-list">
        {runs.map((r) => (
          <li key={r.id} className="oml-li">
            <Link href={href(r.id, null)} aria-current={r.id === current ? "true" : undefined}>
              {day(r.doneAt)} · {r.prompt}
            </Link>
            <span className="oml-s">
              {t("historyRow", { saiv: r.saiv, mentioned: r.mentioned, answers: r.answers, size: r.size })}
              {r.scheduled ? ` · ${t("scheduledTag")}` : null}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
