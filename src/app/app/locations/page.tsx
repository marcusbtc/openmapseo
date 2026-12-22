import type { Metadata } from "next";
import Link from "next/link";
import { Activity, AlertTriangle, Download, MapPin, Plus, Star } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";

import { SwitchClient } from "@/features/team/switch-client";
import { csvHref } from "@/features/agency/csv-href";
import { readFilter, locationsLink, options, sortLocations, paginate, summarizeLocations, filterLocations, ORDERS, type LocationState } from "@/features/agency/locations";
import { readLocations } from "@/features/agency/locations-store";
import { screenTitle } from "@/demo/health";
import { currentScope } from "@/features/team/scope";
import { can } from "@/features/team/roles";
import { PageHeader } from "@/ui/app/page-header";

import "@/features/agency/locations.css";
import { dateFormatter } from "@/platform/i18n/dates";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("locations")) } };
}

const COLOR: Record<LocationState, string> = { ruim: "bad", atencao: "warn", ok: "ok", sem_leitura: "neutral" };

export default async function LocationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const e = await currentScope();
  if (!e) return null;
  const [sp, t, locale] = await Promise.all([searchParams, getTranslations("app.locais"), getLocale()]);
  const f = readFilter(sp);
  const all = await readLocations(e.accountId, can(e.papel, "verTodos"));
  const filtered = sortLocations(filterLocations(all, f), f.ordem, locale);
  const { items, pagina, paginas } = paginate(filtered, f.pagina);
  const r = summarizeLocations(all);
  const rf = summarizeLocations(filtered);
  const cities = options(all, "cidade", locale);
  const groups = options(all, "grupo", locale);
  const num = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const data = dateFormatter(locale, { day: "2-digit", month: "short" });
  const filtering = !!(f.q || f.estado || f.cidade || f.grupo);
  const attention = r.byState.ruim + r.byState.atencao;
  const canSwitch = can(e.papel, "escrever");

  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")}>
        {all.length > 0 && can(e.papel, "gerirConta") ? (
          <Link className="oml-btn oml-sm" href="/app/connections/businesses">
            <Plus size={15} strokeWidth={2} aria-hidden="true" />
            {t("addMore")}
          </Link>
        ) : null}
      </PageHeader>

      {all.length === 0 ? (
        <section className="oml-empty">
          <p className="oml-p">{e.perfis ? t("emptyMember") : t("emptyText")}</p>
          {e.perfis ? null : (
            <Link className="oml-btn" href="/app/connections/businesses">
              <Plus size={15} strokeWidth={2} aria-hidden="true" />
              {t("addMore")}
            </Link>
          )}
        </section>
      ) : (
        <>
          <section className="oml-g4 lc-stats" aria-label={t("summaryLabel")}>
            <div className="oml-tile" data-accent="true">
              <div className="oml-tile-head">
                <p className="oml-s">{t("kpiLocations")}</p>
                <span className="oml-tile-icon" aria-hidden="true">
                  <MapPin size={15} strokeWidth={1.8} />
                </span>
              </div>
              <p className="oml-num">{r.total.toLocaleString(locale)}</p>
              <p className="oml-s">{t("kpiRead", { n: r.lidos })}</p>
            </div>
            {r.averageHealth === null ? null : (
              <div className="oml-tile">
                <div className="oml-tile-head">
                  <p className="oml-s">{t("kpiHealth")}</p>
                  <span className="oml-tile-icon" aria-hidden="true">
                    <Activity size={15} strokeWidth={1.8} />
                  </span>
                </div>
                <p className="oml-num">{r.averageHealth}</p>
                <p className="oml-s">{t("kpiHealthNote")}</p>
              </div>
            )}
            {r.averageRating === null ? null : (
              <div className="oml-tile">
                <div className="oml-tile-head">
                  <p className="oml-s">{t("kpiRating")}</p>
                  <span className="oml-tile-icon" aria-hidden="true">
                    <Star size={15} strokeWidth={1.8} />
                  </span>
                </div>
                <p className="oml-num">{num.format(r.averageRating)}</p>
                <p className="oml-s">{t("kpiRatingNote", { n: r.avaliacoes.toLocaleString(locale) })}</p>
              </div>
            )}
            <Link className="oml-tile lc-tile-link" href={locationsLink(f, { q: "", estado: null, cidade: null, grupo: null, ordem: "precisa" })}>
              <div className="oml-tile-head">
                <p className="oml-s">{t("kpiAttention")}</p>
                <span className="oml-tile-icon" aria-hidden="true">
                  <AlertTriangle size={15} strokeWidth={1.8} />
                </span>
              </div>
              <p className="oml-num">{attention.toLocaleString(locale)}</p>
              <p className="oml-s">{t("kpiAttentionNote", { poor: r.byState.ruim, unread: r.byState.sem_leitura })}</p>
            </Link>
          </section>

          <section className="oml-card lc-card" aria-labelledby="lc-tabela">
            {all.length > 1 ? (
              <form className="lc-filters" method="get" action="/app/locations" role="search" aria-label={t("filtersLabel")}>
                <label className="oml-lb lc-filter lc-search">
                  {t("search")}
                  <input className="oml-in" type="search" name="q" defaultValue={f.q} placeholder={t("searchPlaceholder")} />
                </label>
                <label className="oml-lb lc-filter">
                  {t("status")}
                  <select className="oml-in" name="estado" defaultValue={f.estado ?? ""}>
                    <option value="">{t("all")}</option>
                    {(["ruim", "atencao", "sem_leitura", "ok"] as const).map((s) => (
                      <option key={s} value={s}>
                        {t(`state.${s}`)} ({r.byState[s]})
                      </option>
                    ))}
                  </select>
                </label>
                {cities.length > 1 ? (
                  <label className="oml-lb lc-filter">
                    {t("city")}
                    <select className="oml-in" name="cidade" defaultValue={f.cidade ?? ""}>
                      <option value="">{t("all")}</option>
                      {cities.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                {groups.length > 1 ? (
                  <label className="oml-lb lc-filter">
                    {t("group")}
                    <select className="oml-in" name="grupo" defaultValue={f.grupo ?? ""}>
                      <option value="">{t("all")}</option>
                      {groups.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                <label className="oml-lb lc-filter">
                  {t("sort")}
                  <select className="oml-in" name="ordem" defaultValue={f.ordem}>
                    {ORDERS.map((o) => (
                      <option key={o} value={o}>
                        {t(`order.${o}`)}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="oml-row lc-filters-actions">
                  <button type="submit" className="oml-btn2 oml-sm">
                    {t("apply")}
                  </button>
                  {filtering ? (
                    <Link className="oml-btn3 oml-sm" href={locationsLink(f, { q: "", estado: null, cidade: null, grupo: null })}>
                      {t("clear")}
                    </Link>
                  ) : null}
                </div>
              </form>
            ) : null}

            <div className="oml-row oml-sp lc-count">
              <h2 id="lc-tabela" className="oml-h3">
                {filtering ? t("countFiltered", { n: filtered.length, total: all.length }) : t("count", { n: all.length })}
              </h2>
              <span className="oml-row lc-count-end">
                {filtering && rf.averageHealth !== null ? <span className="oml-s">{t("filteredHealth", { n: rf.averageHealth })}</span> : null}
                <a className="oml-btn3 oml-sm" href={csvHref(f)} download>
                  <Download size={14} strokeWidth={1.8} aria-hidden="true" />
                  {t("export")}
                </a>
              </span>
            </div>

            {items.length === 0 ? (
              <p className="oml-s">{t("noMatch")}</p>
            ) : (
              <div className="oml-t-scroll">
                <table className="oml-t lc-t" data-locations="table">
                  <thead>
                    <tr>
                      <th scope="col">{t("colLocation")}</th>
                      <th scope="col">{t("colCity")}</th>
                      {groups.length ? <th scope="col">{t("colGroup")}</th> : null}
                      <th scope="col">{t("colStatus")}</th>
                      <th scope="col" className="lc-num">
                        {t("colHealth")}
                      </th>
                      <th scope="col" className="lc-num">
                        {t("colRating")}
                      </th>
                      <th scope="col">{t("colRead")}</th>
                      {can(e.papel, "verTodos") ? <th scope="col">{t("colTeam")}</th> : null}
                      <th scope="col">
                        <span className="cx-only-reader">{t("colActions")}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((l) => (
                      <tr key={l.id} data-main={l.principal ? "" : undefined}>
                        <td data-label={t("colLocation")}>
                          <span className="oml-col lc-local">
                            <span className="lc-strong">
                              {l.nome}
                              {l.principal ? <span className="oml-tag lc-current">{t("current")}</span> : null}
                            </span>
                            {l.categoria ? <span className="oml-s">{l.categoria}</span> : null}
                          </span>
                        </td>
                        <td data-label={t("colCity")}>{l.cidade ?? "—"}</td>
                        {groups.length ? <td data-label={t("colGroup")} className="oml-s">{l.grupo ?? "—"}</td> : null}
                        <td data-label={t("colStatus")}>
                          <span className="lc-badge" data-color={COLOR[l.estado]}>
                            <i aria-hidden="true" />
                            {t(`state.${l.estado}`)}
                          </span>
                        </td>
                        <td data-label={t("colHealth")} className="lc-num">
                          {l.saude === null ? (
                            <span className="oml-s">–</span>
                          ) : (
                            <span className="oml-col lc-health">
                              <span className="lc-strong">{l.saude}</span>
                              <span className="oml-bar lc-health-bar" aria-hidden="true">
                                <i style={{ width: `${l.saude}%` }} data-tone={COLOR[l.estado]} />
                              </span>
                            </span>
                          )}
                        </td>
                        <td data-label={t("colRating")} className="lc-num">
                          {l.nota === null ? (
                            <span className="oml-s">–</span>
                          ) : (
                            <span className="oml-col">
                              <span className="lc-strong lc-rating">
                                <Star size={13} fill="var(--color-star)" stroke="var(--color-star)" aria-hidden="true" />
                                {num.format(l.nota)}
                              </span>
                              <span className="oml-s">{t("reviews", { n: (l.avaliacoes ?? 0).toLocaleString(locale) })}</span>
                            </span>
                          )}
                        </td>
                        <td data-label={t("colRead")} className="oml-s">{l.lidaEm ? data.format(l.lidaEm) : t("never")}</td>
                        {can(e.papel, "verTodos") ? <td data-label={t("colTeam")} className="oml-s">{l.owners.length ? l.owners.join(", ") : "—"}</td> : null}
                        <td data-label={t("colActions")}>
                          <span className="oml-row lc-actions">
                            {l.principal ? (
                              <Link className="oml-btn2 oml-sm" href="/app/profile">
                                {t("open")}
                              </Link>
                            ) : canSwitch ? (
                              <SwitchClient perfilId={l.id} destination="/app/profile">
                                {t("open")}
                              </SwitchClient>
                            ) : null}
                            <Link className="oml-btn3 oml-sm" href={`/app?perfil=${encodeURIComponent(l.id)}`}>
                              {t("overview")}
                            </Link>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {paginas > 1 ? (
              <nav className="oml-row lc-pages" aria-label={t("pages")}>
                {pagina > 1 ? (
                  <Link className="oml-btn3 oml-sm" href={locationsLink(f, { pagina: pagina - 1 })}>
                    {t("prev")}
                  </Link>
                ) : null}
                <span className="oml-s">{t("pageOf", { n: pagina, total: paginas })}</span>
                {pagina < paginas ? (
                  <Link className="oml-btn3 oml-sm" href={locationsLink(f, { pagina: pagina + 1 })}>
                    {t("next")}
                  </Link>
                ) : null}
              </nav>
            ) : null}
            {canSwitch ? <p className="oml-s">{t("openNote")}</p> : null}
          </section>
        </>
      )}
    </div>
  );
}
