import Link from "next/link";
import type { ReactNode } from "react";

import { WhenBilling } from "@/features/billing/when-billing";
import { PageHeader } from "@/ui/app/page-header";

import { AutoRestoreToggle, ChangeActions, CheckNowButton, EnableForm, TurnOffButton, type EnablePrices } from "./controls";
import type { ChangeView, ProtectionDetail } from "./overview";
import { dateText, reasonText, valueLines, type Translate } from "./values";

function Value({ lines, t }: { lines: string[]; t: Translate }) {
  if (!lines.length) return <span className="oml-s">{t("emptyValue")}</span>;
  return (
    <ul className="pp-lines">
      {lines.map((line, i) => (
        <li key={`${i}-${line}`}>{line}</li>
      ))}
    </ul>
  );
}

function Difference({ change, t, locale, canAct }: { change: ChangeView; t: Translate; locale: string; canAct: boolean }) {
  const fieldName = t(`field.${change.field}`);
  const busy = change.status === "restoring" || change.status === "keeping";
  return (
    <li className="oml-tile pp-change" data-change-id={change.id} data-field={change.field} data-status={change.status}>
      <div className="oml-row oml-sp pp-change-head">
        <h3 className="oml-h3">{fieldName}</h3>
        <span className="oml-chip" data-tone={change.source === "google" ? "warn" : undefined} title={t(`sourceHint.${change.source}`)}>
          {t(`source.${change.source}`)}
        </span>
      </div>
      <p className="oml-hint">{t(`sourceHint.${change.source}`)}</p>
      <div className="pp-compare">
        <div className="oml-soft pp-side" data-side="approved">
          <p className="oml-s">{t("approvedValue")}</p>
          <Value lines={valueLines(change.field, change.before, locale, t)} t={t} />
        </div>
        <div className="oml-soft pp-side" data-side="live">
          <p className="oml-s">{t("liveValue")}</p>
          <Value lines={valueLines(change.field, change.after, locale, t)} t={t} />
        </div>
      </div>
      {change.status === "failed" ? (
        <p className="oml-notice" data-tone="bad" data-protection="google-error">
          {t("failedState", { reason: reasonText(t, change.errorCode, change.errorText) })}
        </p>
      ) : null}
      {busy ? <p className="oml-s">{change.status === "restoring" ? t("restoring") : t("keeping")}</p> : canAct ? <ChangeActions changeId={change.id} label={fieldName} /> : null}
    </li>
  );
}

export type DetailProps = {
  t: Translate;
  detail: ProtectionDetail;
  locale: string;
  canManage: boolean;
  canAct: boolean;
  prices: EnablePrices;
  upgrade: number;
  now: Date;
  picker?: ReactNode;
  edits?: ReactNode;
};

