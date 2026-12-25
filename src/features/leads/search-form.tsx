"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useId } from "react";

import { PURCHASE_PATH } from "@/features/credits/purchase-path";
import { WhenBilling } from "@/features/credits/when-billing";
import { COUNTRIES } from "@/features/leads/maps";
import { LIMIT_MAX } from "@/features/leads/types";

import type { LeadsSearch, LeadsSetup } from "./use-leads-search";

export function LeadsSearchForm({ setup, leads, errorId }: { setup: LeadsSetup; leads: LeadsSearch; errorId: string }) {
  const t = useTranslations("app.leads");
  const limitErrorId = useId();
  const { custo, enabled, defaults } = setup;
  const { term, setTerm, city, setCity, country, setCountry, limitText, setLimitText, limitOk, balance, error, pending, search } = leads;
  const withoutBalance = balance < custo;
  const canSearch = enabled && !withoutBalance && !pending && limitOk && term.trim() !== "" && city.trim() !== "";

  return (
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
            step={1}
            value={limitText}
            onChange={(e) => setLimitText(e.target.value)}
            aria-invalid={limitOk ? undefined : true}
            aria-describedby={limitOk ? undefined : limitErrorId}
          />
          {!limitOk ? (
            <p id={limitErrorId} className="oml-bad cx-leads-inline-error" role="alert">
              {t("limitInvalid", { max: LIMIT_MAX })}
            </p>
          ) : null}
        </div>
      </div>
      <div className="oml-row cx-leads-actions">
        <button type="submit" className="oml-btn" disabled={!canSearch} aria-busy={pending} aria-describedby={error ? errorId : undefined}>
          {pending ? null : <Search size={14} strokeWidth={2} aria-hidden="true" />}
          <span>{pending ? t("searching") : t("search")}</span>
        </button>
        <WhenBilling uses="data">
          <p className="oml-s cx-leads-cost" aria-live="polite">
            {t("cost", { n: custo })} · {t("balance", { n: balance })}
          </p>
        </WhenBilling>
      </div>
      {!enabled ? (
        <p className="oml-notice" data-tone="warn" role="note">
          {t("notSetUp")}
        </p>
      ) : withoutBalance ? (
        <p className="oml-notice" data-tone="warn" role="status">
          {t("lowBalance", { n: custo, balance: balance })}{" "}
          <Link className="cx-leads-low-link" href={PURCHASE_PATH}>
            {t("addCredits")}
          </Link>
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="oml-notice" data-tone="bad" role="alert">
          {t(`errors.${error}`, { n: custo, balance: balance })}
        </p>
      ) : null}
    </form>
  );
}
