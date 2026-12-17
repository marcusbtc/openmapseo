import type { Translate } from "@/features/health/types";
import { DIFFICULTY_ATTR, difficultyBand, summarizeGap, type DifficultyBand, type RankBand, type GapReading } from "@/features/competitors/gap";

export const BAND_KEY: Record<DifficultyBand, string> = { facil: "gapEasy", media: "gapMedium", dificil: "gapHard", semDado: "gapNoData" };
export const BAND_CLASS: Record<DifficultyBand, string> = { facil: "oml-ok", media: "oml-warn", dificil: "oml-bad", semDado: "cc-muted" };
const BAND_ORDER: DifficultyBand[] = ["facil", "media", "dificil", "semDado"];
const RANK_ORDER: Array<{ band: RankBand; chave: string }> = [
  { band: "top3", chave: "gapPosTop3" },
  { band: "top10", chave: "gapPosTop10" },
  { band: "top20", chave: "gapPosTop20" },
  { band: "depois", chave: "gapPosAfter" },
];

function pct(part: number, whole: number): number {
  return whole > 0 ? Math.max(0, Math.min(100, (part / whole) * 100)) : 0;
}

export function GapPanel({ leitura, t, locale }: { leitura: GapReading; t: Translate; locale: string }) {
  const r = summarizeGap(leitura.keywords);
  const integer = new Intl.NumberFormat(locale);
  const compact = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 });
  const n = leitura.keywords.length;
  const withRank = RANK_ORDER.reduce((s, p) => s + r.posicoes[p.band], 0);
  const worstRank = Math.max(1, ...RANK_ORDER.map((p) => r.posicoes[p.band]));

  return (
    <div className="cc-panel">
      <div className="oml-g4 cc-panel-numbers">
        <div className="oml-tile oml-phone-compact cc-number">
          <p className="oml-s">{t("gapKpiMissing")}</p>
          <p className="oml-num cc-value">{integer.format(leitura.total)}</p>
          <p className="oml-s">{t("gapKpiMissingNote", { n })}</p>
        </div>
        <div className="oml-tile oml-phone-compact cc-number">
          <p className="oml-s">{t("gapKpiSearches")}</p>
          <p className="oml-num cc-value" title={integer.format(r.buscas)}>
            {compact.format(r.buscas)}
          </p>
          <p className="oml-s">{t("gapKpiSearchesNote")}</p>
        </div>
        <div className="oml-tile oml-phone-compact cc-number">
          <p className="oml-s">{t("gapKpiEasy")}</p>
          <p className="oml-num cc-value">{integer.format(r.easy)}</p>
          <p className="oml-s oml-ok">{t("gapKpiEasyNote", { searches: compact.format(r.easySearches) })}</p>
        </div>
        <div className="oml-tile oml-phone-compact cc-number">
          <p className="oml-s">{t("gapKpiTop3")}</p>
          <p className="oml-num cc-value">{integer.format(r.posicoes.top3)}</p>
          <p className="oml-s">{t("gapKpiTop3Note")}</p>
        </div>
      </div>

      <div className="cc-panel-charts">
        <figure className="oml-soft cc-chart cc-chart-wide">
          <figcaption className="cc-chart-title">
            <span className="oml-h3">{t("gapChartTop")}</span>
            <span className="oml-s cc-chart-note">{t("gapChartTopNote")}</span>
          </figcaption>
          {r.largestItems.length === 0 ? (
            <p className="oml-s">{t("gapChartNone")}</p>
          ) : (
            <ol className="cc-bars">
              {r.largestItems.map((p) => {
                const band = difficultyBand(p.difficulty);
                const tip = `${p.keyword}: ${t("gapTipVolume", { n: integer.format(p.volume ?? 0) })} · ${t(BAND_KEY[band])}`;
                return (
                  <li key={p.keyword} className="cc-bar" title={tip}>
                    <span className="cc-bar-label">{p.keyword}</span>
                    <span className="cc-bar-rail" aria-hidden="true">
                      <i style={{ width: `${pct(p.volume ?? 0, r.highestVolume)}%` }} />
                    </span>
                    <span className="cc-bar-value oml-mono">{compact.format(p.volume ?? 0)}</span>
                    <span className={`cc-bar-band ${BAND_CLASS[band]}`}>
                      <span className="cc-dot" data-band={DIFFICULTY_ATTR[band]} aria-hidden="true" />
                      {t(BAND_KEY[band])}
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </figure>

        <div className="cc-panel-column">
          <figure className="oml-soft cc-chart">
            <figcaption className="cc-chart-title">
              <span className="oml-h3">{t("gapChartDifficulty")}</span>
              <span className="oml-s cc-chart-note">{t("gapChartDifficultyNote")}</span>
            </figcaption>
            <div className="cc-segments" role="img" aria-label={BAND_ORDER.map((f) => `${t(BAND_KEY[f])}: ${r.dificuldade[f]}`).join(", ")}>
              {BAND_ORDER.filter((f) => r.dificuldade[f] > 0).map((f) => (
                <i key={f} data-band={DIFFICULTY_ATTR[f]} style={{ flexGrow: r.dificuldade[f] }} title={`${t(BAND_KEY[f])}: ${r.dificuldade[f]}`} />
              ))}
            </div>
            <ul className="cc-legend">
              {BAND_ORDER.map((f) => (
                <li key={f}>
                  <span className="cc-dot" data-band={DIFFICULTY_ATTR[f]} aria-hidden="true" />
                  <span>{t(BAND_KEY[f])}</span>
                  <span className="oml-mono cc-legend-count">{integer.format(r.dificuldade[f])}</span>
                </li>
              ))}
            </ul>
          </figure>

          <figure className="oml-soft cc-chart">
            <figcaption className="cc-chart-title">
              <span className="oml-h3">{t("gapChartPositions")}</span>
              <span className="oml-s cc-chart-note">{t("gapChartPositionsNote", { n: withRank })}</span>
            </figcaption>
            <ul className="cc-bars cc-bars-short">
              {RANK_ORDER.map(({ band, chave }) => (
                <li key={band} className="cc-bar" title={`${t(chave)}: ${r.posicoes[band]}`}>
                  <span className="cc-bar-label">{t(chave)}</span>
                  <span className="cc-bar-rail" aria-hidden="true">
                    <i style={{ width: `${pct(r.posicoes[band], worstRank)}%` }} />
                  </span>
                  <span className="cc-bar-value oml-mono">{integer.format(r.posicoes[band])}</span>
                </li>
              ))}
            </ul>
          </figure>
        </div>
      </div>
    </div>
  );
}
