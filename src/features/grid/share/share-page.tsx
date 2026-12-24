import type { CSSProperties } from "react";

import { BrandMark } from "@/features/reports/brand/brand-mark";
import { textColor, type ClientBrand } from "@/features/reports/brand/brand-base";
import { contrast } from "@/ui/accessible-color";

import type { PointView, VistaGrade } from "../grid-view";
import { BusinessPin } from "../plan/business-pin";
import { RANK_BAND_ATTR, type RankBand } from "../model";
import { fillText, shareDateLine, shareReading, shareView, type ShareTexts, type ShareView } from "./share-model";
import { dateFormatter } from "@/platform/i18n/dates";

const NAVY = "#092742";
const LIME = "#D1E231";
const LEGEND: ReadonlyArray<{ band: RankBand; key: "legendTop" | "legendMid" | "legendLow" | "legendOut" }> = [
  { band: "topo", key: "legendTop" },
  { band: "meio", key: "legendMid" },
  { band: "fundo", key: "legendLow" },
  { band: "fora", key: "legendOut" },
];

function pinLabel(point: PointView, texts: ShareTexts, depth: number): string {
  const where = { row: point.row + 1, col: point.column + 1 };
  return point.rank === null ? fillText(texts.pinOut, { ...where, n: depth }) : fillText(texts.pinRank, { ...where, n: point.rank });
}

export function shareDate(date: Date | null, lang: string): string {
  return date ? dateFormatter(lang, { dateStyle: "long" }).format(date) : "";
}

