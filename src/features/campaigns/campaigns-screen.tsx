import type { ReactNode } from "react";

import { WhenBilling } from "@/features/billing/when-billing";
import Link from "@/ui/app/link";
import { PageHeader } from "@/ui/app/page-header";

import type { CampaignView } from "./store";
import { CampaignRowActions } from "./row-actions";

export type Translate = (key: string, values?: Record<string, string | number>) => string;

export function hourLabel(hour: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 0, 1, hour)));
}

export function weekdayNames(locale: string, width: "long" | "short" = "long"): string[] {
  const format = new Intl.DateTimeFormat(locale, { weekday: width, timeZone: "UTC" });
  return Array.from({ length: 7 }, (_, day) => format.format(new Date(Date.UTC(2026, 0, 4 + day))));
}

export function shapeText(t: Translate, campaign: Pick<CampaignView, "shape" | "cost">, locale: string): string {
  const km = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(campaign.shape.spacing / 1000);
  return campaign.shape.pins ? t("shapePins", { pins: campaign.cost.pins, km }) : t("shapeSquare", { n: campaign.shape.size, km });
}

export function scheduleText(t: Translate, campaign: Pick<CampaignView, "schedule">, locale: string): string {
  const day = weekdayNames(locale, campaign.schedule.frequency === "monthly" ? "long" : "short")[campaign.schedule.weekday] ?? "";
  return t(`when.${campaign.schedule.frequency}`, { day, hour: hourLabel(campaign.schedule.hour, locale) });
}

function dateTime(date: Date, locale: string, timeZone: string): string {
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone }).format(date);
}

function lastResult(t: Translate, campaign: CampaignView, locale: string): string {
  const s = campaign.summary;
  if (campaign.status === "running") return t("lastRunning", { done: s?.done ?? 0, grids: s?.grids ?? campaign.keywords.length });
  if (campaign.status === "balance") return t("lastBalance");
  if (!s || s.average === null) return campaign.status === "failed" ? t("lastFailed") : t("lastNone");
  const one = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  if (s.atrp !== null) return t("lastMetrics", { arp: s.arp === null ? t("metricNone") : one.format(s.arp), atrp: one.format(s.atrp), solv: s.solv ?? 0 });
  const average = one.format(s.average);
  return t("lastResult", { average, top3: s.top3Percent ?? 0 });
}

export function CampaignsScreen({ t, picker, campaigns, locale, canEdit, balance }: { t: Translate; picker?: ReactNode; campaigns: readonly CampaignView[]; locale: string; canEdit: boolean; balance: string }) {
  const active = campaigns.filter((c) => c.active);
  const monthly = active.reduce((sum, c) => sum + c.cost.perMonth, 0);
  const grids = active.reduce((sum, c) => sum + c.keywords.length, 0);
  const number = new Intl.NumberFormat(locale);
  const actionTexts = { edit: t("edit"), pause: t("pause"), resume: t("resume"), remove: t("delete"), confirmRemove: t("confirmDelete"), keep: t("keep"), failed: t("actionFailed"), actionsLabel: t("colActions") };
  const create = canEdit ? (
    <Link className="oml-btn oml-sm" href="/app/campaigns/new" data-campaign="new">
      {t("new")}
    </Link>
  ) : null;

  return (
    <div className="oml-page cp" data-campaigns="list">
      <PageHeader title={t("title")} lede={t("lede")}>
        {picker}
        {campaigns.length ? create : null}
      </PageHeader>
      {campaigns.length === 0 ? (
        <section className="oml-empty" data-campaigns="empty">
          <p className="oml-p">{canEdit ? t("empty") : t("emptyReadOnly")}</p>
          {create}
        </section>
      ) : (
        <>
          <section className="cp-stats" aria-label={t("summaryLabel")}>
            <div className="oml-tile">
              <p className="oml-s">{t("kpiActive")}</p>
              <p className="oml-num">{number.format(active.length)}</p>
              <p className="oml-s">{t("kpiActiveNote", { paused: campaigns.length - active.length })}</p>
            </div>
            <div className="oml-tile">
              <p className="oml-s">{t("kpiGrids")}</p>
              <p className="oml-num">{number.format(grids)}</p>
              <p className="oml-s">{t("kpiGridsNote")}</p>
            </div>
            <WhenBilling>
              <div className="oml-tile">
                <p className="oml-s">{t("kpiMonthly")}</p>
                <p className="oml-num" data-campaigns="monthly">
                  {number.format(monthly)}
                </p>
                <p className="oml-s">{balance}</p>
              </div>
            </WhenBilling>
          </section>
          <section className="oml-card cp-card" aria-labelledby="cp-table">
            <h2 id="cp-table" className="oml-h3">
              {t("tableTitle")}
            </h2>
            <div className="oml-t-scroll" tabIndex={0} role="region" aria-labelledby="cp-table">
              <table className="oml-t cp-table">
                <thead>
                  <tr>
                    <th scope="col">{t("colBusiness")}</th>
                    <th scope="col">{t("colKeywords")}</th>
                    <th scope="col">{t("colShape")}</th>
                    <th scope="col">{t("colLevel")}</th>
                    <th scope="col">{t("colFrequency")}</th>
                    <th scope="col">{t("colNext")}</th>
                    <th scope="col">{t("colLast")}</th>
                    <WhenBilling>
                      <th scope="col">{t("colCredits")}</th>
                    </WhenBilling>
                    <th scope="col">{t("colStatus")}</th>
                    {canEdit ? <th scope="col">{t("colActions")}</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {campaigns.map((c) => (
                    <tr key={c.id} data-campaign-id={c.id} data-active={c.active ? "true" : "false"}>
                      <td>{c.profileName}</td>
                      <td>
                        <strong className="cp-count">{c.keywords.length}</strong>
                        <span className="oml-s cp-keyword-list" title={c.keywords.join(", ")}>
                          {c.keywords.slice(0, 2).join(", ")}
                          {c.keywords.length > 2 ? ` ${t("more", { n: c.keywords.length - 2 })}` : ""}
                        </span>
                      </td>
                      <td>{shapeText(t, c, locale)}</td>
                      <td>{t(`level.${c.shape.level}`)}</td>
                      <td>{scheduleText(t, c, locale)}</td>
                      <td className="cp-nowrap">{c.active ? dateTime(c.nextAt, locale, c.schedule.timeZone) : t("nextPaused")}</td>
                      <td data-campaign="last">{lastResult(t, c, locale)}</td>
                      <WhenBilling>
                        <td className="cp-nowrap" data-campaign="credits">
                          {t("creditsPerRun", { credits: number.format(c.cost.perRun) })}
                        </td>
                      </WhenBilling>
                      <td>
                        <span className="oml-tag" data-tone={c.active ? "ok" : undefined}>
                          {c.active ? t("statusActive") : t("statusPaused")}
                        </span>
                      </td>
                      {canEdit ? (
                        <td>
                          <CampaignRowActions id={c.id} active={c.active} t={actionTexts} label={`${c.profileName}: ${c.keywords.join(", ")}`} />
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="oml-s">{t("historyNote")}</p>
          </section>
        </>
      )}
    </div>
  );
}
