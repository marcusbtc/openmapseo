"use client";

import { useMemo, useState, type ReactNode } from "react";

import { startGridHref, trackRankHref } from "@/features/keywords/grid";
import type { SearchIntent } from "@/features/keywords/intent";
import { termKey, type AdCompetition, type SearchMarket, type TrendDirection, type YearTrend, type SearchTerm } from "@/features/keywords/types";
import Link from "@/ui/app/link";

import { fill, type KeywordTexts } from "./copy";

type Filter = "todas" | "related" | "grade" | "volume" | "buy" | "compare" | "learn";
type Order = "volume" | "rising" | "cpc" | "az";

const FILTERS: Record<SearchMarket, readonly Filter[]> = {
  local: ["todas", "grade", "volume"],
  online: ["todas", "buy", "compare", "learn", "volume"],
};
const PAGE_ROWS = 100;
const FILTER_ATTR: Record<Filter, string> = { todas: "all", related: "related", grade: "grid", volume: "volume", buy: "buy", compare: "compare", learn: "learn" };
const KEY_FILTER: Record<Filter, string> = { todas: "filterAll", related: "filterRelated", grade: "filterGrid", volume: "filterVolume", buy: "intentBuy", compare: "intentCompare", learn: "intentLearn" };
const ORDERS: readonly Order[] = ["volume", "rising", "cpc", "az"];
const KEY_ORDER: Record<Order, string> = { volume: "sortVolume", rising: "sortRising", cpc: "sortCpc", az: "sortAz" };
const KEY_LENGTH: Record<AdCompetition, string> = { baixa: "compLow", media: "compMedium", alta: "compHigh", sem_dado: "compNone" };
const COMPETITION_TONE: Record<AdCompetition, string | undefined> = { baixa: "ok", media: "warn", alta: "bad", sem_dado: undefined };
const KEY_INTENT: Record<SearchIntent, string> = { buy: "intentBuy", compare: "intentCompare", learn: "intentLearn", broad: "intentBroad" };
const TREND_KEY: Record<TrendDirection, string> = { sobe: "trendUp", cai: "trendDown", estavel: "trendFlat" };

function lineCoords(months: readonly number[]): Array<[number, number]> {
  const maximo = Math.max(...months, 1);
  return months.map((m, i) => [i * 8, Math.round(25 - (m / maximo) * 22)]);
}

function Trend({ tendencia, t, locale, nf }: { tendencia: YearTrend; t: KeywordTexts; locale: string; nf: Intl.NumberFormat }) {
  if (tendencia.tipo === "sem_tendencia" || tendencia.meses.every((m) => m === 0)) return <span className="keywords-muted">{t.trendNone}</span>;
  const label = t[TREND_KEY[tendencia.heading]];
  const pct = tendencia.variationPct;
  const mes = new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2025, tendencia.peakMonth - 1, 1)));
  const change = pct === null || tendencia.heading === "estavel" ? "" : ` ${fill(t.trendChange, { pct: `${pct > 0 ? "+" : ""}${pct.toLocaleString(locale)}` })}`;
  const coords = lineCoords(tendencia.meses);
  return (
    <span className="keywords-trend" data-heading={tendencia.heading}>
      <svg viewBox="-2 0 92 28" width="90" height="28" role="img" aria-label={`${label}. ${tendencia.meses.join(", ")}`}>
        <polyline points={coords.map(([x, y]) => `${x},${y}`).join(" ")} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
        {coords.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r="2" className="keywords-trend-dot">
            <title>{nf.format(tendencia.meses[i])}</title>
          </circle>
        ))}
      </svg>
      <span className="keywords-trend-text">
        <span>
          {label}
          {change}
        </span>
        <small>{fill(t.trendPeak, { month: mes })}</small>
      </span>
    </span>
  );
}

const volumeOf = (term: SearchTerm) => (term.volume.tipo === "numero" ? term.volume.valor : null);
const growthOf = (term: SearchTerm) => (term.tendencia.tipo === "serie" ? (term.tendencia.variationPct ?? 0) : Number.NEGATIVE_INFINITY);
const rises = (term: SearchTerm) => term.tendencia.tipo === "serie" && term.tendencia.heading === "sobe";

function matches(term: SearchTerm, filter: Filter): boolean {
  if (filter === "todas") return true;
  if (filter === "related") return term.origem === "related";
  if (filter === "grade") return term.boaParaGrade;
  if (filter === "volume") return volumeOf(term) !== null;
  return term.intent === filter;
}

