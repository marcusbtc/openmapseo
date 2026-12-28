"use client";

import { MapPin, ShoppingBag } from "lucide-react";
import { useState, type ReactNode } from "react";

import { BUSINESS_PARAM } from "@/ui/app/business-address";
import Link from "@/ui/app/link";
import { ActionForm, PendingButton } from "@/ui/state/action-form";

import { fill, type KeywordTexts } from "./copy";
import { foldKey, SEARCH_MARKETS, type SearchMarket } from "./types";

const PROFILE = "/app/profile";

const CHOICES: Record<SearchMarket, { icon: typeof MapPin; name: string; hint: string }> = {
  local: { icon: MapPin, name: "marketLocal", hint: "marketLocalHint" },
  online: { icon: ShoppingBag, name: "marketOnline", hint: "marketOnlineHint" },
};

type SearchAction = (form: FormData) => Promise<void>;

function SearchFrame({ action, label, children }: { action: SearchAction | undefined; label: string; children: ReactNode }) {
  if (action) {
    return (
      <ActionForm keepTyped action={action} className="oml-card pk-form" aria-label={label}>
        {children}
      </ActionForm>
    );
  }
  return (
    <form method="get" action="/app/keywords" className="oml-card pk-form" aria-label={label}>
      {children}
    </form>
  );
}

export type SearchFormValues = { market: SearchMarket; city: string | null; country: string; service: string; synonyms: string; neighborhoods: string };

export type CountryChoice = { id: string; name: string };

function MarketChoice({ market, onChange, t }: { market: SearchMarket; onChange: (market: SearchMarket) => void; t: KeywordTexts }) {
  return (
    <fieldset className="pk-market">
      <legend className="oml-lb">{t.marketQuestion}</legend>
      <div className="pk-market-options">
        {SEARCH_MARKETS.map((option) => {
          const { icon: Icon, name, hint } = CHOICES[option];
          return (
            <label key={option} className="pk-market-option">
              <input type="radio" name="market" value={option} checked={market === option} onChange={() => onChange(option)} />
              <span className="oml-tile oml-choice oml-choice-row pk-market-card">
                <Icon size={20} aria-hidden="true" />
                <span className="pk-market-text">
                  <span className="pk-market-name">{t[name]}</span>
                  <span className="oml-hint">{t[hint]}</span>
                </span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function Starters({ words, picked, onPick, t }: { words: readonly string[]; picked: string; onPick: (word: string) => void; t: KeywordTexts }) {
  if (!words.length) return null;
  return (
    <div className="ks" role="group" aria-label={t.starterTitle}>
      <p className="oml-s ks-title">
        <strong>{t.starterTitle}</strong> <span className="oml-hint">{t.starterHint}</span>
      </p>
      <ul className="ks-list">
        {words.map((word) => (
          <li key={word}>
            <button type="button" className="ks-chip" aria-pressed={foldKey(word) === foldKey(picked)} onClick={() => onPick(word)} data-keywords-starter={word}>
              <span className="ks-word">{word}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function MoreOptions({ online, values, t }: { online: boolean; values: SearchFormValues; t: KeywordTexts }) {
  return (
    <details className="oml-fold" open={values.synonyms.trim() !== "" || undefined}>
      <summary>{online ? t.moreOptionsOnline : t.moreOptions}</summary>
      <div className="oml-g2 pk-fields">
        <label className="oml-lb">
          {t.synonyms}
          <input className="oml-in" name="synonyms" defaultValue={values.synonyms} placeholder={online ? t.synonymsPlaceholderOnline : t.synonymsPlaceholder} autoComplete="off" />
          <span className="oml-hint">{t.synonymsHint}</span>
        </label>
        {online ? null : (
          <label className="oml-lb">
            {t.neighborhoods}
            <input className="oml-in" name="neighborhoods" defaultValue={values.neighborhoods} placeholder={t.neighborhoodsPlaceholder} autoComplete="off" />
            <span className="oml-hint">{t.neighborhoodsHint}</span>
          </label>
        )}
      </div>
    </details>
  );
}

export function SearchForm({
  values,
  countries,
  starters,
  credits,
  balance,
  texts: t,
  locale,
  action,
  businessId,
}: {
  values: SearchFormValues;
  countries: readonly CountryChoice[];
  starters: readonly string[];
  credits: number;
  balance: number;
  texts: KeywordTexts;
  locale: string;
  action?: (form: FormData) => Promise<void>;
  businessId: string | null;
}) {
  const [market, setMarket] = useState<SearchMarket>(values.market);
  const [service, setService] = useState(values.service);
  const [country, setCountry] = useState(values.country);
  const online = market === "online";
  const blocked = !online && !values.city;

  return (
    <SearchFrame action={action} label={t.search}>
      {businessId ? <input type="hidden" name={BUSINESS_PARAM} value={businessId} /> : null}
      <MarketChoice market={market} onChange={setMarket} t={t} />
      {blocked ? (
        <div className="oml-soft pk-no-city" data-keywords="no-city">
          <p className="oml-p">{t.noCity}</p>
          <Link className="oml-btn2" href={PROFILE}>
            {t.openProfile}
          </Link>
        </div>
      ) : (
        <>
          <div className="pk-line">
            <label className="oml-lb pk-service">
              {online ? t.product : t.service}
              <input className="oml-in" name="service" value={service} onChange={(event) => setService(event.target.value)} placeholder={online ? t.productPlaceholder : t.servicePlaceholder} required autoComplete="off" />
            </label>
            {online ? (
              <label className="oml-lb pk-country">
                {t.country}
                <select className="oml-in" name="country" value={country} onChange={(event) => setCountry(event.target.value)}>
                  {countries.map((choice) => (
                    <option key={choice.id} value={choice.id}>
                      {choice.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <PendingButton className="oml-btn pk-submit" pendingLabel={t.searching}>
              {t.search}
            </PendingButton>
          </div>
          {online ? null : (
            <p className="oml-s pk-city">
              {t.cityLabel}: <strong>{values.city}</strong> ·{" "}
              <Link className="pk-link" href={PROFILE}>
                {t.cityEdit}
              </Link>
            </p>
          )}
          <Starters words={starters} picked={service} onPick={setService} t={t} />
          <MoreOptions online={online} values={values} t={t} />
          {credits > 0 ? (
            <p className="oml-s">
              {fill(t.cost, { credits })} · {fill(t.balance, { balance: new Intl.NumberFormat(locale).format(balance) })}
            </p>
          ) : null}
        </>
      )}
    </SearchFrame>
  );
}
