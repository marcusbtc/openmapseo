import type { ReactNode } from "react";

import type { Translate } from "@/features/health/types";
import { DIFFICULTY_ATTR, difficultyBand, type CompetitorWithSite, type GapReading } from "@/features/competitors/gap";
import Link from "@/ui/app/link";

import { SearchGap, type GapSearchTexts } from "./gap-search";
import { BAND_KEY, BAND_CLASS, GapPanel } from "./gap-charts";
import { dateFormatter } from "@/platform/i18n/dates";
import { TableScroll } from "@/ui/app/table-scroll";

function texts(t: Translate, price: number, balance: number): GapSearchTexts {
  return {
    label: t("gapPick"),
    button: t("gapSearch"),
    searching: t("gapSearching"),
    cost: t("cost", { n: price }),
    balance: t("balance", { balance }),
    topUp: t("topUp"),
    addCredits: t("addCredits"),
    done: t("gapDone", { total: "{total}" }),
    repeated: t("repeated"),
    balanceError: t("gapErrBalance", { price: "{price}", balance: "{balance}" }),
    searchError: t("gapErrSearch"),
    emptyError: t("gapErrEmpty"),
    unavailableError: t("gapErrUnavailable"),
    otherError: t("errOther"),
    connectionError: t("gapErrConnection"),
  };
}

const VISIBLE = 20;

function Table({ reading, readAt, t, locale }: { reading: GapReading; readAt: Date; t: Translate; locale: string }) {
  const integer = new Intl.NumberFormat(locale);
  const date = dateFormatter(locale, { dateStyle: "medium" }).format(readAt);
  const largest = Math.max(1, ...reading.keywords.map((p) => p.volume ?? 0));
  const rest = reading.keywords.length - VISIBLE;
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
        <h3 id="cc-lacuna-vs" className="oml-h3 cc-gap-vs">{t("gapVs", { competitor: reading.competitorDomain, you: reading.yourDomain })}</h3>
        <p className="oml-s cc-gap-count">
          {t("gapCount", { n: reading.keywords.length, total: reading.total })} · {t("readAt", { date })}
        </p>
      </div>
      <GapPanel reading={reading} t={t} locale={locale} />
      <h4 className="cc-gap-subtitle">{t("gapTableTitle")}</h4>
      <TableScroll labelledBy="cc-lacuna-vs">
        <table className="oml-t oml-t-tabular oml-t-open oml-t-stack oml-t-stack-3 cc-table cc-gap-table" aria-labelledby="cc-lacuna-vs">
          {header}
          <tbody>
            {reading.keywords.slice(0, VISIBLE).map(row)}
          </tbody>
        </table>
      </TableScroll>
      {rest > 0 ? (
        <details className="oml-fold oml-fold-line">
          <summary>{t("gapShowMore", { n: rest })}</summary>
          <TableScroll label={t("gapTableRest")}>
            <table className="oml-t oml-t-tabular oml-t-open oml-t-stack oml-t-stack-3 cc-table cc-gap-table" aria-label={t("gapTableRest")}>
              {header}
              <tbody>{reading.keywords.slice(VISIBLE).map(row)}</tbody>
            </table>
          </TableScroll>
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
  price,
  balance,
  yourDomain,
  options,
  last,
}: {
  profileId: string | null;
  t: Translate;
  locale: string;
  available: boolean;
  price: number;
  balance: number;
  yourDomain: string | null;
  options: CompetitorWithSite[];
  last: { readAt: Date; reading: GapReading } | null;
}) {
  let body: ReactNode = null;
  if (!available) {
    body = null;
  } else if (!yourDomain) {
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
    const initial = last ? (options.find((o) => o.domain === last.reading.competitorDomain)?.placeId ?? null) : null;
    body = (
      <SearchGap
        profileId={profileId}
        t={texts(t, price, balance)}
        initial={initial}
        lowBalance={balance < price}
        options={options.map((o) => ({ placeId: o.placeId, label: t("gapOption", { n: o.rank, name: o.name, domain: o.domain }) }))}
      />
    );
  }
  return (
    <section className="oml-card cc-gap" aria-labelledby="cc-lacuna-titulo">
      <div className="cc-gap-head">
        <h2 id="cc-lacuna-titulo" className="oml-h2 cc-gap-title">
          {t("gapTitle")}
        </h2>
        <p className="oml-s cc-gap-lede">{yourDomain ? t("gapLede", { you: yourDomain }) : t("gapLedeNoSite")}</p>
      </div>
      {body}
      {last ? <Table reading={last.reading} readAt={last.readAt} t={t} locale={locale} /> : null}
    </section>
  );
}
