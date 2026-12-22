import { Award, Globe, MessageSquareQuote, Sparkles, TrendingUp } from "lucide-react";
import type { getTranslations } from "next-intl/server";

import type { VoiceShare } from "@/features/ai-overview/mentions";
import type { AiSummary, VerifiedRow } from "@/features/ai-overview/read";
import type { Run } from "@/features/ai-overview/store";
import { MapTile } from "@/features/reports/parts";

type T = Awaited<ReturnType<typeof getTranslations<"app.aiOverview">>>;

const MAX_SNIPPET = 1_500;

export function CheckTiles({ t, summary }: { t: T; summary: AiSummary }) {
  const pct = (n: number) => (summary.verificadas ? Math.round((n / summary.verificadas) * 100) : 0);
  return (
    <div className="oml-g3 cx-tool-stats">
      <MapTile rotulo={t("checkedLabel")} valor={summary.verificadas} nota={t("checkedWithAnswer", { n: summary.comResposta })} icon={<Sparkles size={15} strokeWidth={1.85} />} accent />
      <MapTile rotulo={t("namedLabel")} valor={`${pct(summary.citado)}%`} nota={t("ofChecks", { n: summary.citado, total: summary.verificadas })} icon={<Award size={15} strokeWidth={1.85} />} />
      <MapTile rotulo={t("sourceLabel")} valor={`${pct(summary.siteFonte)}%`} nota={t("ofChecks", { n: summary.siteFonte, total: summary.verificadas })} icon={<Globe size={15} strokeWidth={1.85} />} />
    </div>
  );
}

export function VoiceShares({ t, voices }: { t: T; voices: VoiceShare[] }) {
  return (
    <section className="oml-card" aria-labelledby="ia-voice" data-ai="voice">
      <h2 id="ia-voice" className="oml-h3">
        {t("voiceTitle")}
      </h2>
      <p className="oml-s">{t("voiceLede")}</p>
      <ul className="cx-report-list">
        {voices.map((v) => (
          <li key={v.name} className="oml-li">
            <span className={v.you ? "oml-ok" : undefined}>{v.you ? t("voiceYou", { name: v.name }) : v.name}</span>
            <span className="oml-s">{t("voiceShare", { percent: v.percent, n: v.answers })}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ChecksTable({ t, rows }: { t: T; rows: VerifiedRow[] }) {
  return (
    <section className="oml-card">
      <div className="oml-t-scroll" role="region" aria-label={t("tableLabel")} tabIndex={0}>
        <table className="oml-t">
          <thead>
            <tr>
              <th scope="col">{t("colSearch")}</th>
              <th scope="col">{t("colEngine")}</th>
              <th scope="col">{t("colAnswer")}</th>
              <th scope="col">{t("colYou")}</th>
              <th scope="col">{t("colSources")}</th>
              <th scope="col">{t("colOthers")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((l) => {
              const reading = l.leitura!;
              return (
                <tr key={`${l.motor}|${l.busca}`}>
                  <td>{l.busca}</td>
                  <td>{t(`engines.${l.motor}`)}</td>
                  <td>{reading.hasAnswer ? t("yes") : t("noAnswer")}</td>
                  <td className={reading.cited ? "oml-ok" : undefined}>
                    {reading.hasAnswer ? (reading.cited ? t("named") : t("notNamed")) : "—"}
                    {reading.cited && reading.position ? ` · ${t("positionShort", { n: reading.position })}` : null}
                    {reading.cited && reading.sentiment ? ` · ${t(`sentiment.${reading.sentiment}`)}` : null}
                  </td>
                  <td>
                    {reading.sources.length}
                    {reading.siteIsSource ? ` · ${t("yourSite")}` : null}
                  </td>
                  <td>{reading.others.slice(0, 3).join(", ") || "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function AnswerList({ t, rows }: { t: T; rows: VerifiedRow[] }) {
  return (
    <section className="oml-card" aria-labelledby="ia-disse">
      <h2 id="ia-disse" className="oml-h3 oml-section-title">
        <span className="oml-section-icon" aria-hidden="true">
          <MessageSquareQuote size={15} strokeWidth={1.85} />
        </span>
        <span>{t("saidTitle")}</span>
      </h2>
        <ul className="cx-report-list">
          {rows
            .filter((l) => l.leitura?.hasAnswer)
            .map((l) => {
              const reading = l.leitura!;
              const snippet = reading.text.length > MAX_SNIPPET ? `${reading.text.slice(0, MAX_SNIPPET).trimEnd()}…` : reading.text;
              return (
                <li key={`${l.motor}|${l.busca}`} className="oml-li">
                  <details className="oml-fold cx-report-text">
                    <summary>
                      {l.busca} · {t(`engines.${l.motor}`)}
                    </summary>
                    <p className="oml-s cx-report-reply">
                      {snippet}
                    </p>
                    {reading.sources.length ? (
                      <p className="oml-s">
                        {t("sourcesShort")}{" "}
                        {reading.sources.map((f, i) => (
                          <span key={f.domain}>
                            {i ? ", " : null}
                            {f.url ? (
                              <a href={f.url} target="_blank" rel="noopener noreferrer nofollow">
                                {f.domain}
                              </a>
                            ) : (
                              f.domain
                            )}
                          </span>
                        ))}
                      </p>
                    ) : null}
                  </details>
                </li>
              );
            })}
        </ul>
    </section>
  );
}

export function CheckTrend({ t, runs, day }: { t: T; runs: Run[]; day: Intl.DateTimeFormat }) {
  return (
    <section className="oml-card" aria-labelledby="ia-tendencia">
      <h2 id="ia-tendencia" className="oml-h3 oml-section-title">
        <span className="oml-section-icon" aria-hidden="true">
          <TrendingUp size={15} strokeWidth={1.85} />
        </span>
        <span>{t("trendTitle")}</span>
      </h2>
        <ul className="cx-report-list">
          {runs.map((r) => (
            <li key={r.run} className="oml-li">
              <span className="oml-s">{day.format(r.feitaEm)}</span>
              <span className="oml-s">{t("trendRow", { n: r.citado, total: r.verificadas })}</span>
            </li>
          ))}
        </ul>
    </section>
  );
}
