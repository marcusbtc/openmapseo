"use client";

import { FileText, Play, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useEffectEvent, useId, useRef, useState, type RefObject } from "react";
import { useTranslations } from "next-intl";

import { BUSINESS_PARAM, withBusiness } from "@/ui/app/business-address";
import { useStart } from "@/features/businesses/use-start";
import { CLIENT_VIEW, forView, savedHref, savedPdfHref, VIEW_PARAM } from "@/features/pre-analysis/address";
import { placeOfAddress, type Depth } from "@/features/pre-analysis/types";
import { presentHref } from "@/features/present/link";
import type { GoogleMapAccess } from "@/features/pre-analysis/google-maps";
import type { HistoryEntry, OpenedPreAnalysis } from "@/features/pre-analysis/history";
import type { PreAnalysisView } from "@/features/pre-analysis/view";
import { PURCHASE_PATH } from "@/features/credits/purchase-path";
import { WhenBilling } from "@/features/credits/when-billing";
import { useWork } from "@/ui/state/use-work";
import { ViewOnlyNote, WriterOnly } from "@/ui/app/writer";

import { generatePreAnalysis } from "./actions";
import { BusinessLookupFields, useBusinessLookup, type SearchDefaults } from "./business-lookup";
import { PreAnalysisHistory } from "./history-list";
import { PreAnalysisPreview } from "./preview";
import { PreAnalysisResult, type ResultPdf } from "./result";

const OPTIONS: { id: Depth; title: "quick" | "full"; text: "quickText" | "fullText" }[] = [
  { id: "rapida", title: "quick", text: "quickText" },
  { id: "completa", title: "full", text: "fullText" },
];

type Mode = "link" | "name";

type Fresh = { view: PreAnalysisView; pdfBase64: string; id: string | null; over: string | null };

type Shown = { view: PreAnalysisView; id: string | null; pdfBase64: string | null };

function shownReading(fresh: Fresh | null, saved: OpenedPreAnalysis | null): Shown | null {
  const openId = saved?.id ?? null;
  if (fresh && openId === (fresh.id ?? fresh.over)) return fresh;
  return saved ? { view: saved.view, id: saved.id, pdfBase64: null } : null;
}

function downloadPdf(base64: string, name: string) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function pdfOf({ id, view, pdfBase64 }: Shown): ResultPdf {
  if (id) return { href: savedPdfHref(id) };
  return { download: () => downloadPdf(pdfBase64 ?? "", view.fileName) };
}

