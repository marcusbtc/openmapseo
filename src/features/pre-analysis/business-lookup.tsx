"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useTranslations } from "next-intl";

import { useStart } from "@/features/businesses/use-start";
import type { BusinessMatch } from "@/features/pre-analysis/business-search";
import { useWork } from "@/ui/state/use-work";

import { searchPreAnalysisBusinesses } from "./actions";
import type { CountryOption } from "./countries";
import { CountryField } from "./country-field";

export type SearchDefaults = { country: string; city: string; countries: readonly CountryOption[] };

export function useBusinessLookup(searchDefaults: SearchDefaults, setError: (message: string | null) => void) {
  const t = useTranslations("app.pre");
  const router = useRouter();
  const [name, setName] = useState("");
  const [city, setCity] = useStart(searchDefaults.city);
  const [country, setCountry] = useStart(searchDefaults.country);
  const [matches, setMatches] = useState<BusinessMatch[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [searching, startSearch] = useWork();

  function changeCountry(next: string) {
    if (next === country) return;
    setCountry(next);
    setMatches(null);
    setPicked(null);
    setNotice(null);
  }

  function search() {
    setError(null);
    setNotice(null);
    startSearch(async () => {
      const result = await searchPreAnalysisBusinesses({ name, city, country }, crypto.randomUUID());
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setMatches(result.matches);
      setPicked(result.matches.length === 1 ? result.matches[0]!.id : null);
      setNotice(result.matches.length ? t("search.found", { n: result.matches.length, charged: result.charged }) : t("search.none"));
      if (result.charged > 0) router.refresh();
    });
  }

  return { name, setName, city, setCity, country, changeCountry, matches, picked, setPicked, notice, searching, search };
}

export function BusinessLookupFields({ lookup, countries, searchPrice, searchTipId }: { lookup: ReturnType<typeof useBusinessLookup>; countries: readonly CountryOption[]; searchPrice: number; searchTipId: string }) {
  const t = useTranslations("app.pre");
  const { name, setName, city, setCity, country, changeCountry, matches, picked, setPicked, notice, searching, search } = lookup;
  return (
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
          <CountryField id="pre-analise-country" countries={countries} value={country} onChange={changeCountry} />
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
  );
}
