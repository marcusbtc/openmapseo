import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { DEFAULT_LOCALE, LOCALES, isLocale } from "@/platform/i18n/locale";
import Link from "next/link";

import { SettingsForm } from "@/features/settings/settings-form";
import { routeGuard } from "@/features/team/guard";
import { screenTitle } from "@/demo/health";
import { listAlerts, readAccountPreferences, alertsSummary } from "@/features/alerts/service";
import { db } from "@/platform/db/db";

import { context } from "@/platform/app-context";
import { checkNowAction, markReadAction, saveAlertsAction, testAlertsAction } from "@/features/alerts/actions";
import { ActionButton } from "@/features/alerts/action-button";
import { EmailChannel } from "@/features/alerts/email-channel";
import { emailReady } from "@/platform/email";
import { PageHeader } from "@/ui/app/page-header";

import "@/ui/styles/settings.css";
import "@/features/alerts/alerts.css";
import { dateFormatter } from "@/platform/i18n/dates";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("alerts")) } };
}

export const dynamic = "force-dynamic";

const SEVERITIES = ["critico", "alto", "info"] as const;
const SEVERITY_ATTR: Record<(typeof SEVERITIES)[number], string> = { critico: "critical", alto: "high", info: "info" };
const ALERT_KINDS = ["avaliacao_negativa", "avaliacao_nova", "ficha", "posicao", "suspensao", "recuperado", "campaign_balance", "post_failed", "protection"] as const;
const KINDS = ["negativeReview", "newReview", "listing", "rank", "suspension"] as const;

const severityOf = (g: string) => ((SEVERITIES as readonly string[]).includes(g) ? (g as (typeof SEVERITIES)[number]) : "info");
const kindOf = (t: string) => ((ALERT_KINDS as readonly string[]).includes(t) ? (t as (typeof ALERT_KINDS)[number]) : null);

