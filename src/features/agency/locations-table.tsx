import { Star } from "lucide-react";
import Link from "next/link";
import type { getTranslations } from "next-intl/server";

import type { LocationRow, LocationState } from "@/features/agency/locations";
import { SwitchClient } from "@/features/team/switch-client";
import { dateFormatter } from "@/platform/i18n/dates";

type T = Awaited<ReturnType<typeof getTranslations<"app.locais">>>;

const COLOR: Record<LocationState, string> = { ruim: "bad", atencao: "warn", ok: "ok", sem_leitura: "neutral" };

export function LocationsTable({
  t,
  locale,
  num,
  items,
  showGroup,
  showTeam,
  canSwitch,
}: {
  t: T;
  locale: string;
  num: Intl.NumberFormat;
  items: LocationRow[];
  showGroup: boolean;
  showTeam: boolean;
  canSwitch: boolean;
}) {
  const data = dateFormatter(locale, { day: "2-digit", month: "short" });
  return (
    <div className="oml-t-scroll">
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
                    {l.nome}
                    {l.principal ? <span className="oml-tag lc-current">{t("current")}</span> : null}
                  </span>
                  {l.categoria ? <span className="oml-s">{l.categoria}</span> : null}
                </span>
              </td>
              <td data-label={t("colCity")}>{l.cidade ?? "—"}</td>
              {showGroup ? <td data-label={t("colGroup")} className="oml-s">{l.grupo ?? "—"}</td> : null}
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
              {showTeam ? <td data-label={t("colTeam")} className="oml-s">{l.owners.length ? l.owners.join(", ") : "—"}</td> : null}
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
  );
}