function ShareMap({ mosaic, view, texts }: { mosaic: VistaGrade["mosaic"]; view: ShareView; texts: ShareTexts }) {
  const dense = view.size >= 11;
  return (
    <div className="gr-map gs-map" data-dense={dense ? "true" : "false"} style={{ aspectRatio: `${mosaic.width} / ${mosaic.height}` }}>
      <div className="gr-tiles" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${mosaic.columns}, 1fr)`, gridTemplateRows: `repeat(${mosaic.linhas}, 1fr)` }}>
        {mosaic.tiles.map((tile) => (
          // eslint-disable-next-line @next/next/no-img-element -- map tiles served by OpenStreetMap
          <img key={`${tile.x}-${tile.y}`} alt="" src={tile.url} width={256} height={256} referrerPolicy="origin" />
        ))}
      </div>
      {view.points.map((point) => (
        <span
          key={`${point.row}-${point.column}`}
          className="cx-grid-dot"
          role="img"
          data-band={RANK_BAND_ATTR[point.band]}
          data-center={point.center ? "true" : undefined}
          style={{ left: `${point.left}%`, top: `${point.topo}%` }}
          aria-label={pinLabel(point, texts, view.depth)}
          title={pinLabel(point, texts, view.depth)}
        >
          {point.rank ?? fillText(texts.outPin, { n: view.depth })}
        </span>
      ))}
      {view.businessSlot ? (
        <span className="gr-plan-pin" role="img" aria-label={texts.businessPin} style={{ left: `${view.businessSlot.left}%`, top: `${view.businessSlot.topo}%` }}>
          <BusinessPin />
        </span>
      ) : null}
    </div>
  );
}

export function GridSharePage({ vista, brand, texts, lang, pdfHref }: { vista: VistaGrade; brand: ClientBrand; texts: ShareTexts; lang: string; pdfHref: string }) {
  const view = shareView(vista);
  const one = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const kilometers = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  const accent = brand.color;
  const style = { "--rp-accent": accent, "--rp-about-accent": textColor(accent), "--rp-accent-navy": contrast(accent, NAVY) >= 3 ? accent : LIME } as CSSProperties;
  const date = shareDateLine(shareDate(view.readAt, lang), view.level, texts);

  return (
    <main className="rp gs gr" style={style} lang={lang}>
      <header className="rp-top">
        <nav className="rp-nav">
          <BrandMark brand={brand} />
          <a className="rp-pdf" href={pdfHref}>
            {texts.downloadPdf}
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 2v8m0 0 3.5-3.5M8 10 4.5 6.5M3 13h10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </a>
        </nav>

        <div className="rp-hero">
          <p className="rp-badge">
            <span>{texts.title}</span>
            {date}
          </p>
          <h1 className="rp-title">{view.business}</h1>
          <p className="rp-sub">{shareReading(view, texts, lang)}</p>
        </div>

        <dl className="rp-kpis">
          <div className="rp-kpi">
            <dt className="rp-kpi-label">{texts.solv}</dt>
            <dd className="rp-kpi-value" data-share="top3">
              {view.solv}
              <span className="rp-kpi-suffix">%</span>
            </dd>
            <dd className="rp-kpi-note">{fillText(texts.solvNote, { top3: view.inTop3, total: view.total })}</dd>
          </div>
          <div className="rp-kpi">
            <dt className="rp-kpi-label">{texts.arp}</dt>
            <dd className="rp-kpi-value" data-share="arp">
              {view.arp === null ? texts.metricNone : one.format(view.arp)}
            </dd>
            <dd className="rp-kpi-note">{fillText(texts.arpNote, { depth: view.depth })}</dd>
          </div>
          <div className="rp-kpi">
            <dt className="rp-kpi-label">{texts.atrp}</dt>
            <dd className="rp-kpi-value" data-share="average">
              {one.format(view.atrp)}
            </dd>
            <dd className="rp-kpi-note">{fillText(texts.atrpNote, { n: view.total, depth: view.depth, miss: view.missRank })}</dd>
          </div>
          <div className="rp-kpi">
            <dt className="rp-kpi-label">{texts.nearby}</dt>
            <dd className="rp-kpi-value" data-share="nearby">
              {one.format(view.nearbyAverage)}
            </dd>
            <dd className="rp-kpi-note">{texts.nearbyNote}</dd>
          </div>
        </dl>
      </header>

      <div className="rp-body">
        <section className="gs-block" aria-labelledby="gs-map-title">
          <h2 id="gs-map-title" className="rp-section-title">
            {texts.mapTitle}
          </h2>
          <ShareMap mosaic={vista.mosaic} view={view} texts={texts} />
          {view.centerKm !== null ? (
            <p className="gs-credit" data-share="center-note">
              {fillText(texts.centerNote, { km: kilometers.format(view.centerKm) })}
            </p>
          ) : null}
          <ul className="gs-legend">
            {LEGEND.map(({ band, key }) => (
              <li key={band} data-band={RANK_BAND_ATTR[band]}>
                {texts[key]}
              </li>
            ))}
          </ul>
          <p className="gs-credit">
            {texts.mapCredit} <a href="https://www.openstreetmap.org/copyright" rel="noopener noreferrer nofollow">OpenStreetMap</a>
          </p>
        </section>

        <section className="gs-block" aria-labelledby="gs-ahead-title">
          <h2 id="gs-ahead-title" className="rp-section-title">
            {texts.aheadTitle}
          </h2>
          {view.ahead.length === 0 ? (
            <p className="gs-none">{fillText(texts.aheadNone, { name: view.business })}</p>
          ) : (
            <ol className="gs-ahead">
              {view.ahead.map((row, index) => (
                <li key={row.key}>
                  <span className="gs-ahead-rank rp-mono">{index + 1}</span>
                  <span className="gs-ahead-name">
                    <b>{row.name}</b>
                    {row.category ? <span>{row.category}</span> : null}
                  </span>
                  <span className="gs-ahead-number">
                    <b className="rp-mono">{one.format(row.nearbyAverage)}</b>
                    <span>{texts.nearby}</span>
                  </span>
                  <span className="gs-ahead-number">
                    <b className="rp-mono">{row.top3Percent}%</b>
                    <span>{texts.top3}</span>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>

        <footer className="rp-footer">
          <p>{fillText(texts.preparedBy, { brand: brand.name })}</p>
          {brand.footer ? <p>{brand.footer}</p> : null}
          {brand.showProduct ? <p>{texts.madeWith}</p> : null}
        </footer>
      </div>
    </main>
  );
}
