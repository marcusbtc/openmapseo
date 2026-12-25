import { Target } from "lucide-react";
import type { ReactNode } from "react";

import { oddSizes, LEVEL_DEPTH, RANK_BAND_ATTR, type RankBand } from "@/features/grid/model";
import { GridMap } from "@/features/grid/grid-map";
import { fill, GRID_TEXTS_EN, type GridTexts } from "@/features/grid/grid-texts";
import type { GridView } from "@/features/grid/grid-view";
import { WhoSection } from "@/features/grid/who-section";
import { WhenBilling } from "@/features/credits/when-billing";
import { PageHeader } from "@/ui/app/page-header";
import { dateFormatter } from "@/platform/i18n/dates";

const BANDS: readonly RankBand[] = ["topo", "meio", "fundo", "fora"];

function Arrow() {
  return (
    <svg className="gr-arrow" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

export function GridEmpty({
  texts = GRID_TEXTS_EN,
  lang = "en",
  notice,
  business,
  tabs,
}: {
  texts?: GridTexts;
  lang?: string;
  notice: ReactNode;
  business?: ReactNode;
  tabs?: ReactNode;
}) {
  return (
    <div className="oml-page gr" lang={lang}>
      <PageHeader title={texts.title} />
      {tabs}
      {business}
      {notice}
    </div>
  );
}

function GridNumbers({ view, texts, lang }: { view: GridView; texts: GridTexts; lang: string }) {
  const { summary, metrics } = view;
  const oneDecimal = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const total = summary.total;
  const bandLabel: Record<RankBand, string> = { topo: texts.top, meio: texts.mid, fundo: texts.low, fora: texts.out };
  const depth = LEVEL_DEPTH[view.level];
  return (
    <section className="oml-card oml-flush gr-summary" aria-label={texts.summary}>
      <div className="gr-number gr-number-hero" data-grid="top3-share">
        <div className="oml-tile-head">
          <span className="oml-s gr-hero-label">{texts.metricSolv}</span>
          <span className="oml-tile-icon gr-hero-icon" aria-hidden="true">
            <Target size={15} strokeWidth={1.85} />
          </span>
        </div>
        <span className="oml-num gr-hero-value">{metrics.solv}%</span>
        <span className="oml-s gr-hero-count">{fill(texts.top3Count, { top3: summary.noTopo3, total })}</span>
        <span className="oml-hint">{texts.metricSolvHint}</span>
      </div>
      <div className="gr-number-line">
        <span className="oml-s gr-number-label">{texts.colNearby}</span>
        <span className="oml-num gr-number-value">{oneDecimal.format(summary.nearbyAverage)}</span>
      </div>
      <div className="gr-number-pair">
        <div className="gr-number" data-grid="metric-arp">
          <span className="oml-s gr-number-label">{texts.metricArp}</span>
          <span className="oml-num gr-number-value">{metrics.arp === null ? texts.metricNone : oneDecimal.format(metrics.arp)}</span>
          <span className="oml-hint">{fill(metrics.arp === null ? texts.metricArpNone : texts.metricArpHint, { depth })}</span>
        </div>
        <div className="gr-number" data-grid="metric-atrp">
          <span className="oml-s gr-number-label">{texts.metricAtrp}</span>
          <span className="oml-num gr-number-value">{oneDecimal.format(metrics.atrp)}</span>
          <span className="oml-hint">{fill(texts.metricAtrpHint, { depth, miss: metrics.missRank })}</span>
        </div>
      </div>
      <div className="gr-band-block">
        <div className="gr-band-bar" aria-hidden="true">
          {total > 0
            ? BANDS.filter((f) => summary.bands[f] > 0).map((f) => (
                <span key={f} className="gr-band-seg" data-band={RANK_BAND_ATTR[f]} style={{ flexGrow: summary.bands[f] }} />
              ))
            : null}
        </div>
        <ul className="gr-bands" aria-label={texts.bands}>
          {BANDS.map((f) => (
            <li key={f} data-band={RANK_BAND_ATTR[f]}>
              <span>{bandLabel[f]}</span>
              <span className="oml-mono gr-band-count">{summary.bands[f]}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function GridScreen({
  view,
  texts = GRID_TEXTS_EN,
  lang = "en",
  form,
  notice,
  previous,
  tracking,
  repeat,
  share,
  business,
  next,
  tabs,
}: {
  view: GridView;
  texts?: GridTexts;
  lang?: string;
  form?: ReactNode;
  notice?: ReactNode;
  previous?: ReactNode;
  tracking?: ReactNode;
  repeat?: ReactNode;
  share?: ReactNode;
  business?: ReactNode;
  next?: ReactNode;
  tabs?: ReactNode;
}) {
  const total = view.summary.total;
  const step1 = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  const step = step1.format(view.spacingKm);
  const textSize = fill(texts.sizeValue, { n: view.size, step });
  const sample = view.source === "exemplo";
  const levelLabel = view.level === "ultra" ? texts.levelUltra : view.level === "premium" ? texts.levelPremium : null;
  const readingValues = { keyword: view.keyword, n: view.size, date: "" };
  const readDate = view.readAt ? dateFormatter(lang, { dateStyle: "medium", timeStyle: "short" }).format(view.readAt) : "";

  return (
    <div className="oml-page gr" lang={lang}>
      <PageHeader
        className="oml-head-top"
        title={texts.title}
        lede={
          <span className="gr-about">
            {sample
              ? `${view.name} · ${view.keyword} · ${texts.note}`
              : view.custom
                ? [fill(texts.readingPins, { keyword: view.keyword, total, step, date: readDate }), levelLabel].filter(Boolean).join(" · ")
                : levelLabel
                  ? fill(texts.readingLevel, { ...readingValues, date: readDate, level: levelLabel })
                  : fill(texts.reading, { ...readingValues, date: readDate })}
          </span>
        }
      >
        {form ?? (
          <form className="gr-form" method="get" action="/app/grid">
            <label className="oml-lb gr-field gr-field--keyword">
              {texts.keyword}
              <input className="oml-in" name="q" defaultValue={view.keyword} maxLength={80} autoComplete="off" />
            </label>
            <input type="hidden" name="n" value={view.size} />
            <div className="oml-lb gr-field">
              <span aria-hidden="true">{texts.size}</span>
              <details className="gr-menu">
                <summary className="oml-in gr-choice" aria-label={`${texts.size}: ${textSize}`}>
                  <span>{textSize}</span>
                  <Arrow />
                </summary>
                <nav className="oml-tile gr-menu-list" aria-label={texts.size}>
                  {oddSizes().map((n) => (
                    <a key={n} className="gr-menu-item" href={`/app/grid?n=${n}&q=${encodeURIComponent(view.keyword)}`} aria-current={n === view.size ? "true" : undefined}>
                      {n}×{n}
                    </a>
                  ))}
                </nav>
              </details>
            </div>
            <div className="oml-row">
              <button className="oml-btn" type="submit">
                {texts.show}
              </button>
              <WhenBilling uses="data">
                <p className="oml-s gr-cost">
                  <span className="gr-sr">{texts.cost}: </span>
                  {fill(texts.credits, { n: view.credits })}
                </p>
              </WhenBilling>
            </div>
          </form>
        )}
      </PageHeader>

      {tabs}
      {business}
      {notice}

      <div className="gr-body">
        <GridMap view={view} texts={texts} lang={lang} />

        <aside className="gr-side">
          <GridNumbers view={view} texts={texts} lang={lang} />
          {repeat}
          {share}
          {previous}
        </aside>
      </div>

      <WhoSection view={view} texts={texts} lang={lang} />

      {tracking}
      {next}
    </div>
  );
}
