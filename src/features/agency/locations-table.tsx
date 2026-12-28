import { Star } from "lucide-react";
import type { getTranslations } from "next-intl/server";

import type { LocationRow, LocationState } from "@/features/agency/locations";
import { withBusiness } from "@/ui/app/business-address";
import { MakeMain } from "@/features/businesses/make-main";
import { dateFormatter } from "@/platform/i18n/dates";
import Link from "@/ui/app/link";
import { TableScroll } from "@/ui/app/table-scroll";

type T = Awaited<ReturnType<typeof getTranslations<"app.locais">>>;

const COLOR: Record<LocationState, string> = { ruim: "bad", atencao: "warn", ok: "ok", sem_leitura: "neutral" };

export function LocationsTable({
  t,
  locale,
  num,
  items,
  showGroup,
  showTeam,
  mainLabel,
  canMakeMain,
}: {
  t: T;
  locale: string;
  num: Intl.NumberFormat;
  items: LocationRow[];
  showGroup: boolean;
  showTeam: boolean;
  mainLabel: string;
  canMakeMain: boolean;
}) {
  const data = dateFormatter(locale, { day: "2-digit", month: "short" });
  return (
    <TableScroll label={t("colLocation")}>
      <table className="oml-t lc-t" data-locations="table">
        <thead>
          <tr>
            <th scope="col">{t("colLocation")}</th>
            <th scope="col">{t("colCity")}</th>
            {showGroup ? <th scope="col">{t("colGroup")}</th> : null}
            <th scope="col">{t("colStatus")}</th>
            <th scope="col" className="lc-num">
              {t("colHealth")}
            </th>
            <th scope="col" className="lc-num">
              {t("colRating")}
            </th>
            <th scope="col">{t("colRead")}</th>
            {showTeam ? <th scope="col">{t("colTeam")}</th> : null}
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
                    {l.name}
                    {l.principal ? <span className="oml-tag lc-current">{mainLabel}</span> : null}
                  </span>
                  {l.category ? <span className="oml-s">{l.category}</span> : null}
                </span>
              </td>
              <td data-label={t("colCity")}>{l.city ?? "—"}</td>
              {showGroup ? <td data-label={t("colGroup")} className="oml-s">{l.group ?? "—"}</td> : null}
              <td data-label={t("colStatus")}>
                <span className="lc-badge" data-color={COLOR[l.state]}>
                  <i aria-hidden="true" />
                  {t(`state.${l.state}`)}
                </span>
              </td>
              <td data-label={t("colHealth")} className="lc-num">
                {l.health === null ? (
                  <span className="oml-s">–</span>
                ) : (
                  <span className="oml-col lc-health">
                    <span className="lc-strong">{l.health}</span>
                    <span className="oml-bar lc-health-bar" aria-hidden="true">
                      <i style={{ width: `${l.health}%` }} data-tone={COLOR[l.state]} />
                    </span>
                  </span>
                )}
              </td>
              <td data-label={t("colRating")} className="lc-num">
                {l.rating === null ? (
                  <span className="oml-s">–</span>
                ) : (
                  <span className="oml-col">
                    <span className="lc-strong lc-rating">
                      <Star size={16} fill="var(--color-star)" stroke="var(--color-star)" aria-hidden="true" />
                      {num.format(l.rating)}
                    </span>
                    <span className="oml-s">{t("reviews", { n: (l.reviewCount ?? 0).toLocaleString(locale) })}</span>
                  </span>
                )}
              </td>
              <td data-label={t("colRead")} className="oml-s">{l.readAt ? data.format(l.readAt) : t("never")}</td>
              {showTeam ? <td data-label={t("colTeam")} className="oml-s">{l.owners.length ? l.owners.join(", ") : "—"}</td> : null}
              <td data-label={t("colActions")}>
                <span className="oml-row lc-actions">
                  <Link className="oml-btn2 oml-sm" href={withBusiness("/app/profile", l.id)}>
                    {t("open")}
                  </Link>
                  <Link className="oml-btn3 oml-sm" href={`/app?perfil=${encodeURIComponent(l.id)}`}>
                    {t("overview")}
                  </Link>
                  {canMakeMain && !l.principal ? <MakeMain businessId={l.id} name={l.name} /> : null}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableScroll>
  );
}