export default async function AlertsPage() {
  const lockout = await routeGuard("/app/alerts");
  if (lockout) return lockout;
  const c = await context();
  if (!c) return null;
  const [t, locale] = await Promise.all([getTranslations("app.alerts"), getLocale()]);

  if (!c.accountId) {
    return (
      <div className="oml-page oml-settings">
        <Header titulo={t("title")} lede={t("ledeNoAccount")} />
      </div>
    );
  }
  const accountId = c.accountId;
  const activeIds = (await db.googleProfile.findMany({ where: { accountId, active: true, googleLocation: { not: null } }, select: { id: true } })).map((x) => x.id);
  const [p, alerts, google, profiles, latestReading, withError, { recentes, critical }, users, emailOn] = await Promise.all([
    readAccountPreferences(accountId),
    listAlerts(accountId, 50),
    db.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: "GOOGLE_BUSINESS" } }, select: { validatedAt: true } }),
    Promise.resolve(activeIds.length),
    db.profileWatch.findFirst({ where: { accountId }, orderBy: { readAt: "desc" }, select: { readAt: true } }),
    db.profileWatch.findFirst({ where: { accountId, error: { not: null }, profileId: { in: activeIds } }, orderBy: { readAt: "desc" }, select: { error: true } }),
    alertsSummary(accountId),
    db.user.findMany({ where: { accountId, emailNotifications: true }, select: { email: true } }),
    emailReady().catch(() => false),
  ]);
  const when = dateFormatter(locale, { dateStyle: "medium", timeStyle: "short" });
  const unread = alerts.filter((a) => !a.read).length;
  const defaultEmails = users.map((u) => u.email).join(", ");
  const notice = !google ? "noGoogle" : !google.validatedAt ? "googleExpired" : profiles === 0 ? "noProfiles" : null;

  return (
    <div className="oml-page oml-settings">
      <Header titulo={t("title")} lede={emailOn ? t("lede") : t("ledeNoEmail")}>
        <ActionButton acao={checkNowAction} rotulo={t("checkNow")} busy={t("checking")} />
        <ActionButton acao={testAlertsAction} rotulo={t("sendTest")} busy={t("sending")} variant="text" />
        <Link href="/app/alerts/webhooks" className="oml-btn3 oml-sm">
          {t("webhooksLink")}
        </Link>
      </Header>

      {notice ? (
        <div className="oml-notice al-notice" role="status">
          <span className="oml-h3">{t(notice)}</span>
          <Link href="/app/connections" className="oml-btn2 oml-sm">
            {t("goConnections")}
          </Link>
        </div>
      ) : null}

      {profiles > 0 ? (
        <p className="oml-s al-meta">
          {t("watching", { count: profiles })} · {t("recent", { count: recentes })}
          {critical ? <span className="oml-bad"> · {t("statCritical", { count: critical })}</span> : null}
          {latestReading ? ` · ${t("lastCheck", { when: when.format(latestReading.readAt) })}` : null} · {t("schedule")}
        </p>
      ) : null}
      {withError?.error ? <p className="oml-s al-error">{t("partialError", { error: withError.error })}</p> : null}

      <section className="oml-card" aria-labelledby="al-lista">
        <div className="oml-row oml-sp">
          <h2 id="al-lista" className="oml-h2">
            {t("listTitle")} {unread ? <span className="oml-tag">{t("unread", { count: unread })}</span> : null}
          </h2>
          {unread ? <ActionButton acao={markReadAction} rotulo={t("markRead")} busy={t("marking")} variant="text" /> : null}
        </div>
        {alerts.length === 0 ? (
          <p className="oml-s">{t("empty")}</p>
        ) : (
          <ul className="st-list">
            {alerts.map((a) => {
              const g = severityOf(a.severity);
              const kind = kindOf(a.kind);
              return (
                <li key={a.id} className="oml-li al-item" data-severity={SEVERITY_ATTR[g]} data-read={a.read ? "yes" : "no"}>
                  <span className="oml-col al-text">
                    <span className="oml-row al-badges">
                      <span className="oml-tag al-severity">{t(`severity.${g}`)}</span>
                      {kind ? <span className="oml-s">{t(`kind.${kind}`)}</span> : null}
                    </span>
                    <span className="al-title">{a.title}</span>
                    {typeof a.detail.text === "string" && a.detail.text ? <span className="oml-s al-quote hang-quote">“{a.detail.text}”</span> : null}
                    <span className="oml-hint">
                      {when.format(new Date(a.createdAt))} · {a.sentVia.length ? t("sentBy", { channels: a.sentVia.map((x) => t(`channel.${x === "whatsapp" ? "whatsapp" : "email"}`)).join(", ") }) : t("onlyHere")}
                      {a.sendError ? <span className="oml-bad"> · {a.sendError}</span> : null}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="oml-card" aria-labelledby="al-prefs">
        <h2 id="al-prefs" className="oml-h2">{t("prefsTitle")}</h2>
        <SettingsForm action={saveAlertsAction} button={t("save")}>
          <div className="oml-g2 al-prefs">
            <fieldset className="al-group">
              <legend className="oml-h3">{t("types")}</legend>
              {KINDS.map((kind) => (
                <label key={kind} className="al-check">
                  <input type="checkbox" name={kind} defaultChecked={p.kinds[kind]} />
                  <span className="oml-col al-type">
                    <span>{t(`type.${kind}`)}</span>
                    <span className="oml-hint">{t(`typeHint.${kind}`)}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <fieldset className="al-group">
              <legend className="oml-h3">{t("channels")}</legend>
              <EmailChannel
                ready={emailOn}
                enabled={p.email.enabled}
                to={p.email.to.join(", ")}
                placeholder={defaultEmails}
                texts={{ channel: t("channel.email"), emailTo: t("emailTo"), emailToHint: t("emailToHint"), emailOff: t("emailOff") }}
              />
              <label className="al-check">
                <input type="checkbox" name="whatsappEnabled" defaultChecked={p.whatsapp.enabled} />
                <span>{t("channel.whatsapp")}</span>
              </label>
              <label className="oml-lb al-target">
                {t("whatsappTo")}
                <input className="oml-in" name="whatsappTo" type="text" inputMode="tel" defaultValue={p.whatsapp.to.join(", ")} placeholder="5511999998888" autoComplete="off" />
                <span className="oml-hint">{t("whatsappToHint")}</span>
              </label>
            </fieldset>
          </div>
          <details className="oml-fold oml-fold-line">
            <summary>{t("limits")}</summary>
            <div className="st-form-grid al-limits">
              <label className="oml-lb">
                {t("badRating")}
                <select className="oml-in" name="negativeRating" defaultValue={String(p.negativeRating)}>
                  {[1, 2, 3, 4].map((n) => (
                    <option key={n} value={n}>
                      {t("badRatingOption", { n })}
                    </option>
                  ))}
                </select>
              </label>
              <label className="oml-lb">
                {t("rankDrop")}
                <input className="oml-in" name="rankDrop" type="number" min={1} max={20} defaultValue={p.rankDrop} />
                <span className="oml-hint">{t("rankDropHint")}</span>
              </label>
              <label className="oml-lb">
                {t("language")}
                <select className="oml-in" name="language" defaultValue={p.language ?? (isLocale(locale) ? locale : DEFAULT_LOCALE)}>
                  {LOCALES.map((option) => (
                    <option key={option} value={option}>
                      {t(`languageOption.${option}`)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </details>
        </SettingsForm>
      </section>
    </div>
  );
}

function Header({ titulo, lede, children }: { titulo: string; lede: string; children?: React.ReactNode }) {
  return (
    <PageHeader title={titulo} lede={lede}>
      {children}
    </PageHeader>
  );
}
