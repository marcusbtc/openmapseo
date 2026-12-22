"use client";

import { CheckCircle2, FileText, Play, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";

import { PURCHASE_PATH } from "@/features/billing/purchase";
import { WhenBilling } from "@/features/billing/when-billing";
import type { BusinessMatch } from "@/features/pre-analysis/business-search";
import type { Depth } from "@/features/pre-analysis/types";
import { presentHref } from "@/features/present/link";
import type { Vista } from "@/features/pre-analysis/view";

import { generatePreAnalysis, searchPreAnalysisBusinesses } from "./actions";
import { PreAnalysisResult } from "./result";

const OPTIONS: { id: Depth; titulo: "quick" | "full"; texto: "quickText" | "fullText" }[] = [
  { id: "rapida", titulo: "quick", texto: "quickText" },
  { id: "completa", titulo: "full", texto: "fullText" },
];

type Mode = "link" | "name";

export type SearchDefaults = { country: string; city: string; countries: readonly string[] };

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

export function PreAnalysisPanel({
  canPair = false,
  prices,
  searchPrice,
  searchDefaults,
  defaultPlaceId = null,
  balance,
}: {
  canPair?: boolean;
  prices: Record<Depth, number>;
  searchPrice: number;
  searchDefaults: SearchDefaults;
  defaultPlaceId?: string | null;
  balance?: number;
}) {
  const t = useTranslations("app.pre");
  const tc = useTranslations("app.leads");
  const tipId = useId();
  const errorId = useId();
  const searchTipId = useId();
  const titleIdValue = useId();
  const resultRef = useRef<HTMLElement>(null);
  const router = useRouter();
  const parameters = useSearchParams();
  const requestUrl = parameters.get("placeId");
  const [mode, setMode] = useState<Mode>("link");
  const [place, setPlace] = useState(requestUrl && /^[A-Za-z0-9_-]{8,200}$/.test(requestUrl) ? requestUrl : (defaultPlaceId ?? ""));
  const [name, setName] = useState("");
  const [city, setCity] = useState(searchDefaults.city);
  const [country, setCountry] = useState(searchDefaults.country);
  const [matches, setMatches] = useState<BusinessMatch[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [depth, setDepth] = useState<Depth>(parameters.get("depth") === "full" ? "completa" : "rapida");
  const [hidden, setHidden] = useState(false);
  const [vista, setVista] = useState<Vista | null>(null);
  const [pdfBase64, setPdfBase64] = useState<string | null>(null);
  const [snapshotId, setSnapshotId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [searching, startSearch] = useTransition();

  useEffect(() => {
    if (vista) resultRef.current?.focus();
  }, [vista, pdfBase64]);

  const target = mode === "link" ? place.trim() : (picked ?? "");

  function generate() {
    setError(null);
    start(async () => {
      const result = await generatePreAnalysis({ place: target, profundidade: depth, esconderPendencias: hidden }, crypto.randomUUID());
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

  function search() {
    setError(null);
    setNotice(null);
    startSearch(async () => {
      const result = await searchPreAnalysisBusinesses({ name, city, country }, crypto.randomUUID());
      if (!result.ok) {
        setError(result.mensagem);
        return;
      }
      setMatches(result.matches);
      setPicked(result.matches.length === 1 ? result.matches[0]!.id : null);
      setNotice(result.matches.length ? t("search.found", { n: result.matches.length, charged: result.charged }) : t("search.none"));
      if (result.charged > 0) router.refresh();
    });
  }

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
          ) : (
            <div className="cx-pre-analysis-column" data-pre-analysis-search="">
              <div className="cx-pre-analysis-field">
                <label className="oml-lb" htmlFor="pre-analise-name">
                  {t("search.name")}
                </label>
                <input id="pre-analise-name" className="oml-in" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} autoComplete="off" />
              </div>
              <div className="cx-pre-analysis-pair">
                <div className="cx-pre-analysis-field">
                  <label className="oml-lb" htmlFor="pre-analise-city">
                    {t("search.city")}
                  </label>
                  <input id="pre-analise-city" className="oml-in" value={city} onChange={(event) => setCity(event.target.value)} maxLength={80} autoComplete="address-level2" />
                </div>
                <div className="cx-pre-analysis-field">
                  <label className="oml-lb" htmlFor="pre-analise-country">
                    {t("search.country")}
                  </label>
                  <select id="pre-analise-country" className="oml-in" value={country} onChange={(event) => setCountry(event.target.value)}>
                    {searchDefaults.countries.map((id) => (
                      <option key={id} value={id}>
                        {tc(`countries.${id}`)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="oml-row">
                <button
                  type="button"
                  className="oml-btn2"
                  onClick={search}
                  disabled={searching || name.trim().length < 2 || city.trim() === ""}
                  aria-busy={searching}
                  aria-describedby={searchTipId}
                  data-pre-analysis-find=""
                >
                  {searching ? t("search.searching") : t("search.button", { n: searchPrice })}
                </button>
              </div>
              <p id={searchTipId} className="oml-hint">
                {t("search.hint", { n: searchPrice })}
              </p>
              {notice ? (
                <p className="oml-s" role="status">
                  {notice}
                </p>
              ) : null}
              {matches && matches.length ? (
                <fieldset className="cx-pre-analysis-fieldset">
                  <legend className="oml-lb">{t("search.pick")}</legend>
                  <div className="cx-pre-analysis-choice">
                    {matches.map((m) => (
                      <label key={m.id} className="cx-pre-analysis-option" data-pre-analysis-match="">
                        <input type="radio" name="match" value={m.id} checked={picked === m.id} onChange={() => setPicked(m.id)} />
                        <span className="oml-tile oml-choice">
                          <span className="cx-pre-analysis-option-name">{m.name}</span>
                          <span className="cx-pre-analysis-option-text">{[m.address, m.category, m.rating !== null ? t("search.rating", { rating: m.rating, n: m.reviewCount }) : null].filter(Boolean).join(" · ")}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              ) : null}
            </div>
          )}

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

        {canPair ? (
          <p className="oml-s">
            {t("pairText")} <Link href="/app/extension">{t("pairOpen")}</Link>
          </p>
        ) : null}
      </div>

      {vista && pdfBase64 ? (
        <PreAnalysisResult
          ref={resultRef}
          vista={vista}
          t={t}
          titleIdValue={titleIdValue}
          download={() => downloadPdf(pdfBase64, vista.fileName)}
          proposalHref={snapshotId ? `/app/prospect-proposals?from=${encodeURIComponent(snapshotId)}` : null}
          presentHref={snapshotId ? presentHref({ kind: "pre", id: snapshotId }) : null}
        />
      ) : (
        <aside className="oml-card cx-pre-analysis-preview" aria-label={t("previewTitle")}>
          <div className="cx-pre-analysis-preview-head">
            <span className="cx-pre-analysis-preview-icon" aria-hidden="true">
              <FileText size={20} strokeWidth={1.75} />
            </span>
            <h2 className="oml-h2">{t("previewTitle")}</h2>
            <p className="oml-s">{t("previewBody")}</p>
          </div>
          <div className="cx-pdf-specimen" aria-hidden="true">
            <div className="cx-pdf-specimen-head">
              <span className="cx-pdf-specimen-brand">
                <span className="cx-pdf-specimen-dot" />
                <span className="cx-pdf-specimen-bar--brand" />
              </span>
              <span className="cx-pdf-specimen-pill" />
            </div>
            <div className="cx-pdf-specimen-body">
              <div className="cx-pdf-specimen-hero">
                <svg className="cx-pdf-specimen-ring" viewBox="0 0 44 44" width="44" height="44">
                  <circle className="cx-pdf-specimen-ring-track" cx="22" cy="22" r="18" />
                  <circle className="cx-pdf-specimen-ring-fill" cx="22" cy="22" r="18" strokeDasharray="84 114" transform="rotate(-90 22 22)" />
                </svg>
                <div className="cx-pdf-specimen-title-stack">
                  <span className="cx-pdf-specimen-line cx-pdf-specimen-line--title" />
                  <span className="cx-pdf-specimen-line cx-pdf-specimen-line--sub" />
                </div>
              </div>
              <div className="cx-pdf-specimen-metrics">
                <span className="cx-pdf-specimen-metric">
                  <span className="cx-pdf-specimen-metric-bar" style={{ width: "82%" }} />
                </span>
                <span className="cx-pdf-specimen-metric">
                  <span className="cx-pdf-specimen-metric-bar" style={{ width: "64%" }} />
                </span>
                <span className="cx-pdf-specimen-metric">
                  <span className="cx-pdf-specimen-metric-bar" style={{ width: "90%" }} />
                </span>
              </div>
              <div className="cx-pdf-specimen-rows">
                <span className="cx-pdf-specimen-row">
                  <span className="cx-pdf-specimen-check cx-pdf-specimen-check--ok" />
                  <span className="cx-pdf-specimen-line cx-pdf-specimen-line--row-lg" />
                  <span className="cx-pdf-specimen-tag" />
                </span>
                <span className="cx-pdf-specimen-row">
                  <span className="cx-pdf-specimen-check cx-pdf-specimen-check--ok" />
                  <span className="cx-pdf-specimen-line cx-pdf-specimen-line--row-md" />
                  <span className="cx-pdf-specimen-tag" />
                </span>
                <span className="cx-pdf-specimen-row">
                  <span className="cx-pdf-specimen-check cx-pdf-specimen-check--warn" />
                  <span className="cx-pdf-specimen-line cx-pdf-specimen-line--row-sm" />
                  <span className="cx-pdf-specimen-tag cx-pdf-specimen-tag--warn" />
                </span>
              </div>
            </div>
          </div>
          <ul className="cx-pre-analysis-preview-list">
            {(["previewItem1", "previewItem2", "previewItem3"] as const).map((key) => (
              <li key={key}>
                <CheckCircle2 size={18} strokeWidth={1.8} aria-hidden="true" />
                <span>{t(key)}</span>
              </li>
            ))}
          </ul>
        </aside>
      )}
    </div>
  );
}
