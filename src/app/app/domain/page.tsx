import { FileText, Link2, Search, Shield, TrendingUp } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { MapTile, CardTop } from "@/features/reports/parts";
import { AnalyzeDomain, type AnalyzeTexts } from "@/features/domain/analyze-form";
import type { PageQuery } from "@/features/businesses/address";
import { businessScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";
import { screenTitle } from "@/demo/health";
import { analysisCost } from "@/features/domain/analyze";
import { readDomainState, type AnalysisView } from "@/features/domain/store";
import { dataDaApi, DOMAIN_COUNTRY_LIST, normalizeDomain } from "@/features/domain/read";
import { currentScope } from "@/features/team/scope";
import Link from "@/ui/app/link";
import { PageHeader } from "@/ui/app/page-header";

import "@/features/reports/reports.css";
import "@/features/reports/tools.css";
import "@/features/domain/domain.css";
import { dateFormatter } from "@/platform/i18n/dates";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("domain")) } };
}

type T = Awaited<ReturnType<typeof getTranslations<"app.domain">>>;

const TOP_ROWS = 10;

function analyzeTexts(t: T, balance: number, alreadyAnalyzed: boolean): AnalyzeTexts {
  return {
    domainLabel: t("domainLabel"),
    countryLabel: t("countryLabel"),
    countries: DOMAIN_COUNTRY_LIST.map((p) => ({ valor: p, rotulo: t(`countries.${p}`) })),
    botao: alreadyAnalyzed ? t("analyzeAgain") : t("analyze"),
    analyzing: t("analyzing"),
    custo: t("cost", { credits: analysisCost() }),
    saldo: t("balance", { balance }),
    topUp: t("topUp"),
    feito: t("done"),
    doneWithoutBacklinks: t("doneNoBacklinks"),
    repetido: t("repeated"),
    erroSaldo: t("errorBalance", { balance: "{balance}", cost: "{cost}" }),
    erroSemAcesso: t("errorNoAccess"),
    noSubscriptionError: t("errorNoSubscription"),
    domainError: t("errorDomain"),
    erroApi: t("errorApi"),
    erroInvalido: t("errorInvalid"),
  };
}

function path(url: string, domain: string): string {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    const rest = `${u.pathname}${u.search}` || "/";
    return host === domain ? rest : `${host}${rest}`;
  } catch {
    return url;
  }
}

