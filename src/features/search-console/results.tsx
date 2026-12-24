import { ArrowDown, ArrowUp, ArrowUpRight } from "lucide-react";

import type { ScData, ScSearch } from "@/platform/google-business/search-console-api";

import { ChangeMark } from "./change-mark";
import { FocusCards } from "./focus-cards";
import { metricOf, pageName, percentChange, periodsOf, placesGained, searchConsoleLink } from "./model";
import type { SearchConsoleTexts } from "./texts";
import { TopList } from "./top-list";
import { WeeksChart } from "./weeks-chart";

const NOTICEABLE_PLACES = 1;

function ClicksChange({ now, before, t }: { now: number; before: number; t: SearchConsoleTexts }) {
  const percent = percentChange(now, before);
  if (percent === null) return null;
  if (percent === 0) return <p className="rk-gained">{t("sameAsBefore")}</p>;
  const Arrow = percent > 0 ? ArrowUp : ArrowDown;
  return (
    <p className="rk-gained" data-direction={percent > 0 ? "up" : "down"}>
      <Arrow size={15} strokeWidth={2.2} aria-hidden="true" />
      {t(percent > 0 ? "moreThanBefore" : "lessThanBefore", { percent: Math.abs(percent) })}
    </p>
  );
}

export function Results({ data, t, locale }: { data: ScData; t: SearchConsoleTexts; locale: string }) {
  const metric = metricOf(data);
  const number = new Intl.NumberFormat(locale);
  const decimal = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const rate = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });
  const { totals, anterior: before } = data;

  const shownChange = percentChange(totals.impressions, before.impressions);
  const places = before.impressions && totals.impressions ? placesGained(totals.posicao, before.posicao) : 0;
  const movedPlaces = (gained: number) => (
    <ChangeMark rising={gained > 0} label={t(gained > 0 ? "placesUp" : "placesDown", { n: decimal.format(Math.abs(gained)) })}>
      {decimal.format(Math.abs(gained))}
    </ChangeMark>
  );
  const searchDetail = (search: ScSearch) => {
    const gained = placesGained(search.posicao, search.positionBefore);
    return (
      <>
        {t("atPosition", { position: decimal.format(search.posicao) })}
        {Math.abs(gained) >= NOTICEABLE_PLACES ? movedPlaces(gained) : null}
      </>
    );
  };

  return (
    <>
      <div className="rk-hero">
        <section className="rk-panel" aria-labelledby="sc-clicks">
          <p className="rk-score">{number.format(totals.cliques)}</p>
          <h2 className="rk-score-text" id="sc-clicks">
            {t("clicksText", { n: totals.cliques })}
          </h2>
          <ClicksChange now={totals.cliques} before={before.cliques} t={t} />
          <dl className="rk-facts">
            <div>
              <dt>{t("shownLabel")}</dt>
              <dd className="sc-fact">
                {shownChange ? (
                  <ChangeMark rising={shownChange > 0} label={t(shownChange > 0 ? "moreThanBefore" : "lessThanBefore", { percent: Math.abs(shownChange) })}>
                    {`${Math.abs(shownChange)}%`}
                  </ChangeMark>
                ) : null}
                {number.format(totals.impressions)}
              </dd>
            </div>
            {totals.impressions ? (
              <>
                <div>
                  <dt>{t("rateLabel")}</dt>
                  <dd>{rate.format(totals.ctr)}</dd>
                </div>
                <div>
                  <dt>{t("positionLabel")}</dt>
                  <dd className="sc-fact">
                    {places ? movedPlaces(places) : null}
                    {decimal.format(totals.posicao)}
                  </dd>
                </div>
              </>
            ) : null}
          </dl>
          <div className="rk-panel-end">
            <a className="sc-google" href={searchConsoleLink(data.property)} target="_blank" rel="noopener noreferrer">
              {t("openInGoogle")}
              <ArrowUpRight size={14} strokeWidth={2} aria-hidden="true" />
            </a>
          </div>
        </section>
        <WeeksChart periods={periodsOf(data.weeks, metric)} metric={metric} t={t} locale={locale} />
      </div>

      <FocusCards focus={data.focus} property={data.property} t={t} locale={locale} />

      <div className="rk-pair">
        <TopList
          id="sc-searches"
          title={t("searchesTitle")}
          empty={t("searchesEmpty")}
          items={data.buscas.map((search) => ({ key: search.busca, name: search.busca, detail: searchDetail(search), value: metric === "clicks" ? search.cliques : search.impressions }))}
          metric={metric}
          t={t}
          locale={locale}
        />
        <TopList
          id="sc-pages"
          title={t(`pagesTitle.${metric}`)}
          empty={t("pagesEmpty")}
          items={data.paginas.map((page) => ({
            key: page.pagina,
            name: (
              <a className="sc-page" href={page.pagina} target="_blank" rel="noopener noreferrer nofollow">
                {pageName(page.pagina, data.property) ?? t("homePage")}
              </a>
            ),
            detail: t("atPosition", { position: decimal.format(page.posicao) }),
            value: metric === "clicks" ? page.cliques : page.impressions,
          }))}
          metric={metric}
          t={t}
          locale={locale}
        />
      </div>

      <details className="oml-fold oml-fold-box">
        <summary>{t("readTitle")}</summary>
        <p className="oml-s">{t("readPosition")}</p>
        <p className="oml-s">{t("readDelay")}</p>
        <p className="oml-s">{t("readHidden")}</p>
        <p className="oml-s">
          {t("property")} <span className="oml-mono cx-report-font">{data.property}</span>
        </p>
      </details>
    </>
  );
}
