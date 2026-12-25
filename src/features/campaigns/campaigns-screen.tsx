import type { ReactNode } from "react";

import { WhenBilling } from "@/features/billing/when-billing";
import Link from "@/ui/app/link";
import { PageHeader } from "@/ui/app/page-header";

import type { CampaignView, CampaignWithResults, KeywordResult } from "./store";
import { CampaignRowActions } from "./row-actions";

export type Translate = (key: string, values?: Record<string, string | number>) => string;

export function hourLabel(hour: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 0, 1, hour)));
}

export function weekdayNames(locale: string, width: "long" | "short" = "long"): string[] {
  const format = new Intl.DateTimeFormat(locale, { weekday: width, timeZone: "UTC" });
  return Array.from({ length: 7 }, (_, day) => format.format(new Date(Date.UTC(2026, 0, 4 + day))));
}

function shapeText(t: Translate, campaign: Pick<CampaignView, "shape" | "cost">, locale: string): string {
  const km = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(campaign.shape.spacing / 1000);
  return campaign.shape.pins ? t("shapePins", { pins: campaign.cost.pins, km }) : t("shapeSquare", { n: campaign.shape.size, km });
}

function scheduleText(t: Translate, campaign: Pick<CampaignView, "schedule">, locale: string): string {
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

function ResultRow({ t, result, number }: { t: Translate; result: KeywordResult; number: Intl.NumberFormat }) {
  const { keyword, gridId, top3, change } = result;
  return (
    <li className="cp-result" data-campaign="result">
      {gridId ? (
        <Link className="cp-result-name" href={`/app/grid?leitura=${encodeURIComponent(gridId)}`}>
          {keyword}
        </Link>
      ) : (
        <span className="cp-result-name">{keyword}</span>
      )}
      {top3 === null ? (
        <span className="oml-s cp-result-none">{t("lastNone")}</span>
      ) : (
        <>
          <span className="oml-bar cp-result-bar" aria-hidden="true">
            <i style={{ width: `${top3}%` }} />
          </span>
          <span className="oml-mono cp-result-value">{top3}%</span>
          <span className="oml-s cp-result-change" data-direction={change ? (change > 0 ? "up" : "down") : undefined}>
            {change ? t(change > 0 ? "changeUp" : "changeDown", { n: number.format(Math.abs(change)) }) : change === 0 ? t("changeNone") : null}
          </span>
        </>
      )}
    </li>
  );
}

function ScheduleCard({ t, campaign: c, locale, canEdit, elsewhere, number }: { t: Translate; campaign: CampaignWithResults; locale: string; canEdit: boolean; elsewhere: boolean; number: Intl.NumberFormat }) {
  const actionTexts = { edit: t("edit"), pause: t("pause"), resume: t("resume"), remove: t("delete"), confirmRemove: t("confirmDelete"), keep: t("keep"), failed: t("actionFailed"), actionsLabel: t("colActions") };
  const titleId = `cp-${c.id}`;
  return (
    <li className="oml-card cp-card" aria-labelledby={titleId} data-campaign-id={c.id} data-active={c.active ? "true" : "false"}>
      <div className="cp-card-head">
        <div className="cp-card-title">
          <h2 id={titleId} className="oml-h3">
            {scheduleText(t, c, locale)}
          </h2>
          <span className="oml-tag" data-tone={c.active ? "ok" : undefined}>
            {c.active ? t("statusActive") : t("statusPaused")}
          </span>
          {elsewhere ? <span className="oml-s">{c.profileName}</span> : null}
        </div>
        {canEdit ? <CampaignRowActions id={c.id} active={c.active} t={actionTexts} label={`${c.profileName}: ${c.keywords.join(", ")}`} /> : null}
      </div>
      <div className="cp-results">
        <p className="oml-s">{t("resultsTitle")}</p>
        <ul className="cp-result-list">
          {c.results.map((result) => (
            <ResultRow key={result.keyword} t={t} result={result} number={number} />
          ))}
        </ul>
      </div>
      <dl className="cp-facts">
        <div>
          <dt>{t("colNext")}</dt>
          <dd>{c.active ? dateTime(c.nextAt, locale, c.schedule.timeZone) : t("nextPaused")}</dd>
        </div>
        <div>
          <dt>{t("colLast")}</dt>
          <dd data-campaign="last">{lastResult(t, c, locale)}</dd>
        </div>
        <div>
          <dt>{t("colShape")}</dt>
          <dd>
            {shapeText(t, c, locale)} · {t(`level.${c.shape.level}`)}
          </dd>
        </div>
        <WhenBilling uses="data">
          <div>
            <dt>{t("colCredits")}</dt>
            <dd data-campaign="credits">{t("creditsPerRun", { credits: number.format(c.cost.perRun) })}</dd>
          </div>
        </WhenBilling>
      </dl>
    </li>
  );
}

type ScreenProps = { t: Translate; picker?: ReactNode; tabs?: ReactNode; campaigns: readonly CampaignWithResults[]; openBusiness?: string | null; locale: string; canEdit: boolean; balance: string };

export function CampaignsScreen({ t, picker, tabs, campaigns, openBusiness = null, locale, canEdit, balance }: ScreenProps) {
  const active = campaigns.filter((c) => c.active);
  const monthly = active.reduce((sum, c) => sum + c.cost.perMonth, 0);
  const grids = active.reduce((sum, c) => sum + c.keywords.length, 0);
  const number = new Intl.NumberFormat(locale);
  const create = canEdit ? (
    <Link className="oml-btn oml-sm" href="/app/grid/scheduled/new" data-campaign="new">
      {t("new")}
    </Link>
  ) : null;

  return (
    <div className="oml-page gr cp" data-campaigns="list">
      <PageHeader title={t("title")} lede={t("lede")}>
        {picker}
        {campaigns.length ? create : null}
      </PageHeader>
      {tabs}
      {campaigns.length === 0 ? (
        <section className="oml-empty" data-campaigns="empty">
          <p className="oml-p">{canEdit ? t("empty") : t("emptyReadOnly")}</p>
          {create}
        </section>
      ) : (
        <>
          <p className="oml-s cp-summary" data-campaigns="summary">
            <span>{t("summaryGrids", { active: active.length, grids })}</span>
            <WhenBilling uses="data">
              <span data-campaigns="monthly">{t("costPerMonth", { credits: number.format(monthly) })}</span>
              <span>{balance}</span>
            </WhenBilling>
          </p>
          <ul className="cp-cards">
            {campaigns.map((c) => (
              <ScheduleCard key={c.id} t={t} campaign={c} locale={locale} canEdit={canEdit} elsewhere={openBusiness !== null && c.profileId !== openBusiness} number={number} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
