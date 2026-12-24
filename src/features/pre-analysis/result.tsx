import { ArrowLeft } from "lucide-react";
import { useState, type Ref } from "react";

import Link from "@/ui/app/link";
import { WhenBilling } from "@/features/billing/when-billing";
import { PRE_ANALYSIS_PATH } from "@/features/pre-analysis/address";
import { FactStrip, GoodItems, LevelItems, ScoreBlock } from "@/features/pre-analysis/scale-parts";
import { SegmentBlock } from "@/features/pre-analysis/segment-block";
import type { GoogleMapAccess } from "@/features/pre-analysis/google-maps";
import type { Vista } from "@/features/pre-analysis/view";

type Translate = (key: string, values?: Record<string, string | number>) => string;

export type ResultPdf = { href: (hideOpenItems: boolean) => string } | { download: () => void };

function PdfActions({ pdf, hide, setHide, t }: { pdf: ResultPdf; hide: boolean; setHide: (hide: boolean) => void; t: Translate }) {
  if ("download" in pdf) {
    return (
      <button type="button" className="oml-btn" onClick={pdf.download}>
        {t("download")}
      </button>
    );
  }
  return (
    <>
      <a className="oml-btn" href={pdf.href(hide)} download data-pre-analysis-pdf="">
        {t("download")}
      </a>
      <label className="cx-pre-analysis-check">
        <input type="checkbox" checked={hide} onChange={(event) => setHide(event.target.checked)} />
        <span>{t("hide")}</span>
      </label>
    </>
  );
}

function Improvements({ checklist, hide, t }: { checklist: Vista["checklist"]; hide: boolean; t: Translate }) {
  const at = (level: Vista["score"]["level"]) => checklist.filter((item) => item.level === level);
  const open = [
    { level: "weak", items: at("weak") },
    { level: "fair", items: at("fair") },
  ] as const;
  const outside = hide ? t("outPdf") : null;
  return (
    <div className="cx-pre-improve">
      <h3 className="oml-h2">{t("improve.title")}</h3>
      {open.every(({ items }) => items.length === 0) ? <p className="oml-p">{t("improve.none")}</p> : null}
      {open.map(({ level, items }) => (
        <LevelItems key={level} level={level} title={t(`improve.${level}`, { n: items.length })} items={items} outside={outside} />
      ))}
      <GoodItems title={t("improve.good", { n: at("good").length })} items={at("good")} />
    </div>
  );
}

export function PreAnalysisResult({
  vista,
  t,
  titleIdValue,
  charged,
  pdf,
  proposalHref = null,
  presentHref = null,
  googleMap = null,
  ref,
}: {
  vista: Vista;
  t: Translate;
  titleIdValue: string;
  charged: boolean;
  pdf: ResultPdf;
  proposalHref?: string | null;
  presentHref?: string | null;
  googleMap?: GoogleMapAccess | null;
  ref?: Ref<HTMLElement>;
}) {
  const [hide, setHide] = useState(false);
  return (
    <section ref={ref} className="oml-card cx-pre-analysis-result" tabIndex={-1} aria-labelledby={titleIdValue} data-depth={vista.profundidade}>
      <header className="cx-pre-analysis-result-top">
        <div className="cx-pre-analysis-result-title">
          <div className="cx-pre-analysis-result-name">
            <p className="oml-s">{[vista.profundidade === "rapida" ? t("quickResult") : t("fullResult"), vista.readAt].filter(Boolean).join(" · ")}</p>
            <h2 id={titleIdValue} className="oml-h2 oml-h2-lg cx-pre-analysis-name">{vista.nome}</h2>
            <p className="oml-s">{[vista.categoria, vista.endereco, vista.reivindicado].filter(Boolean).join(" · ")}</p>
            {charged && !vista.sampleNotice ? (
              <WhenBilling>
                <p className="oml-s cx-pre-analysis-receipt">
                  {t("charged", { n: vista.cobranca })}
                  {vista.priceNotice ? <span className="oml-warn cx-pre-analysis-notice">{vista.priceNotice}</span> : null}
                </p>
              </WhenBilling>
            ) : null}
          </div>
          {"href" in pdf ? (
            <Link className="oml-btn3 cx-pre-back" href={PRE_ANALYSIS_PATH}>
              <ArrowLeft size={14} strokeWidth={2} aria-hidden="true" />
              {t("back")}
            </Link>
          ) : null}
        </div>
        <div className="cx-pre-analysis-result-actions">
          <PdfActions pdf={pdf} hide={hide} setHide={setHide} t={t} />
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

      {vista.profileOnly ? <p className="oml-notice">{t("history.profileOnlyNotice")}</p> : null}
      {vista.sampleNotice ? <p className="oml-s">{vista.sampleNotice}</p> : null}

      <div className="cx-pre-overview">
        <ScoreBlock score={vista.score} label={t("report.scoreLabel")} />
        <FactStrip facts={vista.facts} />
      </div>

      <Improvements checklist={vista.checklist} hide={hide} t={t} />

      {vista.segment ? <SegmentBlock segment={vista.segment} googleMap={googleMap} t={t} /> : null}
    </section>
  );
}
