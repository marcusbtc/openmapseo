import Link from "next/link";

import { WhenBilling } from "@/features/credits/when-billing";
import { AskManager, OpenOnly } from "@/ui/app/opens";
import { PageHeader } from "@/ui/app/page-header";
import { TableScroll } from "@/ui/app/table-scroll";

import { CheckNowButton } from "./controls";
import type { ProtectionOverview, ProtectionSummary } from "./overview";
import { dateText, reasonText, type Translate } from "./values";

function statusTag(t: Translate, p: ProtectionSummary) {
  if (p.status === "paused") return <span className="oml-chip" data-tone="warn">{p.pauseReason === "balance" ? t("pausedBalance") : t("status.paused")}</span>;
  if (p.status === "on") return <span className="oml-chip" data-tone="ok">{t("status.on")}</span>;
  return <span className="oml-tag">{t(p.status === "off" ? "status.off" : "status.none")}</span>;
}

export function ProtectionScreen({ t, overview, locale, canEdit, balance, prices }: { t: Translate; overview: ProtectionOverview; locale: string; canEdit: boolean; balance: number; prices: { base: number; auto: number } }) {
  const protectedOnes = overview.profiles.filter((p) => p.status === "on");
  const open = protectedOnes.reduce((sum, p) => sum + p.openChanges, 0);
  const monthly = protectedOnes.reduce((sum, p) => sum + p.monthlyCredits, 0);
  const number = new Intl.NumberFormat(locale);
  const header = (
    <PageHeader title={t("title")} lede={t("lede")}>
      {canEdit && overview.connected && protectedOnes.length ? <CheckNowButton /> : null}
    </PageHeader>
  );

  if (!overview.connected || overview.profiles.length === 0) {
    const noGoogle = !overview.connected;
    return (
      <div className="oml-page pp" data-protection="list">
        {header}
        <section className="oml-empty" data-protection="empty">
          <p className="oml-p">{noGoogle ? t("emptyNoGoogle") : t("emptyNoProfiles")}</p>
          <OpenOnly to={noGoogle ? "/app/connections" : "/app/locations"} instead={<AskManager className="oml-s" />}>
            <Link className="oml-btn" href={noGoogle ? "/app/connections" : "/app/locations"}>
              {noGoogle ? t("connect") : t("openLocations")}
            </Link>
          </OpenOnly>
        </section>
      </div>
    );
  }

  return (
    <div className="oml-page pp" data-protection="list">
      {header}
      <section className="pp-stats" aria-label={t("summaryLabel")}>
        <div className="oml-tile">
          <p className="oml-s">{t("kpiProtected")}</p>
          <p className="oml-num" data-protection="protected-count">
            {number.format(protectedOnes.length)}
          </p>
        </div>
        <div className="oml-tile">
          <p className="oml-s">{t("kpiOpen")}</p>
          <p className="oml-num" data-protection="open-count">
            {number.format(open)}
          </p>
        </div>
        <WhenBilling>
          <div className="oml-tile">
            <p className="oml-s">{t("kpiTotal")}</p>
            <p className="oml-num">{number.format(monthly)}</p>
            <p className="oml-s">{t("balance", { balance })}</p>
          </div>
        </WhenBilling>
      </section>
      <section className="oml-card" aria-labelledby="pp-table">
        <h2 id="pp-table" className="oml-h3">
          {t("tableTitle")}
        </h2>
        <WhenBilling>
          <p className="oml-s">{t("priceNote", { credits: prices.base, autoCredits: prices.auto })}</p>
        </WhenBilling>
        <TableScroll labelledBy="pp-table">
          <table className="oml-t">
            <thead>
              <tr>
                <th scope="col">{t("colBusiness")}</th>
                <th scope="col">{t("colStatus")}</th>
                <th scope="col">{t("colLastCheck")}</th>
                <th scope="col">{t("colOpen")}</th>
                <WhenBilling>
                  <th scope="col">{t("colCredits")}</th>
                </WhenBilling>
                <th scope="col">{t("colActions")}</th>
              </tr>
            </thead>
            <tbody>
              {overview.profiles.map((p, index) => {
                const active = p.status === "on";
                const main = protectedOnes.length === 0 && index === 0;
                return (
                  <tr key={p.profileId} data-profile-id={p.profileId} data-status={p.status}>
                    <td>
                      <span className="pp-name">{p.name}</span>
                      {p.city ? <span className="oml-s pp-city">{p.city}</span> : null}
                    </td>
                    <td>
                      <span className="pp-tags">
                        {statusTag(t, p)}
                        {active && p.autoRestore ? <span className="oml-tag">{t("autoTag")}</span> : null}
                      </span>
                    </td>
                    <td className="pp-nowrap">
                      {active ? (dateText(p.checkedAt, locale) ?? t("never")) : "–"}
                      {active && p.checkError ? <span className="oml-s oml-bad pp-block">{t("checkError", { reason: reasonText(t, p.checkError, null) })}</span> : null}
                    </td>
                    <td data-protection="open">{active ? <span className={p.openChanges ? "oml-warn" : undefined}>{t("openCount", { n: p.openChanges })}</span> : "–"}</td>
                    <WhenBilling>
                      <td className="pp-nowrap">{t("creditsMonth", { credits: active ? p.monthlyCredits : prices.base })}</td>
                    </WhenBilling>
                    <td>
                      <Link className={main ? "oml-btn oml-sm" : "oml-btn2 oml-sm"} href={`/app/profile-protection/${encodeURIComponent(p.profileId)}`} data-protection="open-profile">
                        {active || p.status === "paused" ? t("openProfile") : t("setUp")}
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableScroll>
      </section>
    </div>
  );
}
