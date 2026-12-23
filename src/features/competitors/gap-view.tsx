import type { ReactNode } from "react";

import type { Translate } from "@/features/health/types";
import { DIFFICULTY_ATTR, difficultyBand, type CompetitorWithSite, type GapReading } from "@/features/competitors/gap";
import Link from "@/ui/app/link";

import { SearchGap, type GapSearchTexts } from "./gap-search";
import { BAND_KEY, BAND_CLASS, GapPanel } from "./gap-charts";
import { dateFormatter } from "@/platform/i18n/dates";

function texts(t: Translate, price: number, balance: number): GapSearchTexts {
  return {
    rotulo: t("gapPick"),
    botao: t("gapSearch"),
    searching: t("gapSearching"),
    custo: t("cost", { n: price }),
    saldo: t("balance", { balance }),
    topUp: t("topUp"),
    addCredits: t("addCredits"),
    feito: t("gapDone", { total: "{total}" }),
    repetido: t("repeated"),
    erroSaldo: t("gapErrBalance", { price: "{price}", balance: "{balance}" }),
    searchError: t("gapErrSearch"),
    erroVazio: t("gapErrEmpty"),
    unavailableError: t("gapErrUnavailable"),
    erroOutro: t("errOther"),
    connectionError: t("gapErrConnection"),
  };
}

const VISIBLE = 20;

function Table({ leitura, lidaEm, t, locale }: { leitura: GapReading; lidaEm: Date; t: Translate; locale: string }) {
  const integer = new Intl.NumberFormat(locale);
  const date = dateFormatter(locale, { dateStyle: "medium" }).format(lidaEm);
  const largest = Math.max(1, ...leitura.keywords.map((p) => p.volume ?? 0));
  const rest = leitura.keywords.length - VISIBLE;
  const header = (
    <thead>
      <tr>
        <th scope="col">{t("gapColKeyword")}</th>
        <th scope="col">{t("gapColVolume")}</th>
        <th scope="col">{t("gapColPosition")}</th>
        <th scope="col">{t("gapColDifficulty")}</th>
        <th scope="col">{t("gapColPage")}</th>
      </tr>
    </thead>
  );
  const row = (p: GapReading["keywords"][number]) => (
              <tr key={p.keyword}>
                <th scope="row" className="cc-c-name cc-gap-keyword">
                  {p.keyword}
                </th>
                <td data-label={t("gapColVolume")} className="oml-mono">
                  {p.volume === null ? (
                    <span className="cc-muted">—</span>
                  ) : (
                    <span className="cc-volume">
                      <span>{integer.format(p.volume)}</span>
                      <span className="cc-volume-rail" aria-hidden="true">
                        <i style={{ width: `${Math.max(2, (p.volume / largest) * 100)}%` }} />
                      </span>
                    </span>
                  )}
                </td>
                <td data-label={t("gapColPosition")} className="oml-mono">
                  {p.rank === null ? <span className="cc-muted">—</span> : <span className="oml-pin">{p.rank}</span>}
                </td>
                <td data-label={t("gapColDifficulty")}>
                  {p.difficulty === null ? (
                    <span className="cc-muted">—</span>
                  ) : (
                    <span className={`cc-difficulty ${BAND_CLASS[difficultyBand(p.difficulty)]}`}>
                      <span className="cc-dot" data-band={DIFFICULTY_ATTR[difficultyBand(p.difficulty)]} aria-hidden="true" />
                      <span className="oml-mono">{integer.format(Math.round(p.difficulty))}</span> {t(BAND_KEY[difficultyBand(p.difficulty)])}
                    </span>
                  )}
                </td>
                <td data-label={t("gapColPage")} className="cc-gap-url">
                  {p.url ? (
                    <a href={p.url} target="_blank" rel="noopener noreferrer nofollow">
                      {path(p.url)}
                    </a>
                  ) : (
                    <span className="cc-muted">—</span>
                  )}
                </td>
              </tr>);
  return (
    <div className="cc-gap-result">
      <div className="cc-gap-meta">
        <h3 id="cc-lacuna-vs" className="oml-h3 cc-gap-vs">{t("gapVs", { competitor: leitura.competitorDomain, you: leitura.yourDomain })}</h3>
        <p className="oml-s cc-gap-count">
          {t("gapCount", { n: leitura.keywords.length, total: leitura.total })} · {t("readAt", { date })}
        </p>
      </div>
      <GapPanel leitura={leitura} t={t} locale={locale} />
      <h4 className="cc-gap-subtitle">{t("gapTableTitle")}</h4>
      <div className="oml-t-scroll">
        <table className="oml-t oml-t-tabular oml-t-open oml-t-stack oml-t-stack-3 cc-table cc-gap-table" aria-labelledby="cc-lacuna-vs">
          {header}
          <tbody>
            {leitura.keywords.slice(0, VISIBLE).map(row)}
          </tbody>
        </table>
      </div>
      {rest > 0 ? (
        <details className="cc-gap-more">
          <summary>{t("gapShowMore", { n: rest })}</summary>
          <div className="oml-t-scroll">
            <table className="oml-t oml-t-tabular oml-t-open oml-t-stack oml-t-stack-3 cc-table cc-gap-table" aria-label={t("gapTableRest")}>
              {header}
              <tbody>{leitura.keywords.slice(VISIBLE).map(row)}</tbody>
            </table>
          </div>
        </details>
      ) : null}
      <p className="oml-s cc-gap-note">{t("gapRead")}</p>
    </div>
  );
}

