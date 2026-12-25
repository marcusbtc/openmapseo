import { ArrowLeft, Eye, EyeOff, Lock } from "lucide-react";
import { useId, type Ref } from "react";

import Link from "@/ui/app/link";
import { WhenBilling } from "@/features/credits/when-billing";
import { forView, PRE_ANALYSIS_PATH } from "@/features/pre-analysis/address";
import { FactStrip, GoodItems, LevelItems, ScoreBlock } from "@/features/pre-analysis/scale-parts";
import { SegmentBlock } from "@/features/pre-analysis/segment-block";
import type { GoogleMapAccess } from "@/features/pre-analysis/google-maps";
import type { PreAnalysisView } from "@/features/pre-analysis/view";

type Translate = (key: string, values?: Record<string, string | number>) => string;

export type ResultPdf = { href: string } | { download: () => void };

const SHOWN_TO_CLIENT: ReadonlySet<string> = new Set(["region"]);

function factsFor(facts: PreAnalysisView["facts"], clientView: boolean): PreAnalysisView["facts"] {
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

function OpenItems({ checklist, clientView, t }: { checklist: PreAnalysisView["checklist"]; clientView: boolean; t: Translate }) {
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

function Improvements({ checklist, clientView, t }: { checklist: PreAnalysisView["checklist"]; clientView: boolean; t: Translate }) {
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
  view,
  t,
  titleIdValue,
  charged,
  pdf,
  clientView,
  setClientView,
  presentHref = null,
  googleMap = null,
  ref,
}: {
  view: PreAnalysisView;
  t: Translate;
  titleIdValue: string;
  charged: boolean;
  pdf: ResultPdf;
  clientView: boolean;
  setClientView: (clientView: boolean) => void;
  presentHref?: string | null;
  googleMap?: GoogleMapAccess | null;
  ref?: Ref<HTMLElement>;
}) {
  const saved = "href" in pdf;
  const hidden = saved && clientView;
  return (
    <section ref={ref} className="oml-card cx-pre-analysis-result" tabIndex={-1} aria-labelledby={titleIdValue} data-depth={view.depth}>
      <header className="cx-pre-analysis-result-top">
        <div className="cx-pre-analysis-result-title">
          <div className="cx-pre-analysis-result-name">
            <p className="oml-s">{[view.depth === "rapida" ? t("quickResult") : t("fullResult"), view.readAt].filter(Boolean).join(" · ")}</p>
            <h2 id={titleIdValue} className="oml-h2 oml-h2-lg cx-pre-analysis-name">{view.nome}</h2>
            <p className="oml-s">{[view.category, view.address, hidden && !view.claimed ? null : view.reivindicado].filter(Boolean).join(" · ")}</p>
            {charged && !view.sampleNotice ? (
              <WhenBilling uses="data">
                <p className="oml-s cx-pre-analysis-receipt">
                  {t("charged", { n: view.charge })}
                  {view.priceNotice ? <span className="oml-warn cx-pre-analysis-notice">{view.priceNotice}</span> : null}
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
          {presentHref ? (
            <a className="oml-btn2" href={forView(presentHref, hidden)} data-pre-analysis-present="">
              {t("present")}
            </a>
          ) : null}
        </div>
      </header>

      {view.profileOnly ? <p className="oml-notice">{t("history.profileOnlyNotice")}</p> : null}
      {view.sampleNotice ? <p className="oml-s">{view.sampleNotice}</p> : null}

      <div className="cx-pre-overview">
        <ScoreBlock score={view.score} label={t("report.scoreLabel")} clientView={hidden} />
        <FactStrip facts={factsFor(view.facts, hidden)} />
      </div>

      <Improvements checklist={view.checklist} clientView={hidden} t={t} />

      {view.segment ? <SegmentBlock segment={view.segment} googleMap={googleMap} t={t} /> : null}
    </section>
  );
}