function DepthChoice({ depth, setDepth, prices }: { depth: Depth; setDepth: (depth: Depth) => void; prices: Record<Depth, number> }) {
  const t = useTranslations("app.pre");
  return (
    <fieldset className="cx-pre-analysis-fieldset">
      <legend className="oml-lb">{t("type")}</legend>
      <div className="cx-pre-analysis-choice">
        {OPTIONS.map((option) => (
          <label key={option.id} className="cx-pre-analysis-option">
            <input type="radio" name="profundidade" value={option.id} checked={depth === option.id} onChange={() => setDepth(option.id)} />
            <span className="oml-tile oml-choice">
              <span className="cx-pre-analysis-option-top">
                <span className="cx-pre-analysis-option-title">
                  {option.id === "completa" ? (
                    <Sparkles size={16} className="cx-pre-analysis-option-icon" aria-hidden="true" />
                  ) : (
                    <FileText size={16} className="cx-pre-analysis-option-icon" aria-hidden="true" />
                  )}
                  <span className="cx-pre-analysis-option-name">{t(option.title)}</span>
                </span>
                <WhenBilling uses="data">
                  <span className="cx-pre-analysis-price">{t("credits", { n: prices[option.id] })}</span>
                </WhenBilling>
              </span>
              <span className="cx-pre-analysis-option-text">{t(option.text)}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function PlaceField({
  place,
  setPlace,
  error,
  tipId,
  errorId,
}: {
  place: string;
  setPlace: (place: string) => void;
  error: string | null;
  tipId: string;
  errorId: string;
}) {
  const t = useTranslations("app.pre");
  return (
    <div className="cx-pre-analysis-field">
      <label className="oml-lb" htmlFor="pre-analise-place">
        {t("place")}
      </label>
      <input
        id="pre-analise-place"
        className="oml-in"
        name="place"
        value={place}
        onChange={(event) => setPlace(event.target.value)}
        autoComplete="off"
        spellCheck={false}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${tipId} ${errorId}` : tipId}
        aria-errormessage={error ? errorId : undefined}
        required
      />
      <p id={tipId} className="oml-hint">
        {t("placeHint")}
      </p>
    </div>
  );
}

function FormActions({
  price,
  balance,
  pending,
  ready,
  secondary,
  error,
  errorId,
}: {
  price: number;
  balance: number | undefined;
  pending: boolean;
  ready: boolean;
  secondary: boolean;
  error: string | null;
  errorId: string;
}) {
  const t = useTranslations("app.pre");
  const insufficient = typeof balance === "number" && balance < price;
  return (
    <div className="oml-row cx-pre-analysis-actions">
      <button
        type="submit"
        className={secondary ? "oml-btn2" : "oml-btn"}
        disabled={pending || !ready}
        aria-busy={pending}
      >
        {pending ? null : <Play size={16} aria-hidden="true" />}
        <span>{pending ? t("generating") : t("generate")}</span>
      </button>
      {typeof balance === "number" ? (
        <WhenBilling uses="data">
          <p className="oml-s cx-pre-analysis-balance" data-low={insufficient ? "true" : undefined}>
            <span>{t("balanceLabel", { n: balance })}</span>
            {insufficient ? (
              <Link className="cx-pre-analysis-add-credits" href={PURCHASE_PATH}>
                {t("addCredits")}
              </Link>
            ) : null}
          </p>
        </WhenBilling>
      ) : null}
      {error ? (
        <p id={errorId} className="oml-bad cx-pre-analysis-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function forgetStart() {
  const address = new URL(window.location.href);
  if (!address.searchParams.has("start")) return;
  address.searchParams.delete("start");
  window.history.replaceState(null, "", address);
}

function keepView(clientView: boolean) {
  const address = new URL(window.location.href);
  if (clientView) address.searchParams.set(VIEW_PARAM, CLIENT_VIEW);
  else address.searchParams.delete(VIEW_PARAM);
  window.history.replaceState(null, "", address);
}

function useFocusOnChange(target: RefObject<HTMLElement | null>, view: PreAnalysisView | null) {
  const focused = useRef(view);
  useEffect(() => {
    if (focused.current === view) return;
    focused.current = view;
    if (view) target.current?.focus();
  }, [target, view]);
}

export function PreAnalysisPanel({
  startKey = null,
  prices,
  searchPrice,
  searchDefaults,
  defaultPlaceId = null,
  balance,
  googleMap = null,
  history = [],
  saved = null,
}: {
  startKey?: string | null;
  prices: Record<Depth, number>;
  searchPrice: number;
  searchDefaults: SearchDefaults;
  defaultPlaceId?: string | null;
  balance?: number;
  googleMap?: GoogleMapAccess | null;
  history?: HistoryEntry[];
  saved?: OpenedPreAnalysis | null;
}) {
  const t = useTranslations("app.pre");
  const tipId = useId();
  const errorId = useId();
  const searchTipId = useId();
  const titleIdValue = useId();
  const resultRef = useRef<HTMLElement>(null);
  const started = useRef(false);
  const router = useRouter();
  const parameters = useSearchParams();
  const clientView = parameters.get(VIEW_PARAM) === CLIENT_VIEW;
  const [mode, setMode] = useState<Mode>("link");
  const [place, setPlace] = useStart(saved?.placeId ?? placeOfAddress(parameters.get("placeId")) ?? defaultPlaceId ?? "");
  const [depth, setDepth] = useStart<Depth>(saved?.depth ?? (parameters.get("depth") === "full" ? "completa" : "rapida"));
  const [fresh, setFresh] = useState<Fresh | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useWork();
  const lookup = useBusinessLookup(searchDefaults, setError);

  const shown = shownReading(fresh, saved);
  useFocusOnChange(resultRef, shown?.view ?? null);

  const target = mode === "link" ? place.trim() : (lookup.picked ?? "");

  function generate(key: string = crypto.randomUUID()) {
    setError(null);
    start(async () => {
      const result = await generatePreAnalysis({ place: target, profundidade: depth, esconderPendencias: false }, key);
      forgetStart();
      if (!result.ok) {
        setError(result.message);
        return;
      }
      const id = result.snapshotId ?? null;
      start(() => {
        setFresh({ view: result.view, pdfBase64: result.pdfBase64, id, over: saved?.id ?? null });
        if (id) router.replace(withBusiness(forView(savedHref(id), clientView), parameters.get(BUSINESS_PARAM)));
        router.refresh();
      });
    });
  }

  const startOnce = useEffectEvent(() => {
    if (!startKey || started.current) return;
    started.current = true;
    generate(startKey);
  });

  useEffect(() => startOnce(), []);

  const hasResult = shown !== null;
  const historyList = history.length ? <PreAnalysisHistory entries={history} openId={shown?.id ?? null} clientView={clientView} /> : null;

  return (
    <div className="cx-pre-analysis" data-result={hasResult ? "" : undefined} data-history={history.length ? "" : undefined}>
      <div className="cx-pre-analysis-column">
        <WriterOnly instead={<ViewOnlyNote />}>
          <form
            className="oml-card cx-pre-analysis-form"
            aria-label={t("generate")}
            onSubmit={(event) => {
              event.preventDefault();
              generate();
            }}
          >
            <div className="oml-seg" role="group" aria-label={t("from")} data-pre-analysis-mode={mode}>
              <button type="button" aria-pressed={mode === "link"} onClick={() => setMode("link")}>
                {t("fromLink")}
              </button>
              <button type="button" aria-pressed={mode === "name"} onClick={() => setMode("name")}>
                {t("fromName")}
              </button>
            </div>
  
            {mode === "link" ? (
              <PlaceField place={place} setPlace={setPlace} error={error} tipId={tipId} errorId={errorId} />
            ) : (
              <BusinessLookupFields lookup={lookup} countries={searchDefaults.countries} searchPrice={searchPrice} searchTipId={searchTipId} />
            )}
  
            <DepthChoice depth={depth} setDepth={setDepth} prices={prices} />
  
            <FormActions price={prices[depth]} balance={balance} pending={pending} ready={target !== ""} secondary={hasResult} error={error} errorId={errorId} />
          </form>
        </WriterOnly>
        {hasResult ? historyList : null}
      </div>

      {shown ? (
        <PreAnalysisResult
          key={shown.id ?? "unsaved"}
          ref={resultRef}
          view={shown.view}
          t={t}
          titleIdValue={titleIdValue}
          googleMap={googleMap}
          charged={shown.pdfBase64 !== null}
          pdf={pdfOf(shown)}
          clientView={clientView}
          setClientView={keepView}
          presentHref={shown.id ? presentHref({ kind: "pre", id: shown.id }) : null}
        />
      ) : (
        (historyList ?? <PreAnalysisPreview />)
      )}
    </div>
  );
}
