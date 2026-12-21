"use client";

import { useLocale, useTranslations } from "next-intl";

import type { SearchSummary } from "@/features/leads/run";

import { formatDate } from "@/platform/i18n/dates";

import type { LeadsSearch } from "./use-leads-search";

export function LeadsHistory({ history: historico, leads, titleId: historyTitle }: { history: SearchSummary[]; leads: LeadsSearch; titleId: string }) {
  const t = useTranslations("app.leads");
  const locale = useLocale();
  const { pending, open } = leads;

  return (
    <section className="oml-card cx-leads-history" aria-labelledby={historyTitle}>
      <h2 id={historyTitle} className="oml-h3">
        {t("historyTitle")}
      </h2>
      <ul className="cx-leads-list">
        {historico.map((b) => (
          <li key={b.id}>
            <button type="button" className="oml-btn3 oml-wrap cx-leads-open" onClick={() => open(b)} disabled={pending}>
              {b.source === "extension" ? b.term || t("sourceExtension") : t("historyItem", { term: b.term, city: b.city })}
            </button>
            <span className="oml-hint">
              {b.source === "extension" ? `${t("sourceExtension")} · ${t("extensionMeta", { n: b.refunded })}` : t("historyMeta", { n: b.refunded, credits: b.cost })} ·{" "}
              {formatDate(b.createdAt, locale, { dateStyle: "medium", timeStyle: "short" })}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
