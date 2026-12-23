import { getLocale, getTranslations } from "next-intl/server";

import { ORIGINS, partes100, variation, type Origin, type Totals } from "@/platform/google-business/performance-api";
import type { InsightsState } from "@/platform/google-business/performance";
import type { InsightsWithHistory } from "@/features/insights/history-store";
import Link from "@/ui/app/link";

import type { Meta } from "./insights-filters";
import type { InsightsT, InsightsView } from "./insights-view";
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

const ACTIONS: Array<{ k: keyof Totals; r: "calls" | "directions" | "website" | "messages" | "bookings" }> = [
  { k: "ligacoes", r: "calls" },
  { k: "rotas", r: "directions" },
  { k: "site", r: "website" },
  { k: "mensagens", r: "messages" },
  { k: "reservas", r: "bookings" },
];

function ActionsSection({ view }: { view: InsightsView }) {
  const { t, i, idioma, n, compare } = view;
  const perHundred = i.atual.vistas ? Math.round((i.atual.acoes / i.atual.vistas) * 1000) / 10 : null;
  return (
    <section className="ins-section" aria-labelledby="ins-acoes">
      <div className="oml-sp ins-head">
        <h2 id="ins-acoes" className="oml-h2">
          {t("actions")}
        </h2>
        {perHundred !== null ? <p className="oml-s">{t("perHundred", { n: perHundred.toLocaleString(idioma, { maximumFractionDigits: 1 }) })}</p> : null}
      </div>
      <dl className="ins-actions">
        {ACTIONS.map(({ k, r }, ix) => (
          <div key={k} className={ix === 0 ? "oml-tile ins-action-lead" : "oml-tile"}>
            <dt className="oml-s">{t(r)}</dt>
            <dd className="oml-num">{n(i.atual[k])}</dd>
            {compare ? (
              <dd className="oml-s">
                {t("before", { n: n(i.anterior[k]) })}
                {variation(i.atual[k], i.anterior[k]) !== null ? " · " : null}
                <Variation atual={i.atual[k]} anterior={i.anterior[k]} t={t} idioma={idioma} shape="texto" />
              </dd>
            ) : null}
          </div>
        ))}
      </dl>
    </section>
  );
}

