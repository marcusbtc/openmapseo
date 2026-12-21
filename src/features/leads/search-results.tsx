"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

import type { LeadBusiness } from "@/features/leads/types";

import { downloadCsv, fileName } from "./csv-download";
import type { LeadsSearch } from "./use-leads-search";

export function LeadsResults({ items, leads, titleId: resultTitle }: { items: LeadBusiness[]; leads: LeadsSearch; titleId: string }) {
  const t = useTranslations("app.leads");
  const locale = useLocale();
  const { resultRef, label, charged } = leads;

  return (
    <section className="oml-card cx-leads-result" aria-labelledby={resultTitle} ref={resultRef} tabIndex={-1}>
      <div className="oml-row cx-leads-result-header">
        <div className="oml-col">
          <h2 id={resultTitle} className="oml-h2">
            {label.source === "extension" ? label.term || t("sourceExtension") : t("resultTitle", { term: label.term, city: label.city })}
          </h2>
          {label.source === "extension" ? <span className="oml-tag cx-leads-source">{t("sourceExtension")}</span> : null}
          <p className="oml-s" role="status">
            {items.length === 0 ? t("none") : t("count", { n: items.length })}
            {charged !== null ? ` · ${charged > 0 ? t("charged", { n: charged }) : t("notCharged")}` : ""}
          </p>
        </div>
        {items.length > 0 ? (
          <button type="button" className="oml-btn2" onClick={() => downloadCsv(items, fileName(label.term, label.city))}>
            {t("csv")}
          </button>
        ) : null}
      </div>
      {items.length > 0 ? (
        <div className="oml-t-scroll">
          <table className="oml-t oml-t-min-l cx-leads-table">
            <caption className="cx-only-reader">{t("tableCaption")}</caption>
            <thead>
              <tr>
                <th scope="col">{t("colName")}</th>
                <th scope="col">{t("colRating")}</th>
                <th scope="col">{t("colContact")}</th>
                <th scope="col">{t("colClaimed")}</th>
                <th scope="col">
                  <span className="cx-only-reader">{t("colActions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((n) => (
                <tr key={n.id}>
                  <td>
                    <a className="cx-leads-name" href={n.mapsLink} target="_blank" rel="noopener noreferrer">
                      {n.name}
                    </a>
                    <span className="oml-hint cx-leads-detail">{[n.category, n.address].filter(Boolean).join(" · ")}</span>
                  </td>
                  <td className="cx-leads-rating">
                    {n.rating === null ? (
                      <span className="oml-hint cx-leads-detail">{t("noRating")}</span>
                    ) : (
                      <>
                        {n.rating.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
                        <span className="oml-hint cx-leads-detail"> {t("reviews", { n: n.reviewCount })}</span>
                      </>
                    )}
                  </td>
                  <td>
                    {n.phone ? <span className="cx-leads-contact">{n.phone}</span> : null}
                    {n.site ? (
                      <a className="cx-leads-contact oml-hint cx-leads-detail" href={n.site} target="_blank" rel="noopener noreferrer nofollow">
                        {n.site.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "")}
                      </a>
                    ) : (
                      <span className="oml-hint cx-leads-detail">{t("noSite")}</span>
                    )}
                  </td>
                  <td>
                    {n.claimed === null ? (
                      <span className="oml-hint cx-leads-detail">—</span>
                    ) : n.claimed ? (
                      <span className="oml-tag">{t("claimed")}</span>
                    ) : (
                      <span className="oml-tag" data-tone="warn">{t("unclaimed")}</span>
                    )}
                  </td>
                  <td>
                    {n.placeId ? (
                      <Link className="oml-btn3 oml-sm" href={`/app/pre-analysis?placeId=${encodeURIComponent(n.placeId)}`}>
                        {t("preAnalysis")}
                        <span className="cx-only-reader"> {n.name}</span>
                      </Link>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
