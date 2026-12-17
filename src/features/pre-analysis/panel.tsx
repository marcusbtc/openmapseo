"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";

import type { Depth } from "@/features/pre-analysis/types";
import type { Vista } from "@/features/pre-analysis/view";

import { generatePreAnalysis } from "./actions";
import { PreAnalysisResult } from "./result";

const OPTIONS: { id: Depth; titulo: "quick" | "full"; texto: "quickText" | "fullText" }[] = [
  { id: "rapida", titulo: "quick", texto: "quickText" },
  { id: "completa", titulo: "full", texto: "fullText" },
];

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

export function PreAnalysisPanel({ canPair = false, prices, defaultPlaceId = null }: { canPair?: boolean; prices: Record<Depth, number>; defaultPlaceId?: string | null }) {
  const t = useTranslations("app.pre");
  const tipId = useId();
  const errorId = useId();
  const titleIdValue = useId();
  const resultRef = useRef<HTMLElement>(null);
  const router = useRouter();
  const parameters = useSearchParams();
  const requestUrl = parameters.get("placeId");
  const [placeId, setPlaceId] = useState(requestUrl && /^[A-Za-z0-9_-]{8,200}$/.test(requestUrl) ? requestUrl : (defaultPlaceId ?? ""));
  const [depth, setDepth] = useState<Depth>(parameters.get("depth") === "full" ? "completa" : "rapida");
  const [hidden, setHidden] = useState(false);
  const [vista, setVista] = useState<Vista | null>(null);
  const [pdfBase64, setPdfBase64] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (vista) resultRef.current?.focus();
  }, [vista, pdfBase64]);

  function generate() {
    setError(null);
    start(async () => {
      const result = await generatePreAnalysis(
        {
          placeId,
          profundidade: depth,
          esconderPendencias: hidden,
        },
        crypto.randomUUID(),
      );
      if (!result.ok) {
        setVista(null);
        setPdfBase64(null);
        setError(result.mensagem);
        return;
      }
      setVista(result.vista);
      setPdfBase64(result.pdfBase64);
      if (!result.vista.sampleNotice) router.refresh();
    });
  }

  const hasResult = Boolean(vista && pdfBase64);

  return (
    <div className="cx-pre-analysis" data-result={hasResult ? "" : undefined}>
      <div className="cx-pre-analysis-column">
        <form
          className="oml-card"
          aria-label={t("generate")}
          onSubmit={(event) => {
            event.preventDefault();
            generate();
          }}
        >
          <div className="cx-pre-analysis-field">
            <label className="oml-lb" htmlFor="pre-analise-place">
              {t("place")}
            </label>
            <input
              id="pre-analise-place"
              className="oml-in"
              name="placeId"
              value={placeId}
              onChange={(event) => setPlaceId(event.target.value)}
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

          <fieldset className="cx-pre-analysis-fieldset">
            <legend className="oml-lb">{t("type")}</legend>
            <div className="cx-pre-analysis-choice">
              {OPTIONS.map((option) => (
                <label key={option.id} className="cx-pre-analysis-option">
                  <input
                    type="radio"
                    name="profundidade"
                    value={option.id}
                    checked={depth === option.id}
                    onChange={() => setDepth(option.id)}
                  />
                  <span className="oml-tile oml-choice">
                    <span className="cx-pre-analysis-option-top">
                      <span className="cx-pre-analysis-option-name">{t(option.titulo)}</span>
                      <span className="cx-pre-analysis-price">{t("credits", { n: prices[option.id] })}</span>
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

          <div className="oml-row">
            <button
              type="submit"
              className={hasResult ? "oml-btn2" : "oml-btn"}
              disabled={pending || placeId.trim() === ""}
              aria-busy={pending}
            >
              {pending ? t("generating") : t("generate")}
            </button>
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

      {vista && pdfBase64 ? <PreAnalysisResult ref={resultRef} vista={vista} t={t} titleIdValue={titleIdValue} download={() => downloadPdf(pdfBase64, vista.fileName)} /> : null}
    </div>
  );
}