function Tables({ a, t, locale }: { a: AnalysisView; t: T; locale: string }) {
  const n = new Intl.NumberFormat(locale);
  const day = dateFormatter(locale, { dateStyle: "medium" });
  const when = (v: string | null) => {
    const d = dataDaApi(v);
    return d ? day.format(d) : "—";
  };
  const backlinkRows = (items: NonNullable<AnalysisView["backlinks"]>["items"]) =>
    items.map((b) => (
      <tr key={`${b.domain}|${b.url}`}>
        <th scope="row">
          <a href={b.url} target="_blank" rel="noopener noreferrer nofollow" className="dom-link">
            {b.domain}
          </a>
          {b.target ? <span className="oml-s dom-target">→ {path(b.target, a.dominio)}</span> : null}
        </th>
        <td className="dom-anchor">{b.anchor || <span className="oml-s">{t("noAnchor")}</span>}</td>
        <td className="oml-mono dom-num">{b.strength ?? "—"}</td>
        <td>
          <span className={b.dofollow ? "oml-chip oml-ok" : "oml-chip"}>{b.dofollow ? "dofollow" : "nofollow"}</span>
        </td>
        <td className="oml-s">{when(b.firstSeen)}</td>
      </tr>
    ));
  const backlinkHead = (
    <thead>
      <tr>
        <th scope="col">{t("colFrom")}</th>
        <th scope="col">{t("colAnchor")}</th>
        <th scope="col" className="dom-num">{t("colStrength")}</th>
        <th scope="col">{t("colType")}</th>
        <th scope="col">{t("colFirstSeen")}</th>
      </tr>
    </thead>
  );
  return (
    <>
      <section className="oml-card cx-report-card-table" aria-labelledby="dom-paginas">
        <CardTop id="dom-paginas" titulo={t("pagesTitle")} nivel={2} icon={<FileText size={15} strokeWidth={1.85} />} />
        {!a.visao ? (
          <p className="oml-s">{t("partFailed")}</p>
        ) : a.visao.pages.length === 0 ? (
          <p className="oml-s">{t("pagesEmpty")}</p>
        ) : (
          <div className="oml-t-scroll" role="region" aria-label={t("pagesTitle")} tabIndex={0}>
            <table className="oml-t oml-t-min-s oml-t-rowhead oml-t-open dom-table">
              <thead>
                <tr>
                  <th scope="col">{t("colPage")}</th>
                  <th scope="col" className="dom-num">{t("colTraffic")}</th>
                  <th scope="col" className="dom-num">{t("colKeywords")}</th>
                  <th scope="col" className="dom-num">{t("colTop3")}</th>
                </tr>
              </thead>
              <tbody>
                {(() => {
                  const topPages = a.visao.pages.slice(0, TOP_ROWS);
                  const maxTraffic = Math.max(1, ...topPages.map((p) => p.traffic));
                  return topPages.map((p) => (
                    <tr key={p.url}>
                      <th scope="row">
                        <a href={p.url} target="_blank" rel="noopener noreferrer nofollow" className="dom-link">
                          {path(p.url, a.dominio)}
                        </a>
                      </th>
                      <td className="oml-mono dom-num dom-traffic-cell">
                        <span className="dom-traffic-bar-wrap">
                          <span className="dom-traffic-track" aria-hidden="true">
                            <span className="dom-traffic-fill" style={{ width: `${Math.min(100, Math.round((p.traffic / maxTraffic) * 100))}%` }} />
                          </span>
                          <span className="dom-traffic-val">{n.format(p.traffic)}</span>
                        </span>
                      </td>
                      <td className="oml-mono dom-num">{n.format(p.keywords)}</td>
                      <td className="oml-mono dom-num">{n.format(p.top3)}</td>
                    </tr>
                  ));
                })()}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="oml-card cx-report-card-table" aria-labelledby="dom-backlinks">
        <CardTop id="dom-backlinks" titulo={t("backlinksTitle")} nivel={2} icon={<Link2 size={15} strokeWidth={1.85} />}>
          {a.backlinks?.items.length ? <span className="oml-s">{t("backlinksCount", { n: a.backlinks.items.length })}</span> : null}
        </CardTop>
        {!a.backlinks ? (
          <p className="oml-s">{a.withoutSignature ? t("noSubscription") : t("partFailed")}</p>
        ) : a.backlinks.items.length === 0 ? (
          <p className="oml-s">{t("backlinksEmpty")}</p>
        ) : (
          <>
            <div className="oml-t-scroll" role="region" aria-label={t("backlinksTitle")} tabIndex={0}>
              <table className="oml-t oml-t-min-s oml-t-rowhead oml-t-open dom-table">
                {backlinkHead}
                <tbody>{backlinkRows(a.backlinks.items.slice(0, TOP_ROWS))}</tbody>
              </table>
            </div>
            {a.backlinks.items.length > TOP_ROWS ? (
              <details className="oml-fold oml-fold-line dom-more">
                <summary>{t("showMore", { n: a.backlinks.items.length - TOP_ROWS })}</summary>
                <div className="oml-t-scroll" role="region" aria-label={t("backlinksTitle")} tabIndex={0}>
                  <table className="oml-t oml-t-min-s oml-t-rowhead oml-t-open dom-table">
                    {backlinkHead}
                    <tbody>{backlinkRows(a.backlinks.items.slice(TOP_ROWS))}</tbody>
                  </table>
                </div>
              </details>
            ) : null}
          </>
        )}
      </section>
    </>
  );
}

export default async function DomainPage({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const query = await searchParams;
  const screen = await businessScreen("/app/domain", query);
  if (screen.notice) return screen.notice;
  const scope = await currentScope();
  if (!scope) return null;
  const [t, locale] = await Promise.all([getTranslations("app.domain"), getLocale()]);
  const request = typeof query.d === "string" ? query.d : null;
  const state = await readDomainState(scope.accountId, request, screen.business?.id ?? null);
  const a = state.atual;
  const n = new Intl.NumberFormat(locale);
  const usd = new Intl.NumberFormat(locale, { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  const data = dateFormatter(locale, { dateStyle: "medium", timeStyle: "short" });
  const day = dateFormatter(locale, { dateStyle: "medium" });
  const o = a?.visao?.organic ?? null;
  const b = a?.backlinks ?? null;
  const since = dataDaApi(b?.since ?? null);

  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")}>
        <BusinessSelect />
      </PageHeader>

      <section className={a ? "oml-card dom-card-form" : "oml-empty"} aria-label={t("formTitle")}>
        {a ? null : <p className="oml-p">{t("emptyText")}</p>}
        {!state.configured ? (
          <p className="oml-notice" data-tone="warn" role="note">
            {t("notConfigured")}
          </p>
        ) : null}
        <AnalyzeDomain key={state.profileId} profileId={state.profileId} t={analyzeTexts(t, state.saldo, a !== null)} configured={state.configured} dominioInicial={a?.dominio ?? normalizeDomain(request) ?? state.profileDomain ?? ""} paisInicial={a?.pais ?? state.profileCountry} />
        {state.recentes.length > 1 ? (
          <p className="oml-s dom-recent">
            {t("recentTitle")}
            {state.recentes.map((r) => (
              <Link key={r.dominio} href={`/app/domain?d=${encodeURIComponent(r.dominio)}`} className="dom-link" aria-current={r.dominio === a?.dominio ? "page" : undefined} title={day.format(r.feitaEm)}>
                {r.dominio}
              </Link>
            ))}
          </p>
        ) : null}
      </section>

      {!a ? null : (
        <>
          <p className="oml-s cx-tool-meta">{t("resultLine", { domain: a.dominio, country: t(`countries.${a.pais}`), when: data.format(a.feitaEm) })}</p>

          {o || b ? (
            <div className="oml-g4 cx-tool-stats">
              {b ? <MapTile rotulo={t("authorityLabel")} valor={`${b.authority}/100`} nota={t("authorityNote")} icon={<Shield size={15} strokeWidth={1.85} />} accent /> : null}
              {o ? <MapTile rotulo={t("trafficLabel")} valor={n.format(o.traffic)} nota={t("trafficNote", { value: usd.format(o.usdValue) })} icon={<TrendingUp size={15} strokeWidth={1.85} />} /> : null}
              {o ? <MapTile rotulo={t("keywordsLabel")} valor={n.format(o.keywords)} nota={t("keywordsNote", { top3: n.format(o.top3), top10: n.format(o.top10) })} icon={<Search size={15} strokeWidth={1.85} />} /> : null}
              {b ? <MapTile rotulo={t("refDomainsLabel")} valor={n.format(b.domains)} nota={t("refDomainsNote", { backlinks: n.format(b.backlinks) })} icon={<Link2 size={15} strokeWidth={1.85} />} /> : null}
            </div>
          ) : null}

          {o || b ? (
            <ul className="dom-facts" aria-label={t("factsLabel")}>
              {[
                o ? { text: t("factMovement", { gained: n.format(o.newKeywords), lost: n.format(o.lostKeywords) }) } : null,
                o && o.paidKeywords > 0 ? { text: t("factPaid", { n: n.format(o.paidKeywords) }) } : null,
                b ? { text: t("factNofollow", { n: n.format(b.nofollowDomains) }) } : null,
                b && b.broken > 0 ? { text: t("factBroken", { n: n.format(b.broken) }) } : null,
                b && b.spam !== null ? { text: t("factSpam", { n: b.spam }), tone: b.spam >= 60 ? "bad" : b.spam >= 30 ? "warn" : undefined } : null,
                since ? { text: t("factSince", { when: day.format(since) }) } : null,
              ]
                .filter((item): item is { text: string; tone?: "warn" | "bad" } => Boolean(item))
                .map((fact) => (
                  <li key={fact.text} className={fact.tone ? `oml-chip oml-${fact.tone}` : "oml-chip"}>
                    {fact.text}
                  </li>
                ))}
            </ul>
          ) : null}

          <Tables a={a} t={t} locale={locale} />

          {state.history.length > 1 ? (
            <details className="oml-fold oml-fold-box">
              <summary>{t("historyTitle")}</summary>
              <div className="oml-t-scroll" role="region" aria-label={t("historyTitle")} tabIndex={0}>
                <table className="oml-t oml-t-min-s oml-t-rowhead oml-t-open dom-table">
                  <thead>
                    <tr>
                      <th scope="col">{t("colDate")}</th>
                      <th scope="col" className="dom-num">{t("trafficLabel")}</th>
                      <th scope="col" className="dom-num">{t("keywordsLabel")}</th>
                      <th scope="col" className="dom-num">{t("authorityLabel")}</th>
                      <th scope="col" className="dom-num">{t("refDomainsLabel")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.history.map((h) => (
                      <tr key={h.feitaEm.toISOString()}>
                        <th scope="row">{data.format(h.feitaEm)}</th>
                        <td className="oml-mono dom-num">{h.trafego === null ? "—" : n.format(h.trafego)}</td>
                        <td className="oml-mono dom-num">{h.palavras === null ? "—" : n.format(h.palavras)}</td>
                        <td className="oml-mono dom-num">{h.autoridade ?? "—"}</td>
                        <td className="oml-mono dom-num">{h.dominios === null ? "—" : n.format(h.dominios)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          ) : null}
        </>
      )}

      <details className="oml-fold oml-fold-box">
        <summary>{t("readTitle")}</summary>
        <p className="oml-s">{t("readText")}</p>
      </details>
    </div>
  );
}
