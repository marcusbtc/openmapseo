import { FileText, Sparkles } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { CSSProperties } from "react";

import { MapStage, OPEN_STAGE } from "@/features/home/map-stage";
import { RankMap } from "@/features/home/rank-map";
import { rankMapView, shortDay } from "@/features/home/rank-map-view";
import { StatCards } from "@/features/home/stat-cards";
import type { ClientBrand } from "@/features/reports/brand/brand-base";
import { BrandMark } from "@/features/reports/brand/brand-mark";
import { dateFormatter } from "@/platform/i18n/dates";

import { summaryOf, type PanelLocation } from "./model";
import { PlacePicker } from "./place-picker";
import { PlacesList } from "./places-list";
import type { ClientPanel, PanelDetail } from "./store";

type T = Awaited<ReturnType<typeof getTranslations<"app.clientPanel">>>;

function monthOf(period: string, lang: string): string {
  const [year, month] = period.split("-").map(Number);
  if (!year || !month) return period;
  return dateFormatter(lang, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, 15)));
}

const kindAndCity = ({ category, city }: PanelLocation) => [category, city].filter(Boolean).join(" · ");
const nameAndCity = ({ name, city }: PanelLocation) => [name, city].filter(Boolean).join(" · ");

function ledeOf(locations: readonly PanelLocation[], t: T, lang: string): string {
  const [only] = locations;
  if (!only) return t("empty");
  if (locations.length === 1) return kindAndCity(only);
  const places = t("count", { n: locations.length });
  const { rating, reviews } = summaryOf(locations);
  return rating === null ? places : t("summary", { places, rating: rating.toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }), n: reviews });
}

function More({ report, ai, t, lang }: Pick<PanelDetail, "report" | "ai"> & { t: T; lang: string }) {
  if (!report && !ai) return null;
  return (
    <section className="oml-card oml-compact" aria-labelledby="pn-more">
      <h2 id="pn-more" className="oml-h2">
        {t("more")}
      </h2>
      <ul>
        {report ? (
          <li className="db-step">
            <span className="db-step-icon" aria-hidden="true">
              <FileText size={16} strokeWidth={1.75} />
            </span>
            <span className="db-step-text">
              <strong>{t("reportTitle", { month: monthOf(report.period, lang) })}</strong>
              <span className="oml-s">{t("reportBody")}</span>
            </span>
            <a className="oml-btn2" href={`/report/${encodeURIComponent(report.token)}`}>
              {t("reportOpen")}
            </a>
          </li>
        ) : null}
        {ai ? (
          <li className="db-step" data-panel="ai">
            <span className="db-step-icon" aria-hidden="true">
              <Sparkles size={16} strokeWidth={1.75} />
            </span>
            <span className="db-step-text">
              <strong>{t("aiTitle", { percent: ai.percent })}</strong>
              <span className="oml-s">{ai.top ? t("aiTop", { prompt: ai.prompt, name: ai.top.name, percent: ai.top.percent }) : t("aiBody", { prompt: ai.prompt })}</span>
            </span>
          </li>
        ) : null}
      </ul>
    </section>
  );
}

async function OpenLocation({ detail, t, lang }: { detail: PanelDetail; t: T; lang: string }) {
  const dashboard = await getTranslations({ locale: lang, namespace: "app.dashboard" });
  const day = shortDay(lang);
  const { location, maps, performance, health, report, ai } = detail;
  return (
    <>
      {maps.length ? (
        <RankMap key={location.id} maps={maps.map((map) => rankMapView(map, dashboard, day, null))} />
      ) : (
        <section className="db-hero" data-short aria-labelledby="pn-map-none">
          <MapStage stage={OPEN_STAGE} pins={null} label={t("mapNoneTitle")} />
          <div className="db-panel">
            <h2 id="pn-map-none" className="db-panel-title">
              {t("mapNoneTitle")}
            </h2>
            <p className="db-panel-text">{t("mapNoneBody", { name: location.name })}</p>
          </div>
        </section>
      )}
      <StatCards rating={location.rating} reviews={location.reviews} performance={performance} health={health} connected shared locale={lang} day={day} />
      <More report={report} ai={ai} t={t} lang={lang} />
    </>
  );
}

export async function ClientPanelPage({ panel, brand, lang }: { panel: ClientPanel; brand: ClientBrand; lang: string }) {
  const t = await getTranslations({ locale: lang, namespace: "app.clientPanel" });
  const { locations, open } = panel;
  const several = locations.length > 1;
  const style = { "--rp-accent": brand.color, "--rp-accent-navy": brand.color } as CSSProperties;
  return (
    <div className="app pn" style={style} lang={lang} data-panel="client">
      <header className="pn-top">
        <div className="pn-width">
          <BrandMark brand={brand} />
          <p className="oml-s">{t("updated", { date: dateFormatter(lang, { dateStyle: "long" }).format(new Date()) })}</p>
        </div>
      </header>
      <main className="oml-page pn-width pn-body">
        <div className="oml-head oml-head-plain">
          <div className="oml-head-text">
            <h1 className="pn-title">{panel.name}</h1>
            <p className="oml-p">{ledeOf(locations, t, lang)}</p>
          </div>
          {several && open ? <PlacePicker label={t("choose")} open={open.location.id} places={locations.map((location) => ({ id: location.id, text: nameAndCity(location) }))} /> : null}
        </div>
        {open ? <OpenLocation detail={open} t={t} lang={lang} /> : null}
        {several && open ? <PlacesList locations={locations} open={open.location.id} t={t} lang={lang} /> : null}
      </main>
      <footer className="pn-width pn-foot">
        <p>{t("preparedBy", { brand: brand.name })}</p>
        {brand.footer ? <p>{brand.footer}</p> : null}
        {brand.showProduct ? <p>{t("madeWith")}</p> : null}
      </footer>
    </div>
  );
}