export function ProtectionDetailScreen({ t, detail, locale, canManage, canAct, prices, upgrade, now, picker = null, edits = null }: DetailProps) {
  const { summary, profile } = detail;
  const on = summary.status === "on";
  const paidUntil = prices.base > 0 && summary.paidThrough && summary.paidThrough.getTime() > now.getTime() ? summary.paidThrough : null;
  const paidDate = dateText(paidUntil, locale, false);
  const enablePrices = paidUntil ? { ...prices, chargeBase: 0, chargeAuto: upgrade } : prices;
  const lede = on ? t("onLede", { date: dateText(summary.approvedAt, locale, false) ?? "" }) : summary.status === "paused" ? t("pausedLede") : t("offLede");

  return (
    <div className="oml-page pp" data-protection="detail" data-status={summary.status}>
      <p className="oml-s">
        <Link href="/app/profile-protection">{t("back")}</Link>
      </p>
      <PageHeader title={profile.name} lede={lede}>
        {picker}
        {on && canManage ? <CheckNowButton profileId={profile.id} /> : null}
      </PageHeader>

      {!on ? (
        <section className="oml-card pp-card" aria-label={t("turnOnFree")}>
          {summary.status === "paused" ? (
            <p className="oml-notice" data-tone="warn">
              {t("pausedBalance")}
            </p>
          ) : null}
          <WhenBilling>
            <p className="oml-p">{t("priceNote", { credits: prices.base, autoCredits: prices.auto })}</p>
            {paidDate ? <p className="oml-s">{t("alreadyPaid", { date: paidDate })}</p> : null}
            <p className="oml-s">{t("balance", { balance: detail.balance })}</p>
          </WhenBilling>
          {canManage ? <EnableForm profileId={profile.id} prices={enablePrices} canEdit={canManage} startAuto={summary.autoRestore} /> : <p className="oml-s">{t("ownerOnly")}</p>}
        </section>
      ) : (
        <>
          <section className="pp-stats" aria-label={t("summaryLabel")}>
            <div className="oml-tile">
              <p className="oml-s">{t("kpiApproved")}</p>
              <p className="pp-kpi">{dateText(summary.approvedAt, locale)}</p>
            </div>
            <div className="oml-tile">
              <p className="oml-s">{t("kpiLastCheck")}</p>
              <p className="pp-kpi" data-protection="last-check">
                {dateText(summary.checkedAt, locale) ?? t("never")}
              </p>
              {summary.checkError ? <p className="oml-s oml-bad">{t("checkError", { reason: reasonText(t, summary.checkError, null) })}</p> : null}
            </div>
            <WhenBilling>
              <div className="oml-tile">
                <p className="oml-s">{t("kpiPaidThrough")}</p>
                <p className="pp-kpi">{dateText(summary.paidThrough, locale, false)}</p>
              </div>
              <div className="oml-tile">
                <p className="oml-s">{t("kpiMonthly")}</p>
                <p className="oml-num">{summary.monthlyCredits}</p>
                <p className="oml-s">{t("balance", { balance: detail.balance })}</p>
              </div>
            </WhenBilling>
          </section>

          <section className="oml-card pp-card" aria-labelledby="pp-auto">
            <div className="oml-row oml-sp pp-auto-row">
              <div className="oml-col">
                <h2 id="pp-auto" className="oml-h3">
                  {summary.autoRestore ? t("autoOn") : t("autoOff")}
                </h2>
                <p className="oml-s">{t("autoCapNote", { cap: prices.cap })}</p>
              </div>
              {canManage ? (
                <div className="oml-row pp-buttons">
                  <AutoRestoreToggle profileId={profile.id} on={summary.autoRestore} upgrade={upgrade} />
                  <TurnOffButton profileId={profile.id} note={paidDate ? t("offNote", { date: paidDate }) : null} />
                </div>
              ) : null}
            </div>
          </section>

          <section className="oml-card pp-card" aria-labelledby="pp-diffs" data-protection="differences">
            <h2 id="pp-diffs" className="oml-h2">
              {t("differencesTitle")}
            </h2>
            {detail.open.length === 0 ? (
              <p className="oml-s" data-protection="no-differences">
                {t("noDifferences")}
              </p>
            ) : (
              <ul className="pp-changes">
                {detail.open.map((c) => (
                  <Difference key={c.id} change={c} t={t} locale={locale} canAct={canAct} />
                ))}
              </ul>
            )}
            {!canAct && detail.open.length ? <p className="oml-s">{t("readOnly")}</p> : null}
          </section>
        </>
      )}

      <section className="oml-card pp-card" aria-labelledby="pp-history" data-protection="history">
        <h2 id="pp-history" className="oml-h3">
          {t("historyTitle")}
        </h2>
        {detail.history.length === 0 ? (
          <p className="oml-s">{t("historyEmpty")}</p>
        ) : (
          <ul className="pp-history">
            {detail.history.map((c) => {
              const values = { field: t(`field.${c.field}`), what: t(`history.${c.status === "kept" ? "kept" : c.status === "restored" ? "restored" : "cleared"}`), when: dateText(c.resolvedAt ?? c.detectedAt, locale) ?? "" };
              const by = c.resolvedBy === "auto" || c.resolvedBy === "owner" || c.resolvedBy === "api" ? t(`by.${c.resolvedBy}`) : null;
              return (
                <li key={c.id} className="oml-s" data-status={c.status}>
                  {by ? t("historyLine", { ...values, by }) : t("historyLineNoBy", values)}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      {edits}
    </div>
  );
}
