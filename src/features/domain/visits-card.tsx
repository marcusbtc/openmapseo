import { pathOf } from "./board";
import type { DomainPage } from "./read";
import { Change, type Previous } from "./site-hero";
import type { AnalysisView } from "./store";
import type { DomainTexts } from "./texts";

const VISIBLE_PAGES = 5;
const WIDTH = 240;
const HEIGHT = 44;
const EDGE = 4;

function VisitsLine({ values }: { values: readonly number[] }) {
  if (values.length < 2) return null;
  const highest = Math.max(...values, 1);
  const points = values.map((value, index) => `${((index / (values.length - 1)) * WIDTH).toFixed(1)} ${(HEIGHT - EDGE - (value / highest) * (HEIGHT - 2 * EDGE)).toFixed(1)}`);
  return (
    <svg className="dom-line" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={`M${points.join("L")}V${HEIGHT}H0Z`} />
      <path d={`M${points.join("L")}`} />
    </svg>
  );
}

function Pages({ pages, domain, highest, number, t }: { pages: readonly DomainPage[]; domain: string; highest: number; number: Intl.NumberFormat; t: DomainTexts }) {
  return (
    <ul className="dom-pages">
      {pages.map((page) => {
        const path = pathOf(page.url, domain);
        return (
          <li key={page.url}>
            <a className="dom-link" href={page.url} target="_blank" rel="noopener noreferrer nofollow">
              {path === "/" ? t("homePage") : path}
            </a>
            <span className="dom-page-visits">
              {number.format(page.traffic)}
              <span className="cx-only-reader"> {t("visitsUnit")}</span>
            </span>
            <span className="dom-bar" aria-hidden="true">
              <i style={{ width: `${Math.round((page.traffic / highest) * 100)}%` }} />
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function VisitsCard({ analysis, previous, line, number, t }: { analysis: AnalysisView; previous: Previous; line: readonly number[]; number: Intl.NumberFormat; t: DomainTexts }) {
  const reading = analysis.overview;
  const highest = Math.max(1, ...(reading?.pages ?? []).map((page) => page.traffic));
  const list = { domain: analysis.domain, highest, number, t };
  return (
    <section className="oml-card" aria-labelledby="dom-visits">
      <div className="dom-title">
        <h2 id="dom-visits" className="oml-h2">
          {t("visitsTitle")}
        </h2>
        <p className="oml-s">{t("visitsLede", { country: t(`countries.${analysis.country}`) })}</p>
      </div>
      {!reading ? (
        <p className="oml-p">{t("partFailed")}</p>
      ) : (
        <>
          <div className="dom-visits">
            <div>
              <p className="dom-visits-number">
                {number.format(reading.organic.traffic)} <span>{t("visitsUnit")}</span>
              </p>
              <Change now={reading.organic.traffic} previous={previous} format={(value) => number.format(value)} t={t} />
            </div>
            <VisitsLine values={line} />
          </div>
          {reading.pages.length ? (
            <>
              <h3 className="oml-h3">{t("pagesTitle")}</h3>
              <Pages pages={reading.pages.slice(0, VISIBLE_PAGES)} {...list} />
              {reading.pages.length > VISIBLE_PAGES ? (
                <details className="oml-fold oml-fold-line">
                  <summary>{t("showMore", { n: reading.pages.length - VISIBLE_PAGES })}</summary>
                  <Pages pages={reading.pages.slice(VISIBLE_PAGES)} {...list} />
                </details>
              ) : null}
            </>
          ) : (
            <p className="oml-p">{t("pagesEmpty")}</p>
          )}
        </>
      )}
    </section>
  );
}
