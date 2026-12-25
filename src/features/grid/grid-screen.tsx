import { Target } from "lucide-react";
import type { ReactNode } from "react";

import { oddSizes, LEVEL_DEPTH, RANK_BAND_ATTR, type RankBand } from "@/features/grid/model";
import { GridMap } from "@/features/grid/grid-map";
import { fill, GRID_TEXTS_EN, type GridTexts } from "@/features/grid/grid-texts";
import type { VistaGrade } from "@/features/grid/grid-view";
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
  aviso,
  business,
  tabs,
}: {
  texts?: GridTexts;
  lang?: string;
  aviso: ReactNode;
  business?: ReactNode;
  tabs?: ReactNode;
}) {
  return (
    <div className="oml-page gr" lang={lang}>
      <PageHeader title={texts.title} />
      {tabs}
      {business}
      {aviso}
    </div>
  );
}

function GridNumbers({ vista, texts, lang }: { vista: VistaGrade; texts: GridTexts; lang: string }) {
  const { resumo, metrics } = vista;
  const um = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const total = resumo.total;
  const bandLabel: Record<RankBand, string> = { topo: texts.top, meio: texts.mid, fundo: texts.low, fora: texts.out };
  const depth = LEVEL_DEPTH[vista.level];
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
        <span className="oml-s gr-hero-count">{fill(texts.top3Count, { top3: resumo.noTopo3, total })}</span>
        <span className="oml-hint">{texts.metricSolvHint}</span>
      </div>
      <div className="gr-number-line">
        <span className="oml-s gr-number-label">{texts.colNearby}</span>
        <span className="oml-num gr-number-value">{um.format(resumo.nearbyAverage)}</span>
      </div>
      <div className="gr-number-pair">
        <div className="gr-number" data-grid="metric-arp">
          <span className="oml-s gr-number-label">{texts.metricArp}</span>
          <span className="oml-num gr-number-value">{metrics.arp === null ? texts.metricNone : um.format(metrics.arp)}</span>
          <span className="oml-hint">{fill(metrics.arp === null ? texts.metricArpNone : texts.metricArpHint, { depth })}</span>
        </div>
        <div className="gr-number" data-grid="metric-atrp">
          <span className="oml-s gr-number-label">{texts.metricAtrp}</span>
          <span className="oml-num gr-number-value">{um.format(metrics.atrp)}</span>
          <span className="oml-hint">{fill(texts.metricAtrpHint, { depth, miss: metrics.missRank })}</span>
        </div>
      </div>
      <div className="gr-band-block">
        <div className="gr-band-bar" aria-hidden="true">
          {total > 0
            ? BANDS.filter((f) => resumo.bands[f] > 0).map((f) => (
                <span key={f} className="gr-band-seg" data-band={RANK_BAND_ATTR[f]} style={{ flexGrow: resumo.bands[f] }} />
              ))
            : null}
        </div>
        <ul className="gr-bands" aria-label={texts.bands}>
          {BANDS.map((f) => (
            <li key={f} data-band={RANK_BAND_ATTR[f]}>
              <span>{bandLabel[f]}</span>
              <span className="oml-mono gr-band-count">{resumo.bands[f]}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function GridScreen({
  vista,
  texts = GRID_TEXTS_EN,
  lang = "en",
  form,
  aviso,
  previous,
  tracking,
  repeat,
  share,
  business,
  next,
  tabs,
}: {
  vista: VistaGrade;
  texts?: GridTexts;
  lang?: string;
  form?: ReactNode;
  aviso?: ReactNode;
  previous?: ReactNode;
  tracking?: ReactNode;
  repeat?: ReactNode;
  share?: ReactNode;
  business?: ReactNode;
  next?: ReactNode;
  tabs?: ReactNode;
}) {
  const total = vista.resumo.total;
  const step1 = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  const step = step1.format(vista.spacingKm);
  const textSize = fill(texts.sizeValue, { n: vista.tamanho, step });
  const sample = vista.fonte === "exemplo";
  const levelLabel = vista.level === "ultra" ? texts.levelUltra : vista.level === "premium" ? texts.levelPremium : null;
  const readingValues = { keyword: vista.palavra, n: vista.tamanho, date: "" };
  const data = vista.lidaEm ? dateFormatter(lang, { dateStyle: "medium", timeStyle: "short" }).format(vista.lidaEm) : "";

  return (
    <div className="oml-page gr" lang={lang}>
      <PageHeader
        className="oml-head-top"
        title={texts.title}
        lede={
          <span className="gr-about">
            {sample
              ? `${vista.nome} · ${vista.palavra} · ${texts.note}`
              : vista.custom
                ? [fill(texts.readingPins, { keyword: vista.palavra, total, step, date: data }), levelLabel].filter(Boolean).join(" · ")
                : levelLabel
                  ? fill(texts.readingLevel, { ...readingValues, date: data, level: levelLabel })
                  : fill(texts.reading, { ...readingValues, date: data })}
          </span>
        }
      >
        {form ?? (
          <form className="gr-form" method="get" action="/app/grid">
            <label className="oml-lb gr-field gr-field--keyword">
              {texts.keyword}
              <input className="oml-in" name="q" defaultValue={vista.palavra} maxLength={80} autoComplete="off" />
            </label>
            <input type="hidden" name="n" value={vista.tamanho} />
            <div className="oml-lb gr-field">
              <span aria-hidden="true">{texts.size}</span>
              <details className="gr-menu">
                <summary className="oml-in gr-choice" aria-label={`${texts.size}: ${textSize}`}>
                  <span>{textSize}</span>
                  <Arrow />
                </summary>
                <nav className="oml-tile gr-menu-list" aria-label={texts.size}>
                  {oddSizes().map((n) => (
                    <a key={n} className="gr-menu-item" href={`/app/grid?n=${n}&q=${encodeURIComponent(vista.palavra)}`} aria-current={n === vista.tamanho ? "true" : undefined}>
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
                  {fill(texts.credits, { n: vista.creditos })}
                </p>
              </WhenBilling>
            </div>
          </form>
        )}
      </PageHeader>

      {tabs}
      {business}
      {aviso}

      <div className="gr-body">
        <GridMap vista={vista} texts={texts} lang={lang} />

        <aside className="gr-side">
          <GridNumbers vista={vista} texts={texts} lang={lang} />
          {repeat}
          {share}
          {previous}
        </aside>
      </div>

      <WhoSection vista={vista} texts={texts} lang={lang} />

      {tracking}
      {next}
    </div>
  );
}
