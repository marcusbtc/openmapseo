import { ExternalLink, PlusCircle } from "lucide-react";
import type { getTranslations } from "next-intl/server";

import type { CitationsState } from "@/features/citations/store";
import { CardTop } from "@/features/reports/parts";

type CitationTexts = Awaited<ReturnType<typeof getTranslations<"app.citations">>>;
type Checks = CitationsState["checks"];

export function MissingDirectories({ missing, t }: { missing: Checks[number]["result"]["missing"]; t: CitationTexts }) {
  if (missing.length === 0) return null;
  return (
    <section className="oml-card" aria-labelledby="cit-faltando">
      <CardTop id="cit-faltando" titulo={t("missingTitle")} nivel={2} icon={<PlusCircle size={15} strokeWidth={1.85} />}>
        <span className="oml-s">{t("missingCount", { n: missing.length })}</span>
      </CardTop>
      <p className="oml-s">{t("missingText")}</p>
      <ul className="cit-missing">
        {missing.map((f) => (
          <li key={f.directory}>
            <a href={f.signupUrl} target="_blank" rel="noopener noreferrer nofollow" aria-label={t("openSignup", { name: f.name })}>
              <span>{f.name}</span>
              <ExternalLink size={14} strokeWidth={1.75} className="cit-ext-icon" aria-hidden="true" />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function CheckHistory({ checks, t, format }: { checks: Checks; t: CitationTexts; format: (date: Date) => string }) {
  if (checks.length <= 1) return null;
  return (
    <details className="oml-fold oml-fold-box">
      <summary>{t("historyTitle")}</summary>
      <ul className="cit-history">
        {checks.map((v) => (
          <li key={v.feitaEm.toISOString()} className="oml-li oml-sp">
            <span>{format(v.feitaEm)}</span>
            <span className="oml-s">
              {t("historyLine", {
                found: v.result.citations.length,
                total: v.result.totalDirectories,
                consistency: v.result.consistency ?? 0,
              })}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
