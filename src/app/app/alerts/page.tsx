import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import Link from "next/link";

import { routeGuard } from "@/features/team/guard";
import { screenTitle } from "@/demo/health";
import { listAlerts, readAccountPreferences, alertsSummary } from "@/features/alerts/service";
import { db } from "@/platform/db/db";

import { context } from "@/platform/app-context";
import { checkNowAction, markReadAction, testAlertsAction } from "@/features/alerts/actions";
import { ActionButton } from "@/features/alerts/action-button";
import { alertItems } from "@/features/alerts/alert-items";
import { AlertsList } from "@/features/alerts/alerts-list";
import { PreferencesForm } from "@/features/alerts/preferences-form";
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
  const defaultEmails = users.map((u) => u.email).join(", ");
  const notice = !google ? "noGoogle" : !google.validatedAt ? "googleExpired" : profiles === 0 ? "noProfiles" : null;

  const items = alertItems(alerts, t, when);
  const unread = alerts.filter((a) => !a.read).length;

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

      <div className="al-layout">
        <AlertsList
          items={items}
          unreadCount={unread}
          listTitle={t("listTitle")}
          unreadBadge={unread ? t("unread", { count: unread }) : null}
          filterAll={t("filterAll")}
          filterUnread={t("filterUnread")}
          emptyLabel={t("empty")}
          action={unread ? <ActionButton acao={markReadAction} rotulo={t("markRead")} busy={t("marking")} variant="text" /> : null}
        />

        <PreferencesForm preferences={p} emailOn={emailOn} defaultEmails={defaultEmails} t={t} locale={locale} />
      </div>
    </div>
  );
}

function Header({ titulo, lede, children }: { titulo: string; lede: string; children?: React.ReactNode }) {
  return (
    <PageHeader title={titulo} lede={lede} className="oml-head-top">
      {children}
    </PageHeader>
  );
}
