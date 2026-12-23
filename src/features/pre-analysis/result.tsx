import type { Ref } from "react";

import Link from "@/ui/app/link";
import { WhenBilling } from "@/features/billing/when-billing";
import { ScoreBlock, ScaleItem } from "@/features/pre-analysis/scale-parts";
import { SegmentBlock } from "@/features/pre-analysis/segment-block";
import type { GoogleMapAccess } from "@/features/pre-analysis/google-maps";
import type { Vista } from "@/features/pre-analysis/view";

type Translate = (key: string, values?: Record<string, string | number>) => string;

export function PreAnalysisResult({
  vista,
  t,
  titleIdValue,
  download,
  proposalHref = null,
  presentHref = null,
  googleMap = null,
  ref,
}: {
  vista: Vista;
  t: Translate;
  titleIdValue: string;
  download: () => void;
  proposalHref?: string | null;
  presentHref?: string | null;
  googleMap?: GoogleMapAccess | null;
  ref?: Ref<HTMLElement>;
}) {
  const summaries = [
    { chave: "posts", rotulo: t("posts"), valor: vista.postsSummary },
    { chave: "avaliacoes", rotulo: t("reviews"), valor: vista.reviewsSummary },
    { chave: "concorrentes", rotulo: t("competitors"), valor: vista.competitorsSummary },
  ].filter((r) => r.valor);
  return (
    <section ref={ref} className="oml-card cx-pre-analysis-result" tabIndex={-1} aria-labelledby={titleIdValue} data-depth={vista.profundidade}>
      <header className="oml-sp cx-pre-analysis-result-top">
        <div className="cx-pre-analysis-result-name">
          <p className="oml-s">{vista.profundidade === "rapida" ? t("quickResult") : t("fullResult")}</p>
          <h2 id={titleIdValue} className="oml-h2 oml-h2-lg cx-pre-analysis-name">{vista.nome}</h2>
          <p className="oml-s">{[vista.categoria, vista.nota, vista.reivindicado].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="oml-row">
          <button type="button" className="oml-btn" onClick={download}>
            {t("download")}
          </button>
          {proposalHref ? (
            <Link className="oml-btn2" href={proposalHref} data-pre-analysis-proposal="">
              {t("makeProposal")}
            </Link>
          ) : null}
          {presentHref ? (
            <a className="oml-btn2" href={presentHref} data-pre-analysis-present="">
              {t("present")}
            </a>
          ) : null}
        </div>
      </header>

      {vista.sampleNotice ? (
        <p className="oml-s">{vista.sampleNotice}</p>
      ) : (
        <WhenBilling>
          <p className="oml-s cx-pre-analysis-receipt">
            {t("charged", { n: vista.cobranca })}
            {vista.priceNotice ? <span className="oml-warn cx-pre-analysis-notice">{vista.priceNotice}</span> : null}
          </p>
        </WhenBilling>
      )}

      <ScoreBlock score={vista.score} label={t("report.scoreLabel")} />

      {summaries.length ? (
        <ul className="cx-pre-analysis-summaries">
          {summaries.map((r) => (
            <li key={r.chave} className="oml-soft cx-pre-analysis-summary">
              <span className="oml-s">{r.rotulo}</span>
              <span className="cx-pre-analysis-summary-value">{r.valor}</span>
            </li>
          ))}
        </ul>
      ) : null}

      <h3 className="oml-h3">{t("ask")}</h3>
      <ul className="cx-pre-analysis-list">
        {vista.checklist.map((item) => (
          <ScaleItem key={item.rotulo} item={item} outside={t("outPdf")} />
        ))}
      </ul>

      {vista.segment ? <SegmentBlock segment={vista.segment} googleMap={googleMap} t={t} /> : null}
    </section>
  );
}
