import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { EmptyCard, MapTile, ButtonLink, CardTop } from "@/features/reports/parts";
import { screenTitle } from "@/demo/health";
import { searchConsoleState, type SearchConsoleState } from "@/platform/google-business/search-console";
import type { ScData } from "@/platform/google-business/search-console-api";
import { siteDomain } from "@/features/reports/format";
import { businessSummary } from "@/features/reports/profile";

import "@/features/reports/reports.css";
import "@/features/reports/tools.css";
import type { PageQuery } from "@/features/businesses/address";
import { businessScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";
import { currentScope } from "@/features/team/scope";
import { PageHeader } from "@/ui/app/page-header";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("searchConsole")) } };
}

const CONNECT = "/api/app/connect/google-empresa";
type T = Awaited<ReturnType<typeof getTranslations<"app.searchConsole">>>;

function path(url: string): string {
  try {
    const u = new URL(url);
    return u.pathname === "/" ? u.hostname.replace(/^www\./, "") : `${u.pathname}${u.search}`;
  } catch {
    return url;
  }
}

function Notice({ estado, t, site }: { estado: Exclude<SearchConsoleState, { tipo: "conectado" }>; t: T; site: string | null }) {
  const connectButton = (oauth: boolean) => ({ href: oauth ? CONNECT : "/app/connections", rotulo: oauth ? t("connect") : t("openConnections"), principal: true });
  switch (estado.tipo) {
    case "desconectado":
      return <EmptyCard titulo={t("connectTitle")} texto={t("connectText")} acao={{ href: "/app/connections", rotulo: t("openConnections"), principal: true }} />;
    case "caiu":
      return <EmptyCard titulo={t("droppedTitle")} texto={t("droppedText", { local: estado.local })} acao={connectButton(estado.oauth)} />;
    case "sem_escopo":
      return <EmptyCard titulo={t("scopeTitle")} texto={t("scopeText", { local: estado.local })} acao={connectButton(estado.oauth)} />;
    case "sem_site":
      return <EmptyCard titulo={t("noSite")} texto={t("noSiteText")} acao={{ href: "/app/profile", rotulo: t("openProfile"), principal: true }} />;
    case "sem_propriedade":
      return (
        <section className="oml-empty">
          <h2 className="oml-h3">{t("noPropertyTitle", { site: site ?? estado.site })}</h2>
          <p className="oml-s">{t("noPropertyText")}</p>
          {estado.properties.length ? (
            <p className="oml-s cx-report-font">
              {t("noPropertyList")} <span className="oml-mono">{estado.properties.join(" · ")}</span>
            </p>
          ) : null}
          <a href="https://search.google.com/search-console" target="_blank" rel="noopener noreferrer" className="oml-btn oml-sm">
            {t("openSearchConsole")}
          </a>
        </section>
      );
    case "erro": {
      const key = estado.codigo === "api_desligada" || estado.codigo === "limite" || estado.codigo === "indisponivel" ? estado.codigo : "outro";
      return <EmptyCard titulo={t("errorTitle")} texto={t(`error.${key}`)} />;
    }
  }
}

function Variation({ atual, anterior, t, idioma, inverse = false }: { atual: number; anterior: number; t: T; idioma: string; inverse?: boolean }) {
  if (!anterior) return <>{null}</>;
  const v = ((atual - anterior) / anterior) * 100;
  if (Math.abs(v) < 0.05) return <>{t("noChange")}</>;
  const good = inverse ? v < 0 : v > 0;
  return <span className={good ? "oml-ok" : "oml-bad"}>{t("change", { v: `${v > 0 ? "+" : "−"}${Math.abs(v).toLocaleString(idioma, { maximumFractionDigits: 1 })}%` })}</span>;
}

