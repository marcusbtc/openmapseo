import { Download, Plus } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { csvHref } from "@/features/agency/csv-href";
import { readFilter, locationsLink, options, sortLocations, paginate, summarizeLocations, filterLocations } from "@/features/agency/locations";
import { LocationsFilters } from "@/features/agency/locations-filters";
import { LocationsStats } from "@/features/agency/locations-stats";
import { readLocations } from "@/features/agency/locations-store";
import { LocationsTable } from "@/features/agency/locations-table";
import { NotInUseNotice } from "@/features/businesses/not-in-use";
import { locationsSummary } from "@/platform/google-business/locations-store";
import { screenTitle } from "@/demo/health";
import { currentScope } from "@/features/team/scope";
import { can } from "@/features/team/roles";
import Link from "@/ui/app/link";
import { PageHeader } from "@/ui/app/page-header";

import "@/features/agency/locations.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("locations")) } };
}

export default async function LocationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const e = await currentScope();
  if (!e) return null;
  const [sp, t, tb, locale] = await Promise.all([searchParams, getTranslations("app.locais"), getTranslations("app.business"), getLocale()]);
  const f = readFilter(sp);
  const managesBusinesses = can(e.papel, "gerirConta") && !e.perfis;
  const [all, googleList] = await Promise.all([readLocations(e.accountId, can(e.papel, "verTodos")), managesBusinesses ? locationsSummary(e.accountId) : null]);
  const filtered = sortLocations(filterLocations(all, f), f.ordem, locale);
  const { items, pagina, paginas } = paginate(filtered, f.pagina);
  const r = summarizeLocations(all);
  const rf = summarizeLocations(filtered);
  const cities = options(all, "cidade", locale);
  const groups = options(all, "grupo", locale);
  const num = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const filtering = !!(f.q || f.estado || f.cidade || f.grupo);
  const canMakeMain = can(e.papel, "gerirConta") && all.length > 1;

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

      {googleList ? <NotInUseNotice use={{ listed: googleList.total, inUse: googleList.usedItems }} /> : null}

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
          <LocationsStats t={t} locale={locale} num={num} filter={f} summary={r} />

          <section className="oml-card lc-card" aria-labelledby="lc-tabela">
            {all.length > 1 ? <LocationsFilters t={t} filter={f} summary={r} cities={cities} groups={groups} filtering={filtering} /> : null}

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
              <LocationsTable t={t} locale={locale} num={num} items={items} showGroup={groups.length > 0} showTeam={can(e.papel, "verTodos")} mainLabel={tb("main")} canMakeMain={canMakeMain} />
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
            {all.length > 1 ? <p className="oml-s">{t("openNote")}</p> : null}
          </section>
        </>
      )}
    </div>
  );
}
