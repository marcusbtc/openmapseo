import { CheckCircle2, FileText } from "lucide-react";
import { useTranslations } from "next-intl";

export function PreAnalysisPreview() {
  const t = useTranslations("app.pre");
  return (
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
  );
}
