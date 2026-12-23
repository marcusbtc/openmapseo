"use client";

import { FileText, Play, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useEffectEvent, useId, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";

import { useStart } from "@/features/businesses/use-start";
import { placeOfAddress, type Depth } from "@/features/pre-analysis/types";
import { presentHref } from "@/features/present/link";
import type { GoogleMapAccess } from "@/features/pre-analysis/google-maps";
import type { Vista } from "@/features/pre-analysis/view";
import { PURCHASE_PATH } from "@/features/billing/purchase";
import { WhenBilling } from "@/features/billing/when-billing";

import { generatePreAnalysis } from "./actions";
import { BusinessLookupFields, useBusinessLookup, type SearchDefaults } from "./business-lookup";
import { PreAnalysisPreview } from "./preview";
import { PreAnalysisResult } from "./result";

const OPTIONS: { id: Depth; titulo: "quick" | "full"; texto: "quickText" | "fullText" }[] = [
  { id: "rapida", titulo: "quick", texto: "quickText" },
  { id: "completa", titulo: "full", texto: "fullText" },
];

type Mode = "link" | "name";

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
                    <Sparkles size={15} strokeWidth={1.8} className="cx-pre-analysis-option-icon" aria-hidden="true" />
                  ) : (
                    <FileText size={15} strokeWidth={1.8} className="cx-pre-analysis-option-icon" aria-hidden="true" />
                  )}
                  <span className="cx-pre-analysis-option-name">{t(option.titulo)}</span>
                </span>
                <WhenBilling>
                  <span className="cx-pre-analysis-price">{t("credits", { n: prices[option.id] })}</span>
                </WhenBilling>
              </span>
              <span className="cx-pre-analysis-option-text">{t(option.texto)}</span>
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

function HidePendingOption({ hidden, setHidden }: { hidden: boolean; setHidden: (hidden: boolean) => void }) {
  const t = useTranslations("app.pre");
  return (
    <details className="oml-fold">
      <summary>{t("options")}</summary>
      <label className="cx-pre-analysis-check">
        <input type="checkbox" checked={hidden} onChange={(event) => setHidden(event.target.checked)} />
        <span>
          <span className="cx-pre-analysis-check-name">{t("hide")}</span>
          <span className="oml-hint cx-pre-analysis-check-hint">{t("hideHint")}</span>
        </span>
      </label>
    </details>
  );
}

function forgetStart() {
  const address = new URL(window.location.href);
  if (!address.searchParams.has("start")) return;
  address.searchParams.delete("start");
  window.history.replaceState(null, "", address);
}

export function PreAnalysisPanel({
  startKey = null,
  prices,
  searchPrice,
  searchDefaults,
  defaultPlaceId = null,
  balance,
  googleMap = null,
}: {
  startKey?: string | null;
  prices: Record<Depth, number>;
  searchPrice: number;
  searchDefaults: SearchDefaults;
  defaultPlaceId?: string | null;
  balance?: number;
  googleMap?: GoogleMapAccess | null;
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
  const [mode, setMode] = useState<Mode>("link");
  const [place, setPlace] = useStart(placeOfAddress(parameters.get("placeId")) ?? defaultPlaceId ?? "");
  const [depth, setDepth] = useState<Depth>(parameters.get("depth") === "full" ? "completa" : "rapida");
  const [hidden, setHidden] = useState(false);
  const [vista, setVista] = useState<Vista | null>(null);
  const [pdfBase64, setPdfBase64] = useState<string | null>(null);
  const [snapshotId, setSnapshotId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const lookup = useBusinessLookup(searchDefaults, setError);

  useEffect(() => {
    if (vista) resultRef.current?.focus();
  }, [vista, pdfBase64]);

  const target = mode === "link" ? place.trim() : (lookup.picked ?? "");

  function generate(key: string = crypto.randomUUID()) {
    setError(null);
    start(async () => {
      const result = await generatePreAnalysis({ place: target, profundidade: depth, esconderPendencias: hidden }, key);
      forgetStart();
      if (!result.ok) {
        setVista(null);
        setPdfBase64(null);
        setError(result.mensagem);
        return;
      }
      setVista(result.vista);
      setPdfBase64(result.pdfBase64);
      setSnapshotId(result.snapshotId ?? null);
      if (!result.vista.sampleNotice) router.refresh();
    });
  }

  const startOnce = useEffectEvent(() => {
    if (!startKey || started.current) return;
    started.current = true;
    generate(startKey);
  });

  useEffect(() => startOnce(), []);

  const hasResult = Boolean(vista && pdfBase64);
  const insufficient = typeof balance === "number" && balance < prices[depth];

  return (
    <div className="cx-pre-analysis" data-result={hasResult ? "" : undefined}>
      <div className="cx-pre-analysis-column">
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

          <HidePendingOption hidden={hidden} setHidden={setHidden} />

          <div className="oml-row cx-pre-analysis-actions">
            <button
              type="submit"
              className={hasResult ? "oml-btn2" : "oml-btn"}
              disabled={pending || target === ""}
              aria-busy={pending}
            >
              {pending ? null : <Play size={14} strokeWidth={2} aria-hidden="true" />}
              <span>{pending ? t("generating") : t("generate")}</span>
            </button>
            {typeof balance === "number" ? (
              <WhenBilling>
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
        </form>
      </div>

      {vista && pdfBase64 ? (
        <PreAnalysisResult
          ref={resultRef}
          vista={vista}
          t={t}
          titleIdValue={titleIdValue}
          googleMap={googleMap}
          download={() => downloadPdf(pdfBase64, vista.fileName)}
          proposalHref={snapshotId ? `/app/prospect-proposals?from=${encodeURIComponent(snapshotId)}` : null}
          presentHref={snapshotId ? presentHref({ kind: "pre", id: snapshotId }) : null}
        />
      ) : (
        <PreAnalysisPreview />
      )}
    </div>
  );
}