function Weeks({ dados, t, idioma }: { dados: ScData; t: T; idioma: string }) {
  const max = Math.max(1, ...dados.weeks.map((s) => s.cliques));
  const day = new Intl.DateTimeFormat(idioma, { day: "numeric", month: "short", timeZone: "UTC" });
  return (
    <ol
      className="cx-console-bars"
      aria-label={t("chartLabel")}
      style={{ gridTemplateColumns: `repeat(${Math.max(1, dados.weeks.length)}, minmax(0, 1fr))` }}
    >
      {dados.weeks.map((s) => {
        const date = day.format(new Date(`${s.inicio}T00:00:00Z`));
        return (
          <li key={s.inicio} title={t("weekOf", { date, n: s.cliques.toLocaleString(idioma) })}>
            <span className="cx-console-bar" style={{ height: `${Math.max(2, (s.cliques / max) * 100)}%` }} aria-hidden="true" />
            <span className="cx-only-reader">{t("weekOf", { date, n: s.cliques.toLocaleString(idioma) })}</span>
            <span className="oml-s cx-console-date" aria-hidden="true">
              {date}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Connected({ dados, t, idioma, exemplo = false }: { dados: ScData; t: T; idioma: string; exemplo?: boolean }) {
  const n = (v: number) => Math.round(v).toLocaleString(idioma);
  const pct = (v: number) => `${(v * 100).toLocaleString(idioma, { maximumFractionDigits: 1 })}%`;
  const pos = (v: number) => v.toLocaleString(idioma, { maximumFractionDigits: 1 });
  const day = new Intl.DateTimeFormat(idioma, { dateStyle: "medium", timeZone: "UTC" });
  const { totals: a, anterior: b } = dados;
  return (
    <>
      <p className="oml-s cx-report-font">
        {t("property")} <span className="oml-mono">{dados.property}</span> ·{" "}
        {t("period", { start: day.format(new Date(`${dados.periodo.inicio}T00:00:00Z`)), end: day.format(new Date(`${dados.periodo.fim}T00:00:00Z`)) })}
      </p>

      <div className="oml-g4 cx-tool-stats">
        <MapTile rotulo={t("clicksLabel")} valor={n(a.cliques)} nota={<Variation atual={a.cliques} anterior={b.cliques} t={t} idioma={idioma} />} />
        <MapTile rotulo={t("shownLabel")} valor={n(a.impressions)} nota={<Variation atual={a.impressions} anterior={b.impressions} t={t} idioma={idioma} />} />
        <MapTile rotulo={t("ctrLabel")} valor={pct(a.ctr)} nota={t("ctrNote")} />
        {a.impressions ? <MapTile rotulo={t("positionLabel")} valor={pos(a.posicao)} nota={b.impressions ? <Variation atual={a.posicao} anterior={b.posicao} t={t} idioma={idioma} inverse /> : t("positionNote")} /> : null}
      </div>

      <section className="oml-card" aria-labelledby="sc-semanas">
        <CardTop id="sc-semanas" titulo={t("chartTitle")} nivel={2}>
          <span className="oml-s">{t("chartRange")}</span>
        </CardTop>
        <Weeks dados={dados} t={t} idioma={idioma} />
      </section>

      <div className="oml-g2">
        <section className="oml-card cx-report-card-table" aria-labelledby="sc-buscas">
          <CardTop id="sc-buscas" titulo={t("queriesTitle")} nivel={2}>
            <ButtonLink href="/app/keywords">{t("queriesLink")}</ButtonLink>
          </CardTop>
          {dados.buscas.length ? (
            <div className="oml-t-scroll" role="region" aria-label={t("queriesTitle")} tabIndex={0}>
              <table className="oml-t">
                <thead>
                  <tr>
                    <th scope="col">{t("colSearch")}</th>
                    <th scope="col">{t("colClicks")}</th>
                    <th scope="col">{t("colShown")}</th>
                    <th scope="col">{t("colSpot")}</th>
                    <th scope="col">{t("colChange")}</th>
                  </tr>
                </thead>
                <tbody>
                  {dados.buscas.map((q) => {
                    const d = q.positionBefore === null ? null : Math.round((q.positionBefore - q.posicao) * 10) / 10;
                    return (
                      <tr key={q.busca}>
                        <th scope="row">{q.busca}</th>
                        <td>{n(q.cliques)}</td>
                        <td>{n(q.impressions)}</td>
                        <td>{pos(q.posicao)}</td>
                        <td className={d === null || d === 0 ? "" : d > 0 ? "oml-ok" : "oml-bad"}>
                          {d === null ? t("spotNew") : d === 0 ? "—" : t(d > 0 ? "spotUp" : "spotDown", { n: pos(Math.abs(d)) })}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="oml-empty oml-inline">{t("queriesEmpty")}</p>
          )}
        </section>
        <section className="oml-card cx-report-card-table" aria-labelledby="sc-paginas">
          <CardTop id="sc-paginas" titulo={t("pagesTitle")} nivel={2}>
            <ButtonLink href="/app/site-audit">{t("pagesLink")}</ButtonLink>
          </CardTop>
          {dados.paginas.length ? (
            <div className="oml-t-scroll" role="region" aria-label={t("pagesTitle")} tabIndex={0}>
              <table className="oml-t">
                <thead>
                  <tr>
                    <th scope="col">{t("colPage")}</th>
                    <th scope="col">{t("colClicks")}</th>
                    <th scope="col">{t("colShown")}</th>
                    <th scope="col">{t("colSpot")}</th>
                  </tr>
                </thead>
                <tbody>
                  {dados.paginas.map((p) => (
                    <tr key={p.pagina}>
                      <th scope="row" className="oml-mono cx-report-font">
                        {exemplo ? (
                          path(p.pagina)
                        ) : (
                          <a href={p.pagina} target="_blank" rel="noopener noreferrer nofollow">
                            {path(p.pagina)}
                          </a>
                        )}
                      </th>
                      <td>{n(p.cliques)}</td>
                      <td>{n(p.impressions)}</td>
                      <td>{pos(p.posicao)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="oml-empty oml-inline">{t("pagesEmpty")}</p>
          )}
        </section>
      </div>

      <section className="oml-card">
        <h2 className="oml-h3">{t("worthTitle")}</h2>
        {dados.highlights.length ? (
          <ul className="cx-report-list">
            {dados.highlights.map((d) => (
              <li key={`${d.tipo}:${d.busca}`} className="oml-li">
                <span className="oml-s">
                  {d.tipo === "pouco_clique"
                    ? t("worth.pouco_clique", { search: d.busca, n: n(d.impressions), pos: pos(d.posicao), ctr: pct(d.ctr) })
                    : t("worth.perdeu_posicao", { search: d.busca, before: pos(d.positionBefore ?? 0), pos: pos(d.posicao) })}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="oml-s">{t("worthEmpty")}</p>
        )}
      </section>
    </>
  );
}

export default async function SearchConsolePage({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const screen = await businessScreen("/app/search-console", await searchParams);
  if (screen.notice) return screen.notice;
  const scope = await currentScope();
  if (!scope) return null;
  const [t, language] = await Promise.all([getTranslations("app.searchConsole"), getLocale()]);
  const profile = await businessSummary(scope.accountId, screen.business?.id ?? null);
  const site = siteDomain(profile?.site);
  const state = await searchConsoleState(scope.accountId, profile?.site ?? null);

  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")}>
        <BusinessSelect />
      </PageHeader>
      {state.tipo === "conectado" ? (
        <Connected dados={state.dados} t={t} idioma={language} />
      ) : (
        <Notice estado={state} t={t} site={site} />
      )}
    </div>
  );
}
