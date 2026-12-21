import type { CSSProperties } from "react";
import { getTranslations } from "next-intl/server";

import { BrandMark } from "@/features/reports/brand-mark";
import { textColor, type ClientBrand } from "@/features/reports/brand-base";
import { contrast } from "@/ui/accessible-color";
import { dateFormatter } from "@/platform/i18n/dates";

import { panelSummary, type PanelGrid, type PanelLocation } from "./model";
import type { ClientPanel } from "./store";

const NAVY = "#092742";
const LIME = "#D1E231";

function band(rank: number): "r1" | "r2" | "r3" | "r4" {
  if (rank <= 3) return "r1";
  if (rank <= 10) return "r2";
  if (rank <= 15) return "r3";
  return "r4";
}

function monthOf(period: string, lang: string): string {
  const [year, month] = period.split("-").map(Number);
  if (!year || !month) return period;
  return dateFormatter(lang, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, 15)));
}

type T = Awaited<ReturnType<typeof getTranslations<"app.clientPanel">>>;

function Grid({ g, t, lang }: { g: PanelGrid; t: T; lang: string }) {
  const two = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  const day = dateFormatter(lang, { day: "numeric", month: "short" });
  return (
    <li>
      <span className={`rp-pin rp-${band(g.atrp)}`}>{two.format(g.atrp)}</span>
      <span className="rp-keyword">
        <b>{g.keyword}</b>
        <span className="rp-top3" aria-hidden="true">
          <span style={{ width: `${g.solv}%` }} />
        </span>
        <span className="rp-sub-num">
          {t("metrics", { arp: g.arp === null ? "—" : two.format(g.arp), atrp: two.format(g.atrp), solv: g.solv })} · {day.format(g.readAt)}
        </span>
      </span>
      <span className="rp-top3-pct rp-mono">{g.solv}%</span>
    </li>
  );
}

function Location({ l, t, lang }: { l: PanelLocation; t: T; lang: string }) {
  const one = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const sub = [l.category, l.city].filter(Boolean).join(" · ");
  return (
    <section className="rp-card" aria-labelledby={`cp-${l.id}`} data-panel="location">
      <h2 id={`cp-${l.id}`} className="rp-h2">
        {l.name}
      </h2>
      {sub ? <p className="rp-sub-num">{sub}</p> : null}
      <dl className="rp-actions">
        <div>
          <dt>{t("health")}</dt>
          <dd className="rp-mono">{l.health === null ? "—" : l.health}</dd>
        </div>
        <div>
          <dt>{t("rating")}</dt>
          <dd className="rp-mono">{l.rating === null ? "—" : `★ ${one.format(l.rating)}`}</dd>
        </div>
        <div>
          <dt>{t("reviews")}</dt>
          <dd className="rp-mono">{l.reviews === null ? "—" : l.reviews.toLocaleString(lang)}</dd>
        </div>
      </dl>
      {l.grids.length ? (
        <ul className="rp-keywords" aria-label={t("gridsLabel")}>
          {l.grids.map((g) => (
            <Grid key={g.keyword} g={g} t={t} lang={lang} />
          ))}
        </ul>
      ) : null}
      <ul className="rp-lines">
        {l.ai ? (
          <li data-panel="ai">
            {t("aiLine", { saiv: l.ai.saiv, prompt: l.ai.prompt })}
            {l.ai.top ? ` · ${t("aiTop", { name: l.ai.top.name, percent: l.ai.top.percent })}` : null}
          </li>
        ) : null}
        {l.grids.length ? null : <li>{t("noGrid")}</li>}
        {l.health === null ? <li>{t("noHealth")}</li> : null}
        <li>
          {l.report ? (
            <a href={`/report/${encodeURIComponent(l.report.token)}`} rel="noopener">
              {t("lastReport", { month: monthOf(l.report.period, lang) })}
            </a>
          ) : (
            t("noReport")
          )}
        </li>
      </ul>
    </section>
  );
}

export async function ClientPanelPage({ panel, brand, lang }: { panel: ClientPanel; brand: ClientBrand; lang: string }) {
  const t = await getTranslations({ locale: lang, namespace: "app.clientPanel" });
  const summary = panelSummary(panel.locations);
  const accent = brand.color;
  const style = { "--rp-accent": accent, "--rp-about-accent": textColor(accent), "--rp-accent-navy": contrast(accent, NAVY) >= 3 ? accent : LIME } as CSSProperties;
  const one = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const today = dateFormatter(lang, { dateStyle: "long" }).format(new Date());

  return (
    <main className="rp" style={style} lang={lang} data-panel="client">
      <header className="rp-top">
        <nav className="rp-nav">
          <BrandMark brand={brand} />
        </nav>
        <div className="rp-hero">
          <p className="rp-badge">
            <span>{t("badge")}</span>
            {t("live", { date: today })}
          </p>
          <h1 className="rp-title">{panel.name}</h1>
          <p className="rp-sub">{t("count", { n: summary.locations })}</p>
        </div>
        <section className="rp-kpis" aria-label={t("summary")}>
          {[
            { label: t("kpiHealth"), value: summary.averageHealth === null ? null : String(summary.averageHealth), note: t("kpiHealthNote") },
            { label: t("kpiRating"), value: summary.averageRating === null ? null : one.format(summary.averageRating), note: t("kpiRatingNote", { n: summary.reviews.toLocaleString(lang) }) },
            { label: t("kpiSolv"), value: summary.averageSolv === null ? null : `${summary.averageSolv}%`, note: t("kpiSolvNote") },
            { label: t("kpiLocations"), value: String(summary.locations), note: t("kpiLocationsNote") },
          ].map((k) => (
            <div key={k.label} className="rp-kpi">
              <div className="rp-kpi-top">
                <p className="rp-kpi-label">{k.label}</p>
              </div>
              <p className="rp-kpi-value" data-empty={k.value === null ? "" : undefined}>
                {k.value ?? "—"}
              </p>
              <p className="rp-kpi-note">{k.value === null ? t("none") : k.note}</p>
            </div>
          ))}
        </section>
      </header>
      <div className="rp-body">
        <h2 className="rp-section-title">{t("locations")}</h2>
        {panel.locations.length ? (
          <div className="rp-grid">
            {panel.locations.map((l) => (
              <Location key={l.id} l={l} t={t} lang={lang} />
            ))}
          </div>
        ) : (
          <p className="rp-sub-num">{t("empty")}</p>
        )}
        <footer className="rp-footer">
          <p>{t("preparedBy", { brand: brand.name })}</p>
          <p>{t("metricsNote")}</p>
          {brand.footer ? <p>{brand.footer}</p> : null}
          {brand.showProduct ? <p>{t("madeWith")}</p> : null}
        </footer>
      </div>
    </main>
  );
}
