"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";

import { paraCsv } from "@/features/leads/csv";
import type { LeadSource, OpenedList, SearchSummary } from "@/features/leads/run";
import type { SearchResponse } from "@/features/leads/flow";
import type { LeadDefaults } from "@/features/leads/defaults";
import { COUNTRIES } from "@/features/leads/maps";
import { LIMIT_MAX, type LeadBusiness } from "@/features/leads/types";

import { openSearchAction, searchLeadsAction } from "./actions";
import { formatDate } from "@/platform/i18n/dates";

type AppError = Extract<SearchResponse, { ok: false }>["erro"] | "nao_achou";

function downloadCsv(items: readonly LeadBusiness[], name: string) {
  const url = URL.createObjectURL(new Blob([paraCsv(items)], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

type ListLabel = { term: string; city: string; source: LeadSource };

function fileName(term: string, city: string): string {
  const base = `${term} ${city}`
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `leads-${base || "busca"}.csv`;
}

export function LeadsPanel({
  initialBalance,
  history: historico,
  custo,
  enabled,
  defaults,
  initialList,
}: {
  initialBalance: number;
  history: SearchSummary[];
  custo: number;
  enabled: boolean;
  defaults: LeadDefaults;
  initialList: OpenedList | null;
}) {
  const t = useTranslations("app.leads");
  const locale = useLocale();
  const router = useRouter();
  const resultTitle = useId();
  const historyTitle = useId();
  const errorId = useId();
  const resultRef = useRef<HTMLElement>(null);
  const [term, setTerm] = useState("");
  const [city, setCity] = useState(defaults.city);
  const [country, setCountry] = useState(defaults.country);
  const [limitText, setLimitText] = useState("100");
  const limit = Math.trunc(Number(limitText));
  const limitOk = Number.isInteger(limit) && limit >= 1 && limit <= LIMIT_MAX;
  const [balance, setBalance] = useState(initialBalance);
  const [items, setItems] = useState<LeadBusiness[] | null>(initialList?.items ?? null);
  const [label, setLabel] = useState<ListLabel>(initialList ? { term: initialList.term, city: initialList.city, source: initialList.source } : { term: "", city: "", source: "search" });
  const [charged, setCharged] = useState<number | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [pending, start] = useTransition();
  const withoutBalance = balance < custo;

  function show(list: LeadBusiness[], de: ListLabel) {
    setItems(list);
    setLabel(de);
    requestAnimationFrame(() => resultRef.current?.focus());
  }

  function search() {
    setError(null);
    setCharged(null);
    const de: ListLabel = { term: term.trim(), city: city.trim(), source: "search" };
    start(async () => {
      const r = await searchLeadsAction({ term: de.term, city: de.city, country, limite: limit, chave: crypto.randomUUID() });
      if (!r.ok) {
        setError(r.erro);
        if (typeof r.saldo === "number") setBalance(r.saldo);
        return;
      }
      if (r.saldo !== null) setBalance(r.saldo);
      setCharged(r.custo);
      show(r.items, de);
      if (r.custo > 0) router.refresh();
    });
  }

  function open(searchQuery: SearchSummary) {
    setError(null);
    setCharged(null);
    start(async () => {
      const list = await openSearchAction(searchQuery.id);
      if (!list || list.length === 0) {
        setError("nao_achou");
        return;
      }
      show(list, { term: searchQuery.term, city: searchQuery.city, source: searchQuery.source });
    });
  }

  const canSearch = enabled && !withoutBalance && !pending && limitOk && term.trim() !== "" && city.trim() !== "";

  return (
    <div className="cx-leads">
      <div className="cx-leads-top">
        <form
          className="oml-card cx-leads-form"
          aria-label={t("search")}
          onSubmit={(e) => {
            e.preventDefault();
            if (canSearch) search();
          }}
        >
          <div className="cx-leads-fields">
            <div className="cx-leads-field cx-leads-field--term">
              <label className="oml-lb" htmlFor="leads-termo">
                {t("term")}
              </label>
              <input
                id="leads-termo"
                className="oml-in"
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                maxLength={80}
                placeholder={t("termPlaceholder")}
                autoComplete="off"
                required
              />
            </div>
            <div className="cx-leads-field">
              <label className="oml-lb" htmlFor="leads-cidade">
                {t("city")}
              </label>
              <input
                id="leads-cidade"
                className="oml-in"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                maxLength={60}
                placeholder={defaults.city || t("cityPlaceholder")}
                autoComplete="address-level2"
                required
              />
            </div>
            <div className="cx-leads-field">
              <label className="oml-lb" htmlFor="leads-pais">
                {t("country")}
              </label>
              <select id="leads-pais" className="oml-in" value={country} onChange={(e) => setCountry(e.target.value)}>
                {COUNTRIES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {t(`countries.${p.id}`)}
                  </option>
                ))}
              </select>
            </div>
            <div className="cx-leads-field">
              <label className="oml-lb" htmlFor="leads-limite">
                {t("limit")}
              </label>
              <input
                id="leads-limite"
                className="oml-in"
                type="number"
                inputMode="numeric"
                min={1}
                max={LIMIT_MAX}
                value={limitText}
                onChange={(e) => setLimitText(e.target.value)}
                aria-invalid={limitOk ? undefined : true}
              />
            </div>
          </div>
          <div className="oml-row cx-leads-actions">
            <button type="submit" className="oml-btn" disabled={!canSearch} aria-busy={pending} aria-describedby={error ? errorId : undefined}>
              {pending ? t("searching") : t("search")}
            </button>
            <p className="oml-s cx-leads-cost" aria-live="polite">
              {t("cost", { n: custo })} · {t("balance", { n: balance })}
            </p>
          </div>
          {!enabled ? (
            <p className="oml-notice" data-tone="warn" role="note">
              {t("notSetUp")}
            </p>
          ) : withoutBalance ? (
            <p className="oml-notice" data-tone="warn" role="status">
              {t("lowBalance", { n: custo, balance: balance })}
            </p>
          ) : null}
          {error ? (
            <p id={errorId} className="oml-notice" data-tone="bad" role="alert">
              {t(`errors.${error}`, { n: custo, balance: balance })}
            </p>
          ) : null}
        </form>

        {historico.length > 0 ? (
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
        ) : null}
      </div>

      {items ? (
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
      ) : null}
    </div>
  );
}
