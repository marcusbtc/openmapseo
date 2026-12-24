import { ArrowLeft, Eye, EyeOff, Lock } from "lucide-react";
import { useId, type Ref } from "react";

import Link from "@/ui/app/link";
import { WhenBilling } from "@/features/billing/when-billing";
import { forView, PRE_ANALYSIS_PATH } from "@/features/pre-analysis/address";
import { FactStrip, GoodItems, LevelItems, ScoreBlock } from "@/features/pre-analysis/scale-parts";
import { SegmentBlock } from "@/features/pre-analysis/segment-block";
import type { GoogleMapAccess } from "@/features/pre-analysis/google-maps";
import type { Vista } from "@/features/pre-analysis/view";

type Translate = (key: string, values?: Record<string, string | number>) => string;

export type ResultPdf = { href: string } | { download: () => void };

const SHOWN_TO_CLIENT: ReadonlySet<string> = new Set(["region"]);

function factsFor(facts: Vista["facts"], clientView: boolean): Vista["facts"] {
  return clientView ? facts.filter((fact) => fact.level === "good" || fact.level === null || SHOWN_TO_CLIENT.has(fact.id)) : facts;
}

function ViewChoice({ clientView, setClientView, t }: { clientView: boolean; setClientView: (clientView: boolean) => void; t: Translate }) {
  const hintId = useId();
  return (
    <div className="cx-pre-view">
      <div className="oml-seg" role="group" aria-label={t("view.label")} aria-describedby={hintId}>
        <button type="button" aria-pressed={!clientView} onClick={() => setClientView(false)}>
          <Eye size={15} strokeWidth={1.8} aria-hidden="true" />
          {t("view.all")}
        </button>
        <button type="button" aria-pressed={clientView} onClick={() => setClientView(true)}>
          <EyeOff size={15} strokeWidth={1.8} aria-hidden="true" />
          {t("view.client")}
        </button>
      </div>
      <p className="oml-s" id={hintId}>
        {clientView ? t("view.clientHint") : t("view.allHint")}
      </p>
    </div>
  );
}

function OpenItems({ checklist, clientView, t }: { checklist: Vista["checklist"]; clientView: boolean; t: Translate }) {
  const weak = checklist.filter((item) => item.level === "weak");
  const fair = checklist.filter((item) => item.level === "fair");
  const total = weak.length + fair.length;
  if (total === 0) return <p className="oml-p">{t("improve.none")}</p>;
  if (clientView) {
    return (
      <div className="oml-soft cx-pre-hidden">
        <Lock size={18} strokeWidth={1.8} aria-hidden="true" />
        <p className="oml-p">
          <strong>{t("improve.hidden", { n: total })}</strong>
          <span>{t("improve.hiddenNote")}</span>
        </p>
      </div>
    );
  }
  return (
    <>
      <LevelItems level="weak" title={t("improve.weak", { n: weak.length })} items={weak} />
      <LevelItems level="fair" title={t("improve.fair", { n: fair.length })} items={fair} />
    </>
  );
}

function Improvements({ checklist, clientView, t }: { checklist: Vista["checklist"]; clientView: boolean; t: Translate }) {
  const good = checklist.filter((item) => item.level === "good");
  return (
    <div className="cx-pre-improve">
      <h3 className="oml-h2">{t("improve.title")}</h3>
      <OpenItems checklist={checklist} clientView={clientView} t={t} />
      <GoodItems title={t("improve.good", { n: good.length })} items={good} />
    </div>
  );
}

export function PreAnalysisResult({
  vista,
  t,
  titleIdValue,
  charged,
  pdf,
  clientView,
  setClientView,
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
  clientView: boolean;
  setClientView: (clientView: boolean) => void;
  proposalHref?: string | null;
  presentHref?: string | null;
  googleMap?: GoogleMapAccess | null;
  ref?: Ref<HTMLElement>;
}) {
  const saved = "href" in pdf;
  const hidden = saved && clientView;
  return (
    <section ref={ref} className="oml-card cx-pre-analysis-result" tabIndex={-1} aria-labelledby={titleIdValue} data-depth={vista.profundidade}>
      <header className="cx-pre-analysis-result-top">
        <div className="cx-pre-analysis-result-title">
          <div className="cx-pre-analysis-result-name">
            <p className="oml-s">{[vista.profundidade === "rapida" ? t("quickResult") : t("fullResult"), vista.readAt].filter(Boolean).join(" · ")}</p>
            <h2 id={titleIdValue} className="oml-h2 oml-h2-lg cx-pre-analysis-name">{vista.nome}</h2>
            <p className="oml-s">{[vista.categoria, vista.endereco, hidden && !vista.claimed ? null : vista.reivindicado].filter(Boolean).join(" · ")}</p>
            {charged && !vista.sampleNotice ? (
              <WhenBilling>
                <p className="oml-s cx-pre-analysis-receipt">
                  {t("charged", { n: vista.cobranca })}
                  {vista.priceNotice ? <span className="oml-warn cx-pre-analysis-notice">{vista.priceNotice}</span> : null}
                </p>
              </WhenBilling>
            ) : null}
          </div>
          {saved ? (
            <Link className="oml-btn3 cx-pre-back" href={forView(PRE_ANALYSIS_PATH, hidden)}>
              <ArrowLeft size={14} strokeWidth={2} aria-hidden="true" />
              {t("back")}
            </Link>
          ) : null}
        </div>
        {saved ? <ViewChoice clientView={hidden} setClientView={setClientView} t={t} /> : null}
        <div className="cx-pre-analysis-result-actions">
          {saved ? (
            <a className="oml-btn" href={forView(pdf.href, hidden)} download data-pre-analysis-pdf="">
              {t("download")}
            </a>
          ) : (
            <button type="button" className="oml-btn" onClick={pdf.download}>
              {t("download")}
            </button>
          )}
          {proposalHref ? (
            <Link className="oml-btn2" href={forView(proposalHref, hidden)} data-pre-analysis-proposal="">
              {t("makeProposal")}
            </Link>
          ) : null}
          {presentHref ? (
            <a className="oml-btn2" href={forView(presentHref, hidden)} data-pre-analysis-present="">
              {t("present")}
            </a>
          ) : null}
        </div>
      </header>

      {vista.profileOnly ? <p className="oml-notice">{t("history.profileOnlyNotice")}</p> : null}
      {vista.sampleNotice ? <p className="oml-s">{vista.sampleNotice}</p> : null}

      <div className="cx-pre-overview">
        <ScoreBlock score={vista.score} label={t("report.scoreLabel")} clientView={hidden} />
        <FactStrip facts={factsFor(vista.facts, hidden)} />
      </div>

      <Improvements checklist={vista.checklist} clientView={hidden} t={t} />

      {vista.segment ? <SegmentBlock segment={vista.segment} googleMap={googleMap} t={t} /> : null}
    </section>
  );
}
