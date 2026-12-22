import type { Ref } from "react";

import { WhenBilling } from "@/features/billing/when-billing";
import type { Vista } from "@/features/pre-analysis/view";

type Translate = (key: string, values?: Record<string, string | number>) => string;

export function PreAnalysisResult({
  vista,
  t,
  titleIdValue,
  download,
  proposalHref = null,
  presentHref = null,
  ref,
}: {
  vista: Vista;
  t: Translate;
  titleIdValue: string;
  download: () => void;
  proposalHref?: string | null;
  presentHref?: string | null;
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
            <a className="oml-btn2" href={proposalHref} data-pre-analysis-proposal="">
              {t("makeProposal")}
            </a>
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

      {summaries.length ? (
        <ul className="cx-pre-analysis-summaries">
          {summaries.map((r) => (
            <li key={r.chave} className="oml-soft cx-pre-analysis-summary">
              <span className="oml-s">{r.rotulo}</span>
              <span className="cx-pre-analysis-summary-value">{r.valor}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="oml-s">{t("fullText")}</p>
      )}

      <h3 className="oml-h3">{t("ask")}</h3>
      <ul className="cx-pre-analysis-list">
        {vista.checklist.map((item) => (
          <li key={item.rotulo} className="oml-li oml-compact" data-state={item.estado} data-outside={item.noPdf ? "yes" : "no"}>
            <div className="cx-pre-analysis-item">
              <strong>{item.rotulo}</strong>
              {item.detalhe ? <span className="oml-s">{item.detalhe}</span> : null}
            </div>
            {item.noPdf ? <span className="oml-tag">{t("outPdf")}</span> : null}
            <span className={`cx-pre-analysis-state ${item.estado === "pronto" ? "oml-ok" : "oml-warn"}`}>{item.estado === "pronto" ? t("ready") : t("open")}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
