import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { ORIGINS, partsOf100, variation, type Origin, type Totals } from "@/platform/google-business/performance-api";
import type { StoredInsights } from "@/features/insights/history-store";
import Link from "@/ui/app/link";
import { AskManager, OpenOnly } from "@/ui/app/opens";
import { LocalTime } from "@/ui/app/local-time";

import { FoldedList } from "./folded-list";
import type { Meta } from "./insights-filters";
import type { InsightsT, InsightsView } from "./insights-view";
import type { StoredInsightsState } from "./stored-state";
import { TrendChart, type ChartTone } from "./trend-chart";
import { Trends } from "./trends";
import { Variation } from "./variation";
import { ViewsSection } from "./views-section";

const CONNECT = "/api/app/connect/google-empresa";

const ORIGIN_LABEL: Record<Origin, "searchMobile" | "searchDesktop" | "mapsMobile" | "mapsDesktop"> = {
  buscaCelular: "searchMobile",
  buscaComputador: "searchDesktop",
  mapsCelular: "mapsMobile",
  mapsComputador: "mapsDesktop",
};

const ORIGIN_ATTR: Record<Origin, string> = { buscaCelular: "search-mobile", buscaComputador: "search-desktop", mapsCelular: "maps-mobile", mapsComputador: "maps-desktop" };

const ORIGIN_TONE: Record<Origin, ChartTone> = { mapsCelular: "maps", mapsComputador: "maps-desktop", buscaCelular: "search", buscaComputador: "search-desktop" };
const CHARTED: readonly Origin[] = ["mapsCelular", "buscaCelular", "buscaComputador", "mapsComputador"];

const TERMS_OPEN = 8;

const ACTIONS: Array<{ k: keyof Totals; r: "calls" | "directions" | "website" | "messages" | "bookings" }> = [
  { k: "ligacoes", r: "calls" },
  { k: "rotas", r: "directions" },
  { k: "site", r: "website" },
  { k: "mensagens", r: "messages" },
  { k: "reservas", r: "bookings" },
];

function ActionsSection({ view }: { view: InsightsView }) {
  const { t, i, language, n, compare } = view;
  const perHundred = i.current.vistas ? Math.round((i.current.acoes / i.current.vistas) * 1000) / 10 : null;
  return (
    <section className="ins-section" aria-labelledby="ins-acoes">
      <div className="oml-row oml-sp">
        <h2 id="ins-acoes" className="oml-h2">
          {t("actions")}
        </h2>
        {perHundred !== null ? <p className="oml-s">{t("perHundred", { n: perHundred.toLocaleString(language, { maximumFractionDigits: 1 }) })}</p> : null}
      </div>
      <dl className="ins-actions">
        {ACTIONS.map(({ k, r }, ix) => (
          <div key={k} className={ix === 0 ? "oml-tile ins-action-lead" : "oml-tile"}>
            <dt className="oml-s">{t(r)}</dt>
            <dd className="oml-num">{n(i.current[k])}</dd>
            {compare ? (
              <dd className="oml-s">
                {t("before", { n: n(i.previous[k]) })}
                {variation(i.current[k], i.previous[k]) !== null ? " · " : null}
                <Variation current={i.current[k]} previous={i.previous[k]} t={t} language={language} shape="texto" />
              </dd>
            ) : null}
          </div>
        ))}
      </dl>
    </section>
  );
}

