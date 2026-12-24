import type { ReactNode } from "react";

import type { RelatedKeywords, SearchMarket, SearchTerm } from "@/features/keywords/types";

import { fill, type KeywordTexts } from "./copy";
import { KeywordList } from "./list";
import { MoreKeywords, type MoreFailure } from "./more-form";
import { SearchForm, type CountryChoice } from "./search-form";

const ORIGIN_ATTR: Record<"cidade" | "pais", string> = { cidade: "city", pais: "country" };
const NOTES: Record<SearchMarket, readonly string[]> = {
  local: ["note1", "note2", "note3", "note4", "note5", "note6"],
  online: ["note1", "noteOnline", "noteIntent", "note4", "note5", "note6"],
};

type Failure = "limite" | "provedor" | "local" | "saldo" | "vazio";
const FAILURE_TEXT: Record<Failure, string> = { limite: "errorLimit", provedor: "errorProvider", local: "errorCountry", saldo: "errorBalance", vazio: "errorEmpty" };

export type MoreOffer = { related: RelatedKeywords | null; failure: MoreFailure | null; credits: number; action: (form: FormData) => Promise<void> };

export function KeywordsScreen({
  market = "local",
  cidade,
  country = "BR",
  countries = [],
  starters = [],
  service,
  synonyms,
  neighborhoods,
  termos,
  texts: t,
  locale,
  origem = "cidade",
  falha = null,
  credits = 0,
  balance = 0,
  waiting = false,
  action,
  more,
  save,
  businessId,
}: {
  market?: SearchMarket;
  cidade: string | null;
  country?: string;
  countries?: readonly CountryChoice[];
  starters?: readonly string[];
  service: string;
  synonyms: string;
  neighborhoods: string;
  termos: readonly SearchTerm[] | null;
  texts: KeywordTexts;
  locale: string;
  origem?: "cidade" | "pais";
  falha?: Failure | null;
  credits?: number;
  balance?: number;
  waiting?: boolean;
  action?: (form: FormData) => Promise<void>;
  more?: MoreOffer;
  save?: ReactNode;
  businessId: string | null;
}) {
  const online = market === "online";
  const place = (online ? countries.find((choice) => choice.id === country)?.name : cidade) ?? country;
  const source = online ? fill(t.realOnline, { country: place }) : origem === "pais" ? t.realCountry : t.realCity;
  const values = { market, cidade, country, service, synonyms, neighborhoods };

  return (
    <div className="keywords">
      <SearchForm key={JSON.stringify(values)} values={values} countries={countries} starters={starters} credits={credits} balance={balance} texts={t} locale={locale} action={action} businessId={businessId} />

      {waiting ? (
        <p className="oml-notice" data-keywords="waiting" role="status">
          {t.notRun}
        </p>
      ) : null}
      {falha ? (
        <p className="oml-notice" data-tone="bad" data-keywords="failed" role="alert">
          {t[FAILURE_TEXT[falha]]}
        </p>
      ) : termos ? (
        <div className="keywords-result" data-keywords="result" data-origin={ORIGIN_ATTR[origem]}>
          <KeywordList termos={termos} market={market} title={fill(t.resultTitle, { service: service.trim(), place })} place={place} source={source} canTrack={businessId !== null} t={t} locale={locale} more={more ? <MoreKeywords {...more} values={values} balance={balance} texts={t} locale={locale} businessId={businessId} /> : null} save={save} />
          <details className="oml-fold">
            <summary>{t.notesTitle}</summary>
            <ul className="oml-s pk-notes">
              {NOTES[market].map((k) => (
                <li key={k}>{t[k]}</li>
              ))}
            </ul>
          </details>
        </div>
      ) : null}
    </div>
  );
}
