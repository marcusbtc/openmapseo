import { activeDiscount } from "@/features/billing/discount";
import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

import { EmptyCard, MapTile } from "@/features/reports/parts";
import { TrackRank } from "@/features/organic-rank/track-button";
import { clientGuard } from "@/features/team/guard";
import { screenTitle } from "@/demo/health";
import { CURRENT_PRICE } from "@/features/gbp/prices";
import { readRankState } from "@/features/organic-rank/store";
import { urlPath, ehPais, band, change, DEPTH, summarize, suggestKeywords, type Pais, type Point } from "@/features/organic-rank/read";
import { requireUser } from "@/platform/auth/session";
import { PageHeader } from "@/ui/app/page-header";

import "@/features/reports/reports.css";
import "@/features/reports/tools.css";
import { dateFormatter } from "@/platform/i18n/dates";

export const dynamic = "force-dynamic";

const LANGUAGE_COUNTRY: Record<string, Pais> = { "pt-BR": "BR", es: "MX", en: "US" };

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("rankings")) } };
}

function History({ pontos, rotulo }: { pontos: Point[]; rotulo: string }) {
  if (pontos.length < 2) return <span className="oml-s">—</span>;
  const width = 96;
  const height = 28;
  const background = DEPTH + 1;
  const step = width / (pontos.length - 1);
  const y = (p: number | null) => 2 + ((Math.min(p ?? background, background) - 1) / (background - 1)) * (height - 4);
  const path = pontos.map((p, i) => `${i ? "L" : "M"}${(i * step).toFixed(1)} ${y(p.posicao).toFixed(1)}`).join(" ");
  const last = pontos[pontos.length - 1];
  return (
    <svg className="cx-position-row" width={width} height={height} viewBox={`-2 0 ${width + 4} ${height}`} role="img" aria-label={rotulo}>
      <path d={path} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={(pontos.length - 1) * step} cy={y(last.posicao)} r="2.5" fill="currentColor" />
    </svg>
  );
}