function ordered(terms: readonly SearchTerm[], order: Order, locale: string): readonly SearchTerm[] {
  if (order === "az") return [...terms].sort((a, b) => a.texto.localeCompare(b.texto, locale));
  if (order === "rising") return [...terms].sort((a, b) => growthOf(b) - growthOf(a) || (volumeOf(b) ?? -1) - (volumeOf(a) ?? -1));
  if (order === "cpc") return [...terms].sort((a, b) => (b.cpc ?? -1) - (a.cpc ?? -1));
  return terms;
}

function Summary({ termos, market, t, nf }: { termos: readonly SearchTerm[]; market: SearchMarket; t: KeywordTexts; nf: Intl.NumberFormat }) {
  const top = termos.find((term) => volumeOf(term) !== null);
  const count = (filter: Filter) => termos.filter((term) => matches(term, filter)).length;
  const online = market === "online";
  const tiles = [
    { label: t.statTop, value: top ? nf.format(volumeOf(top) ?? 0) : "0", note: top ? top.texto : t.volumeLow },
    { label: t.statVolume, value: nf.format(count("volume")), note: fill(t.statVolumeNote, { total: termos.length }) },
    online ? { label: t.intentBuy, value: nf.format(count("buy")), note: t.statBuyNote } : { label: t.filterGrid, value: nf.format(count("grade")), note: t.statGridNote },
    { label: t.statRising, value: nf.format(termos.filter(rises).length), note: t.statRisingNote },
  ];
  return (
    <div className="oml-g4 keywords-stats" data-keywords-summary="">
      {tiles.map((tile) => (
        <div className="oml-tile" key={tile.label}>
          <span className="oml-s">{tile.label}</span>
          <span className="oml-num">{tile.value}</span>
          <span className="oml-s keywords-stat-note">{tile.note}</span>
        </div>
      ))}
    </div>
  );
}

function RowAction({ term, market, canTrack, t }: { term: SearchTerm; market: SearchMarket; canTrack: boolean; t: KeywordTexts }) {
  if (market === "online" && !canTrack) return null;
  const online = market === "online";
  return (
    <td className="keywords-c-action">
      <Link className="pk-link keywords-grid-link" href={online ? trackRankHref({ keyword: term.texto }) : startGridHref({ palavra: term.texto })} data-keywords-grid={online ? undefined : ""} data-keywords-rank={online ? "" : undefined}>
        {online ? t.rankLink : t.gridLink}
        <span className="keywords-sr">: {term.texto}</span>
      </Link>
    </td>
  );
}

function KeywordRow({ term, market, canTrack, highest, t, locale, nf, money }: { term: SearchTerm; market: SearchMarket; canTrack: boolean; highest: number; t: KeywordTexts; locale: string; nf: Intl.NumberFormat; money: Intl.NumberFormat }) {
  const value = volumeOf(term);
  return (
    <tr data-keyword={term.texto}>
      <th scope="row" className="keywords-c-phrase">
        <span className="keywords-phrase">{term.texto}</span>
        {market === "online" ? (
          <span className={term.intent === "buy" ? "oml-chip keywords-phrase-mark keywords-badge" : "oml-chip keywords-phrase-mark"} data-intent={term.intent}>
            {t[KEY_INTENT[term.intent]]}
          </span>
        ) : term.boaParaGrade ? (
          <span className="oml-chip keywords-phrase-mark keywords-badge">{t.badgeGrid}</span>
        ) : null}
      </th>
      <td data-label={t.colVolume}>
        {value === null ? (
          <span className="keywords-muted">{t.volumeLow}</span>
        ) : (
          <span className="keywords-volume">
            <span className="oml-mono">{nf.format(value)}</span>
            <span className="oml-bar" aria-hidden="true">
              <i style={{ width: `${Math.max(2, Math.round((value / highest) * 100))}%` }} />
            </span>
          </span>
        )}
      </td>
      <td data-label={t.colTrend}>
        <Trend tendencia={term.tendencia} t={t} locale={locale} nf={nf} />
      </td>
      <td data-label={t.colCpc}>{term.cpc === null ? <span className="keywords-muted">{t.compNone}</span> : <span className="oml-mono">{money.format(term.cpc)}</span>}</td>
      <td data-label={t.colCompetition}>
        <span className="oml-chip" data-tone={COMPETITION_TONE[term.concorrencia]}>
          {t[KEY_LENGTH[term.concorrencia]]}
        </span>
      </td>
      <RowAction term={term} market={market} canTrack={canTrack} t={t} />
    </tr>
  );
}

