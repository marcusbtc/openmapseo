import Link from "next/link";
import type { getTranslations } from "next-intl/server";

import { locationsLink, ORDERS, type LocationsFilter, type LocationsSummary } from "@/features/agency/locations";

type T = Awaited<ReturnType<typeof getTranslations<"app.locais">>>;

export function LocationsFilters({
  t,
  filter: f,
  summary: r,
  cities,
  groups,
  filtering,
}: {
  t: T;
  filter: LocationsFilter;
  summary: LocationsSummary;
  cities: string[];
  groups: string[];
  filtering: boolean;
}) {
  return (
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
  );
}