function OriginsSection({ view }: { view: InsightsView }) {
  const { t, i, language, n, compare } = view;
  const share = partsOf100(ORIGINS.map((origin) => i.current[origin]));
  const shareOf = (origin: Origin) => share[ORIGINS.indexOf(origin)];
  const summary = CHARTED.map((origin) => `${t(ORIGIN_LABEL[origin])}: ${n(i.current[origin])}`).join(", ");
  return (
    <section className="oml-card" aria-labelledby="ins-origens">
      <h2 id="ins-origens" className="oml-h2">
        {t("origins")}
      </h2>
      <TrendChart
        days={i.series.map((point) => point.start)}
        label={t("originsAria", { summary })}
        series={CHARTED.map((origin) => ({ tone: ORIGIN_TONE[origin], label: t(ORIGIN_LABEL[origin]), values: i.series.map((point) => point.origins[origin]) }))}
      />
      <ul className="ins-legend">
        {CHARTED.map((origin) => (
          <li key={origin} className="oml-soft oml-compact ins-legend-item" data-origin={ORIGIN_ATTR[origin]}>
            <span className="ins-legend-name">
              <i className="ins-key" data-tone={ORIGIN_TONE[origin]} aria-hidden="true" />
              {t(ORIGIN_LABEL[origin])}
            </span>
            <span className="ins-number-line">
              <span className="oml-num oml-num-s">{shareOf(origin)}%</span>
              <span className="oml-s">{t("viewsCount", { n: i.current[origin] })}</span>
              {compare ? (
                <span className="oml-s">
                  <Variation current={i.current[origin]} previous={i.previous[origin]} t={t} language={language} shape="texto" />
                </span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
      <p className="oml-s">{t("originsHint")}</p>
    </section>
  );
}

function TermsSection({ view, formatMonth }: { view: InsightsView; formatMonth: (am: string) => string }) {
  const { t, i, n } = view;
  const months = i.termMonths.from === i.termMonths.to ? formatMonth(i.termMonths.from) : `${formatMonth(i.termMonths.from)} – ${formatMonth(i.termMonths.to)}`;
  const top = Math.max(1, ...i.terms.map((k) => k.value ?? k.below ?? 0));
  const row = (k: StoredInsights["terms"][number]) => (
    <li key={k.term} className="ins-term-row">
      <span className="ins-term">{k.term}</span>
      <span className="ins-term-value">{k.value !== null ? n(k.value) : t("below", { n: n(k.below ?? 0) })}</span>
      <span className="ins-term-bar" aria-hidden="true">
        {k.value === null ? null : <i style={{ width: `${(k.value / top) * 100}%` }} />}
      </span>
    </li>
  );
  return (
    <section className="oml-card" aria-labelledby="ins-termos">
      <div className="oml-row oml-sp">
        <h2 id="ins-termos" className="oml-h2">
          {t("terms")}
        </h2>
        <p className="oml-s">{t("termsCount", { n: i.terms.length, months })}</p>
      </div>
      {i.terms.length ? (
        <FoldedList shown={TERMS_OPEN} more={t("showMore", { n: i.terms.length - TERMS_OPEN })} less={t("showLess")} items={i.terms.map(row)} />
      ) : (
        <p className="oml-s">{t("noTerms")}</p>
      )}
      {i.otherBusinessTerms.length ? (
        <details className="oml-s ins-left-out">
          <summary>{t("otherBusinessTerms", { n: i.otherBusinessTerms.length })}</summary>
          <p>{i.otherBusinessTerms.map((k) => k.term).join(", ")}</p>
        </details>
      ) : null}
      <p className="oml-s">{t("termsHint")}</p>
    </section>
  );
}

function Ready({ state, meta, t, language }: { state: Extract<StoredInsightsState, { state: "ready" }>; meta: Meta; t: InsightsT; language: string }) {
  const { insights: i } = state;
  const nf = new Intl.NumberFormat(language);
  const n = (x: number) => nf.format(x);
  const mf = new Intl.DateTimeFormat(language, { month: "short", year: "numeric", timeZone: "UTC" });
  const formatMonth = (am: string) => mf.format(new Date(`${am}-01T00:00:00Z`));
  const compare = i.history.previousComplete;
  const day = new Intl.DateTimeFormat(language, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const fmtDay = (iso: string) => day.format(new Date(`${iso}T00:00:00Z`));
  const view: InsightsView = { t, i, language, n, compare };

  return (
    <div className="ins" data-insights="ready">
      <p className="oml-s ins-status">
        <span>
          {t("profile", { local: state.business })} · {t("range", { from: fmtDay(i.start), to: fmtDay(i.end) })}
        </span>
        <span data-insights="updated">
          {t("updated")} <LocalTime iso={i.updatedAt} />
        </span>
      </p>
      {state.connected ? null : (
        <div className="oml-notice" data-tone="warn" role="note">
          <OpenOnly
            to={CONNECT}
            instead={
              <span>
                {t("dropped")} <AskManager />
              </span>
            }
          >
            <span>{t("dropped")}</span>
            <ConnectLink oauth={state.oauth} t={t} />
          </OpenOnly>
        </div>
      )}
      {i.history.complete ? null : (
        <p className="oml-notice" data-tone="warn" role="note">
          {t("historyShort", { date: fmtDay(i.history.from) })}
        </p>
      )}
      {i.history.complete && !compare ? (
        <p className="oml-notice" data-tone="warn" role="note">
          {t("historyNoCompare", { date: fmtDay(i.history.from) })}
        </p>
      ) : null}

      {i.empty ? (
        <section className="oml-empty" data-insights-empty="">
          <h2 className="oml-h3">{t("emptyTitle")}</h2>
          <p className="oml-s">{t("empty")}</p>
        </section>
      ) : (
        <>
          <ViewsSection view={view} meta={meta} />
          <ActionsSection view={view} />
          <OriginsSection view={view} />
        </>
      )}
      <div className="oml-g2 oml-g-stack ins-two">
        {i.empty ? null : <TermsSection view={view} formatMonth={formatMonth} />}
        <Trends i={i} t={t} n={n} language={language} formatMonth={formatMonth} />
      </div>

      <p className="oml-s" data-insights="history">
        {t("source")} {i.history.since ? t("historySince", { date: fmtDay(i.history.since) }) : t("historyNone")} {t("historyKeep")}
      </p>
    </div>
  );
}

function ConnectLink({ oauth, t }: { oauth: boolean; t: InsightsT }) {
  return (
    <OpenOnly to={CONNECT} instead={<AskManager className="oml-s" />}>
      <a className="oml-btn" href={oauth ? CONNECT : "/app/connections"} data-connect-google="">
        {t("connect")}
      </a>
    </OpenOnly>
  );
}

function NotLinked({ name, t }: { name: string; t: InsightsT }) {
  return (
    <section className="oml-empty" data-insights="unlinked">
      <p className="oml-p">{name ? t("notLinked", { name }) : t("noBusiness")}</p>
      <OpenOnly to="/app/connections" instead={<AskManager className="oml-s" />}>
        <Link prefetch={false} className="oml-btn" href="/app/connections" data-connect-google="">
          {t("linkInConnections")}
        </Link>
      </OpenOnly>
    </section>
  );
}

export async function ProfileInsights({ state, meta = "calls", refresh }: { state: StoredInsightsState; meta?: Meta; refresh: ReactNode }) {
  const [t, language] = await Promise.all([getTranslations("app.insightsPerfil"), getLocale()]);
  if (state.state === "ready") return <Ready state={state} meta={meta} t={t} language={language} />;
  if (state.state === "unlinked") return <NotLinked name={state.business} t={t} />;
  if (state.state === "unread")
    return (
      <section className="oml-empty" data-insights="unread">
        <h2 className="oml-h3">{t("unreadTitle")}</h2>
        <p className="oml-p">{refresh ? t("unread", { name: state.business }) : t("unreadReader")}</p>
        {refresh}
      </section>
    );
  return (
    <section className="oml-empty" data-insights={state.state}>
      {state.state === "dropped" ? <h2 className="oml-h3">{t("droppedTitle")}</h2> : null}
      <p className="oml-p">{t(state.state === "dropped" ? "dropped" : "connectLede")}</p>
      {state.state === "dropped" ? <p className="oml-s">{t("profile", { local: state.business })}</p> : null}
      <ConnectLink oauth={state.oauth} t={t} />
    </section>
  );
}