function OriginsSection({ view }: { view: InsightsView }) {
  const { t, i, idioma, n, compare } = view;
  const pct = partes100(ORIGINS.map((o) => i.atual[o]));
  const [search, maps] = partes100([i.atual.busca, i.atual.maps]);
  const [cel, pc] = partes100([i.atual.celular, i.atual.computador]);
  return (
    <section className="oml-card" aria-labelledby="ins-origens">
      <h2 id="ins-origens" className="oml-h2">
        {t("origins")}
      </h2>
      <table className="oml-t ins-table">
        <thead>
          <tr>
            <th scope="col">{t("colSource")}</th>
            <th scope="col">{t("colViews")}</th>
            <th scope="col">{t("colShare")}</th>
            <th scope="col">{t("colChange")}</th>
          </tr>
        </thead>
        <tbody>
          {ORIGINS.map((o, ix) => (
            <tr key={o} data-origin={ORIGIN_ATTR[o]}>
              <th scope="row">{t(ORIGIN_LABEL[o])}</th>
              <td>{n(i.atual[o])}</td>
              <td>{pct[ix]}%</td>
              <td>{compare ? <Variation atual={i.atual[o]} anterior={i.anterior[o]} t={t} idioma={idioma} shape="texto" /> : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="oml-s ins-sums">
        <span>{t("platformSplit", { a: search, b: maps })}</span>
        <span>{t("deviceSplit", { a: cel, b: pc })}</span>
      </p>
      <p className="oml-s">{t("originsHint")}</p>
    </section>
  );
}

function TermsSection({ view, fmtMes }: { view: InsightsView; fmtMes: (am: string) => string }) {
  const { t, i, n } = view;
  const months = i.termMonths.de === i.termMonths.ate ? fmtMes(i.termMonths.de) : `${fmtMes(i.termMonths.de)} – ${fmtMes(i.termMonths.ate)}`;
  return (
    <section className="oml-card" aria-labelledby="ins-termos">
      <div className="oml-sp ins-head">
        <h2 id="ins-termos" className="oml-h2">
          {t("terms")}
        </h2>
        <p className="oml-s">{t("termsCount", { n: i.termos.length, months: months })}</p>
      </div>
      {i.termos.length ? (
        <ol className="ins-terms">
          {i.termos.map((k) => (
            <li key={k.termo} className="oml-li">
              <span className="ins-term">{k.termo}</span>
              <span className="ins-term-value">{k.valor !== null ? n(k.valor) : t("below", { n: n(k.below ?? 0) })}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="oml-s">{t("noTerms")}</p>
      )}
      <p className="oml-s">{t("termsHint")}</p>
    </section>
  );
}

function Connected({ local, i, meta, t, idioma }: { local: string; i: InsightsWithHistory; meta: Meta; t: InsightsT; idioma: string }) {
  const nf = new Intl.NumberFormat(idioma);
  const n = (x: number) => nf.format(x);
  const mf = new Intl.DateTimeFormat(idioma, { month: "short", year: "numeric", timeZone: "UTC" });
  const fmtMes = (am: string) => mf.format(new Date(`${am}-01T00:00:00Z`));

  const compare = i.history.previousComplete;
  const day = new Intl.DateTimeFormat(idioma, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const fmtDay = (iso: string) => day.format(new Date(`${iso}T00:00:00Z`));
  const view: InsightsView = { t, i, idioma, n, compare };

  return (
    <div className="ins" data-insights="connected">
      <p className="oml-s">
        {t("profile", { local })} · {t("range", { from: fmtDay(i.inicio), to: fmtDay(i.fim) })}
      </p>
      <p className="oml-s" data-insights="history">
        {i.history.since ? t("historySince", { date: fmtDay(i.history.since) }) : t("historyNone")} {t("historyKeep")}
      </p>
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

      {i.vazio ? (
        <section className="oml-empty" data-insights-empty="">
          <h2 className="oml-h3">{t("emptyTitle")}</h2>
          <p className="oml-s">{t("empty")}</p>
        </section>
      ) : (
        <>
          <ViewsSection view={view} meta={meta} />

          <ActionsSection view={view} />

          <div className="oml-g2 oml-g-stack ins-two">
            <OriginsSection view={view} />

            <TermsSection view={view} fmtMes={fmtMes} />
          </div>
        </>
      )}

      <Trends i={i} t={t} n={n} idioma={idioma} fmtMes={fmtMes} />

      <p className="oml-s">{t("source")}</p>
    </div>
  );
}

function NotLinked({ name, t }: { name: string; t: InsightsT }) {
  return (
    <section className="oml-empty" data-insights="not-linked">
      <p className="oml-p">{name ? t("notLinked", { name }) : t("noBusiness")}</p>
      <Link prefetch={false} className="oml-btn2" href="/app/connections" data-connect-google="">
        {t("linkInConnections")}
      </Link>
    </section>
  );
}

export async function ProfileInsights({ estado, meta = "calls" }: { estado: InsightsState; meta?: Meta }) {
  const [t, language] = await Promise.all([getTranslations("app.insightsPerfil"), getLocale()]);
  if (estado.tipo === "conectado") return <Connected local={estado.local} i={estado.insights} meta={meta} t={t} idioma={language} />;
  if (estado.tipo === "sem_vinculo") return <NotLinked name={estado.local} t={t} />;
  const retry = estado.tipo === "erro" && ["api_desligada", "limite", "indisponivel", "recusado"].includes(estado.codigo);
  const title = estado.tipo === "desconectado" ? null : estado.tipo === "caiu" ? t("droppedTitle") : t(["api_desligada", "permissao", "recusado"].includes(estado.codigo) ? "refusedTitle" : "failedTitle");
  const lede = estado.tipo === "desconectado" ? t("connectLede") : estado.tipo === "caiu" ? t("dropped") : t(`errors.${estado.codigo}` as "errors.indisponivel");
  const card = (
    <section className="oml-empty" data-insights={estado.tipo}>
      {title ? <h2 className="oml-h3">{title}</h2> : null}
      <p className="oml-p">{lede}</p>
      {estado.tipo !== "desconectado" ? <p className="oml-s">{t("profile", { local: estado.local })}</p> : null}
      {retry ? <p className="oml-s">{t(estado.codigo === "api_desligada" ? "apiHint" : "retryHint")}</p> : null}
      {retry ? (
        <Link prefetch={false} className="oml-btn2" href="/app/insights" data-insights-retry="">
          {t("retry")}
        </Link>
      ) : (
        <a className="oml-btn" href={estado.oauth ? CONNECT : "/app/connections"} data-connect-google="">
          {t("connect")}
        </a>
      )}
    </section>
  );
  return card;
}
