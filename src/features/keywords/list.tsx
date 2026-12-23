"use client";

import { useMemo, useState, type ReactNode } from "react";

import { startGridHref } from "@/features/keywords/grid";
import { termKey, type AdCompetition, type TrendDirection, type YearTrend, type SearchTerm } from "@/features/keywords/types";
import Link from "@/ui/app/link";

import { fill, type KeywordTexts } from "./copy";

type Filter = "todas" | "grade" | "volume";
type Order = "volume" | "az";

const FILTERS: readonly Filter[] = ["todas", "grade", "volume"];
const FILTER_ATTR: Record<Filter, string> = { todas: "all", grade: "grid", volume: "volume" };
const KEY_FILTER: Record<Filter, string> = { todas: "filterAll", grade: "filterGrid", volume: "filterVolume" };
const KEY_LENGTH: Record<AdCompetition, string> = { baixa: "compLow", media: "compMedium", alta: "compHigh", sem_dado: "compNone" };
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

export function KeywordList({
  termos,
  cidade,
  t,
  locale,
  sampleText,
  save,
}: {
  termos: readonly SearchTerm[];
  cidade: string;
  t: KeywordTexts;
  locale: string;
  sampleText?: ReactNode;
  save?: ReactNode;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("todas");
  const [order, setOrder] = useState<Order>("volume");
  const nf = useMemo(() => new Intl.NumberFormat(locale), [locale]);

  const comVolume = termos.filter((x) => x.volume.tipo === "numero").length;
  const goodOnes = termos.filter((x) => x.boaParaGrade).length;

  const visible = useMemo(() => {
    const q = termKey(search);
    const list = termos.filter((x) => (!q || termKey(x.texto).includes(q)) && (filter === "todas" || (filter === "grade" ? x.boaParaGrade : x.volume.tipo === "numero")));
    return order === "az" ? [...list].sort((a, b) => a.texto.localeCompare(b.texto, locale)) : list;
  }, [termos, search, filter, order, locale]);
  const filtering = search.trim() !== "" || filter !== "todas";
  const clear = () => {
    setSearch("");
    setFilter("todas");
  };

  return (
    <div className="keywords-list" data-keywords-list="">
      <div className="keywords-top">
        <ul className="keywords-summary" aria-label={t.title}>
          <li>{fill(termos.length === 1 ? t.summaryTerm : t.summaryTerms, { n: termos.length })}</li>
          <li>{fill(t.summaryVolume, { n: comVolume })}</li>
          <li>{fill(t.summaryGrid, { n: goodOnes })}</li>
        </ul>
        {sampleText}
      </div>

      <div className="oml-card keywords-controls" role="search" aria-label={t.filterLabel}>
        <label className="oml-lb keywords-search">
          {t.filterPlaceholder}
          <input className="oml-in" type="search" value={search} onChange={(e) => setSearch(e.target.value)} autoComplete="off" data-keywords-search="" />
        </label>
        <label className="oml-lb keywords-choice">
          {t.filterShow}
          <select className="oml-in" value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
            {FILTERS.map((f) => (
              <option key={f} value={f} data-keywords-filter={FILTER_ATTR[f]}>
                {t[KEY_FILTER[f]]}
              </option>
            ))}
          </select>
        </label>
        <label className="oml-lb keywords-choice">
          {t.sortLabel}
          <select className="oml-in" value={order} onChange={(e) => setOrder(e.target.value as Order)}>
            <option value="volume">{t.sortVolume}</option>
            <option value="az">{t.sortAz}</option>
          </select>
        </label>
      </div>

      {filtering ? (
        <p className="oml-s keywords-count" role="status" data-keywords-count="">
          {fill(t.showing, { n: visible.length, total: termos.length })}
          {" · "}
          <button type="button" className="pk-link" onClick={clear}>
            {t.clearFilter}
          </button>
        </p>
      ) : null}

      {save}

      {visible.length === 0 ? (
        <p className="oml-p">{fill(t.noMatch, { total: termos.length })}</p>
      ) : (
        <section className="oml-card">
          <div className="oml-t-scroll">
            <table className="oml-t oml-t-tabular oml-t-rowhead oml-t-open oml-t-stack keywords-table">
              <caption className="keywords-sr">{fill(t.caption, { city: cidade })}</caption>
              <thead>
                <tr>
                  <th scope="col">{t.colKeyword}</th>
                  <th scope="col">{t.colVolume}</th>
                  <th scope="col">{t.colTrend}</th>
                  <th scope="col">{t.colCompetition}</th>
                  <th scope="col">{t.colGrid}</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((x) => {
                  const value = x.volume.tipo === "numero" ? x.volume.valor : null;
                  return (
                    <tr key={x.texto} data-keyword={x.texto}>
                      <th scope="row" className="keywords-c-phrase">
                        <span className="keywords-phrase">{x.texto}</span>
                        {x.boaParaGrade ? <span className="oml-chip keywords-badge">{t.badgeGrid}</span> : null}
                      </th>
                      <td data-label={t.colVolume}>
                        {value === null ? <span className="keywords-muted">{t.volumeLow}</span> : <span className="oml-mono">{nf.format(value)}</span>}
                      </td>
                      <td data-label={t.colTrend}>
                        <Trend tendencia={x.tendencia} t={t} locale={locale} nf={nf} />
                      </td>
                      <td data-label={t.colCompetition}>{t[KEY_LENGTH[x.concorrencia]]}</td>
                      <td className="keywords-c-action">
                        <Link className="pk-link keywords-grid-link" href={startGridHref({ palavra: x.texto })} data-keywords-grid="">
                          {t.gridLink}
                          <span className="keywords-sr">: {x.texto}</span>
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
