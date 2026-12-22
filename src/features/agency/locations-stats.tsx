import { Activity, AlertTriangle, MapPin, Star } from "lucide-react";
import Link from "next/link";
import type { getTranslations } from "next-intl/server";

import { locationsLink, type LocationsFilter, type LocationsSummary } from "@/features/agency/locations";

type T = Awaited<ReturnType<typeof getTranslations<"app.locais">>>;

export function LocationsStats({ t, locale, num, filter: f, summary: r }: { t: T; locale: string; num: Intl.NumberFormat; filter: LocationsFilter; summary: LocationsSummary }) {
  const attention = r.byState.ruim + r.byState.atencao;
  return (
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
  );
}