function path(url: string): string {
  try {
    const u = new URL(url);
    if (u.pathname === "/") return u.hostname.replace(/^www\./, "");
    try {
      return decodeURIComponent(u.pathname);
    } catch {
      return u.pathname;
    }
  } catch {
    return url;
  }
}

export function KeywordGap({
  profileId,
  t,
  locale,
  available,
  preco,
  saldo,
  dominioVoce,
  options,
  ultima,
}: {
  profileId: string | null;
  t: Translate;
  locale: string;
  available: boolean;
  preco: number;
  saldo: number;
  dominioVoce: string | null;
  options: CompetitorWithSite[];
  ultima: { lidaEm: Date; leitura: GapReading } | null;
}) {
  let body: ReactNode = null;
  if (!available) {
    body = null;
  } else if (!dominioVoce) {
    body = (
      <div className="cc-gap-notice">
        <p className="oml-s">{t("gapNoSite")}</p>
        <Link className="oml-btn2 oml-sm" href="/app/profile">
          {t("missingAction")}
        </Link>
      </div>
    );
  } else if (options.length === 0) {
    body = <p className="oml-s">{t("gapNoCompetitor")}</p>;
  } else if (profileId) {
    const initial = ultima ? (options.find((o) => o.dominio === ultima.leitura.competitorDomain)?.placeId ?? null) : null;
    body = (
      <SearchGap
        profileId={profileId}
        t={texts(t, preco, saldo)}
        initial={initial}
        lowBalance={saldo < preco}
        options={options.map((o) => ({ placeId: o.placeId, rotulo: t("gapOption", { n: o.posicao, name: o.nome, domain: o.dominio }) }))}
      />
    );
  }
  return (
    <section className="oml-card cc-gap" aria-labelledby="cc-lacuna-titulo">
      <div className="cc-gap-head">
        <h2 id="cc-lacuna-titulo" className="oml-h2 cc-gap-title">
          {t("gapTitle")}
        </h2>
        <p className="oml-s cc-gap-lede">{dominioVoce ? t("gapLede", { you: dominioVoce }) : t("gapLedeNoSite")}</p>
      </div>
      {body}
      {ultima ? <Table leitura={ultima.leitura} lidaEm={ultima.lidaEm} t={t} locale={locale} /> : null}
    </section>
  );
}