export default async function RankPage() {
  const lockout = await clientGuard();
  if (lockout) return lockout;
  const [user, t, locale] = await Promise.all([requireUser(), getTranslations("app.rankings"), getLocale()]);
  const state = await readRankState(user.accountId);
  const profile = state.perfil;
  const city = profile?.city?.trim() || null;
  const summary = summarize(state.linhas);
  const has = summary.palavras > 0;
  const day = dateFormatter(locale, { day: "numeric", month: "short", year: "numeric" });
  const dayHour = dateFormatter(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const outside = t("outside", { max: DEPTH });
  const rankText = (p: number | null) => (p === null ? outside : `${p}`);

  const initialKeywords = state.ultimas.palavras.length
    ? state.ultimas.palavras
    : suggestKeywords([String(t.raw("suggest.one")), String(t.raw("suggest.two")), String(t.raw("suggest.three"))], profile?.category ?? null, city);
  const initialCountry: Pais = state.ultimas.pais ?? (ehPais(LANGUAGE_COUNTRY[locale]) ? LANGUAGE_COUNTRY[locale] : "BR");

  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")} />

      {!profile ? (
        <EmptyCard titulo={t("noProfileTitle")} texto={t("noProfileText")} acao={{ href: "/app/profile", rotulo: t("noProfileAction"), principal: true }} />
      ) : !state.dominio ? (
        <EmptyCard
          titulo={state.sharedSite ? t("sharedSiteTitle") : t("noSiteTitle")}
          texto={state.sharedSite ? t("sharedSiteText", { site: state.sharedSite }) : t("noSiteText")} acao={{ href: "/app/profile", rotulo: t("noSiteAction"), principal: true }} />
      ) : (
        <>
          <p className="oml-s cx-report-font">
            {t("profileLine", { name: profile.name })} · <span className="oml-mono">{state.dominio}</span>
            {has && state.linhas[0] ? ` · ${t("lastCheck", { when: day.format(state.linhas[0].feitaEm) })}` : null}
          </p>

          {has ? (
            <div className="oml-g4 cx-tool-stats">
              <MapTile rotulo={t("keywordsTile")} valor={summary.palavras} nota={t("keywordsTileNote", { outside: summary.fora, max: DEPTH })} />
              {summary.media === null ? null : <MapTile rotulo={t("averageLabel")} valor={number.format(summary.media)} nota={t("averageNote")} />}
              <MapTile rotulo={t("top3Label")} valor={summary.top3} nota={t("top10Note", { n: summary.top10 })} />
              <MapTile rotulo={t("movedLabel")} valor={`+${summary.rose} / −${summary.dropped}`} nota={t("movedNote")} />
            </div>
          ) : null}

          <TrackRank
            perfilId={profile.id}
            initialKeywords={initialKeywords}
            initialCountry={initialCountry}
            initialDevice={state.ultimas.dispositivo ?? "mobile"}
            unitPrice={CURRENT_PRICE.posicaoOrganica}
            discount={activeDiscount(new Date())}
            saldo={state.saldo}
            configured={state.configured}
            dominio={state.dominio}
            empty={has ? undefined : t("tableEmpty")}
          />

          {has ? (
            <section className="oml-card cx-report-card-table">
              <div className="oml-t-scroll" role="region" aria-label={t("tableLabel")} tabIndex={0}>
                <table className="oml-t oml-t-min-xl">
                  <thead>
                    <tr>
                      <th scope="col">{t("colKeyword")}</th>
                      <th scope="col">{t("colPosition")}</th>
                      <th scope="col">{t("colChange")}</th>
                      <th scope="col">{t("colBest")}</th>
                      <th scope="col">{t("colPage")}</th>
                      <th scope="col">{t("colAhead")}</th>
                      <th scope="col">{t("colHistory")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.linhas.map((l) => {
                      const m = change(l.atual.rank, l.anterior);
                      const path = urlPath(l.atual.url);
                      return (
                        <tr key={`${l.palavra}|${l.pais}|${l.dispositivo}`}>
                          <td>
                            <div className="oml-col cx-report-text">
                              <span>{l.palavra}</span>
                              <span className="oml-s">
                                {t(`countries.${l.pais}`)} · {t(`devices.${l.dispositivo}`)} · {day.format(l.feitaEm)}
                              </span>
                            </div>
                          </td>
                          <td>
                            {l.atual.rank !== null ? (
                              <span className={`oml-pin oml-${band(l.atual.rank)}`}>{l.atual.rank}</span>
                            ) : (
                              <span className="oml-s cx-position-short">{outside}</span>
                            )}
                          </td>
                          <td className={`cx-position-short${m ? (m.tipo === "subiu" || m.tipo === "entrou" ? " oml-ok" : " oml-bad") : ""}`}>
                            {m === null
                              ? "—"
                              : m.tipo === "subiu"
                                ? t("up", { n: m.houses })
                                : m.tipo === "caiu"
                                  ? t("down", { n: m.houses })
                                  : m.tipo === "entrou"
                                    ? t("entered")
                                    : t("left")}
                          </td>
                          <td className="cx-position-short">{l.best ?? "—"}</td>
                          <td className="cx-position-page">
                            {l.atual.url && path ? (
                              <a href={l.atual.url} target="_blank" rel="noopener noreferrer nofollow" title={l.atual.title ?? undefined}>
                                {path}
                              </a>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td>{l.atual.ahead.length ? l.atual.ahead.map((f) => f.domain).join(", ") : "—"}</td>
                          <td>
                            <History
                              pontos={l.history}
                              rotulo={t("historyLabel", { keyword: l.palavra, positions: l.history.map((p) => rankText(p.posicao)).join(", ") })}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          {state.runs.length ? (
            <section className="oml-card" aria-labelledby="pos-tendencia">
              <h2 id="pos-tendencia" className="oml-h3">
                {t("trendTitle")}
              </h2>
              <ul className="cx-report-list">
                {state.runs.map((r) => (
                  <li key={r.run} className="oml-li">
                    <span className="oml-s">{dayHour.format(r.feitaEm)}</span>
                    <span className="oml-s">
                      {t(`countries.${r.pais}`)} · {t(`devices.${r.dispositivo}`)} · {t("trendRow", { found: r.achadas, total: r.readItems })}
                      {r.achadas ? ` · ${t("trendAverage", { average: number.format(Math.round((r.positionSum / r.achadas) * 10) / 10) })}` : null}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <details className="oml-fold oml-fold-box">
            <summary>{t("readTitle")}</summary>
            <p className="oml-s">{t("readText", { max: DEPTH })}</p>
            <p className="oml-s">
              {t("sourcePrefix")} <Link href="/app/keywords">{t("sourceLink")}</Link> · <Link href="/app/grid">{t("gridLink")}</Link>
            </p>
          </details>
        </>
      )}
    </div>
  );
}