export function KeywordList({
  termos,
  market,
  title,
  place,
  source,
  canTrack,
  t,
  locale,
  more,
  save,
}: {
  termos: readonly SearchTerm[];
  market: SearchMarket;
  title: string;
  place: string;
  source: string;
  canTrack: boolean;
  t: KeywordTexts;
  locale: string;
  more?: ReactNode;
  save?: ReactNode;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("todas");
  const [order, setOrder] = useState<Order>("volume");
  const [rows, setRows] = useState(PAGE_ROWS);
  const filters = FILTERS[market].flatMap((option) => (option === "todas" && termos.some((term) => term.origem === "related") ? [option, "related" as const] : [option]));
  const nf = useMemo(() => new Intl.NumberFormat(locale), [locale]);
  const money = useMemo(() => new Intl.NumberFormat(locale, { style: "currency", currency: "USD" }), [locale]);
  const highest = Math.max(1, ...termos.map((term) => volumeOf(term) ?? 0));

  const visible = useMemo(() => {
    const q = termKey(search);
    const found = termos.filter((term) => (!q || termKey(term.texto).includes(q)) && matches(term, filter));
    return ordered(found, order, locale);
  }, [termos, search, filter, order, locale]);
  const filtering = search.trim() !== "" || filter !== "todas";
  const left = visible.length - rows;
  const show = (nextFilter: Filter, nextSearch: string) => {
    setFilter(nextFilter);
    setSearch(nextSearch);
    setRows(PAGE_ROWS);
  };

  return (
    <div className="keywords-list" data-keywords-list="">
      <div className="keywords-top">
        <h2 className="oml-h2 oml-h2-lg">{title}</h2>
        <p className="oml-s pk-width">{source}</p>
      </div>
      <Summary termos={termos} market={market} t={t} nf={nf} />
      {more}

      <div className="keywords-controls" role="search" aria-label={t.filterLabel}>
        <div className="keywords-filters">
          <div className="oml-seg" role="group" aria-label={t.filterLabel}>
            {filters.map((option) => (
              <button key={option} type="button" aria-pressed={filter === option} onClick={() => show(option, search)} data-keywords-filter={FILTER_ATTR[option]}>
                {t[KEY_FILTER[option]]}
                <span className="keywords-seg-count">{termos.filter((term) => matches(term, option)).length}</span>
              </button>
            ))}
          </div>
        </div>
        <label className="oml-lb keywords-search">
          {t.filterPlaceholder}
          <input className="oml-in" type="search" value={search} onChange={(e) => show(filter, e.target.value)} autoComplete="off" data-keywords-search="" />
        </label>
        <label className="oml-lb keywords-choice">
          {t.sortLabel}
          <select className="oml-in" value={order} onChange={(e) => setOrder(e.target.value as Order)}>
            {ORDERS.map((option) => (
              <option key={option} value={option}>
                {t[KEY_ORDER[option]]}
              </option>
            ))}
          </select>
        </label>
      </div>

      {filtering ? (
        <p className="oml-s keywords-count" role="status" data-keywords-count="">
          {fill(t.showing, { n: visible.length, total: termos.length })}
          {" · "}
          <button type="button" className="pk-link" onClick={() => show("todas", "")}>
            {t.clearFilter}
          </button>
        </p>
      ) : null}

      {visible.length === 0 ? (
        <p className="oml-p">{fill(t.noMatch, { total: termos.length })}</p>
      ) : (
        <section className="oml-card">
          <div className="oml-t-scroll">
            <table className="oml-t oml-t-tabular oml-t-rowhead oml-t-open oml-t-stack keywords-table">
              <caption className="keywords-sr">{fill(t.caption, { city: place })}</caption>
              <thead>
                <tr>
                  <th scope="col">{t.colKeyword}</th>
                  <th scope="col">{t.colVolume}</th>
                  <th scope="col">{t.colTrend}</th>
                  <th scope="col">{t.colCpc}</th>
                  <th scope="col">{t.colCompetition}</th>
                  {market === "online" && !canTrack ? null : <th scope="col">{market === "online" ? t.colRank : t.colGrid}</th>}
                </tr>
              </thead>
              <tbody>
                {visible.slice(0, rows).map((term) => (
                  <KeywordRow key={term.texto} term={term} market={market} canTrack={canTrack} highest={highest} t={t} locale={locale} nf={nf} money={money} />
                ))}
              </tbody>
            </table>
          </div>
          {left > 0 ? (
            <button type="button" className="oml-btn2 keywords-show-more" onClick={() => setRows(rows + PAGE_ROWS)} data-keywords-show-more="">
              {fill(t.showMore, { n: Math.min(left, PAGE_ROWS), left })}
            </button>
          ) : null}
        </section>
      )}
      {save}
    </div>
  );
}
