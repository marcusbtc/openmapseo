import type { ReactNode } from "react";

import { BUSINESS_PARAM } from "@/features/businesses/address";
import type { SearchTerm } from "@/features/keywords/types";
import Link from "@/ui/app/link";

import { KeywordList } from "./list";
import { type KeywordTexts } from "./copy";
import { SearchButton } from "./submit";

const ORIGIN_ATTR: Record<"cidade" | "pais", string> = { cidade: "city", pais: "country" };
const PROFILE = "/app/profile";
const RATINGS = ["note1", "note2", "note3", "note4", "note5"] as const;

export function KeywordsScreen({
  cidade,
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
  save,
  businessId,
}: {
  cidade: string | null;
  service: string;
  synonyms: string;
  neighborhoods: string;
  termos: readonly SearchTerm[] | null;
  texts: KeywordTexts;
  locale: string;
  origem?: "cidade" | "pais";
  falha?: "limite" | "provedor" | "local" | "saldo" | "vazio" | null;
  credits?: number;
  balance?: number;
  waiting?: boolean;
  action?: (form: FormData) => Promise<void>;
  save?: ReactNode;
  businessId: string | null;
}) {
  if (!cidade) {
    return (
      <div className="keywords">
        <section className="oml-empty" data-keywords="no-city">
          <p className="oml-p">{t.noCity}</p>
          <Link className="oml-btn" href={PROFILE}>
            {t.openProfile}
          </Link>
        </section>
      </div>
    );
  }

  return (
    <div className="keywords">
      <form className="oml-card pk-form" {...(action ? { action } : { method: "get", action: "/app/keywords" })} aria-label={t.search}>
        {businessId ? <input type="hidden" name={BUSINESS_PARAM} value={businessId} /> : null}
        <div className="pk-line">
          <label className="oml-lb pk-service">
            {t.service}
            <input className="oml-in" name="service" defaultValue={service} placeholder={t.servicePlaceholder} required autoComplete="off" />
          </label>
          <SearchButton label={t.search} busy={t.searching} />
        </div>
        {credits > 0 ? (
          <p className="oml-s">
            {t.cost.replace("{credits}", String(credits))} · {t.balance.replace("{balance}", new Intl.NumberFormat(locale).format(balance))}
          </p>
        ) : null}
        <p className="oml-s pk-city">
          {t.cityLabel}: <strong>{cidade}</strong> ·{" "}
          <Link className="pk-link" href={PROFILE}>
            {t.cityEdit}
          </Link>
        </p>
        <details className="oml-fold" open={synonyms.trim() !== "" || undefined}>
          <summary>{t.moreOptions}</summary>
          <div className="oml-g2 pk-fields">
            <label className="oml-lb">
              {t.synonyms}
              <input className="oml-in" name="synonyms" defaultValue={synonyms} placeholder={t.synonymsPlaceholder} autoComplete="off" />
              <span className="oml-hint">{t.synonymsHint}</span>
            </label>
            <label className="oml-lb">
              {t.neighborhoods}
              <input className="oml-in" name="neighborhoods" defaultValue={neighborhoods} placeholder={t.neighborhoodsPlaceholder} autoComplete="off" />
              <span className="oml-hint">{t.neighborhoodsHint}</span>
            </label>
          </div>
        </details>
      </form>

      {waiting ? (
        <p className="oml-notice" data-keywords="waiting" role="status">
          {t.notRun}
        </p>
      ) : null}
      {falha ? (
        <p className="oml-notice" data-tone="bad" data-keywords="failed" role="alert">
          {falha === "limite" ? t.errorLimit : falha === "local" ? t.errorCountry : falha === "saldo" ? t.errorBalance : falha === "vazio" ? t.errorEmpty : t.errorProvider}
        </p>
      ) : termos ? (
        <div className="keywords-result" data-keywords="result" data-origin={ORIGIN_ATTR[origem]}>
          <KeywordList termos={termos} cidade={cidade} t={t} locale={locale} save={save} sampleText={<p className="oml-s pk-width">{origem === "pais" ? t.realCountry : t.realCity}</p>} />
          <details className="oml-fold">
            <summary>{t.notesTitle}</summary>
            <ul className="oml-s pk-notes">
              {RATINGS.map((k) => (
                <li key={k}>{t[k]}</li>
              ))}
            </ul>
          </details>
        </div>
      ) : null}
    </div>
  );
}
