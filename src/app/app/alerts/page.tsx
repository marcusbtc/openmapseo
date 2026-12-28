import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import Link from "next/link";

import { routeGuard } from "@/features/team/guard";
import { screenTitle } from "@/demo/health";
import { listAlerts, readAccountPreferences, alertsSummary } from "@/features/alerts/service";
import { db } from "@/platform/db/db";

import { context } from "@/platform/app-context";
import { checkNowAction, markReadAction } from "@/features/alerts/actions";
import { ActionButton } from "@/features/alerts/action-button";
import { alertItems } from "@/features/alerts/alert-items";
import { AlertsList } from "@/features/alerts/alerts-list";
import { Destinations, type HookView } from "@/features/alerts/destinations";
import { alertEmailPrice, alertEmailSpend } from "@/features/alerts/email-charge";
import { AlertFacts, type Fact } from "@/features/alerts/facts";
import { PreferencesForm } from "@/features/alerts/preferences-form";
import { PURCHASE_PATH } from "@/features/credits/purchase-path";
import { deliveryLog, listEndpoints, MAX_ENDPOINTS } from "@/features/webhooks/store";
import { emailReady } from "@/platform/email";
import { translator } from "@/platform/i18n/translator";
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
        <Header title={t("title")} lede={t("ledeNoAccount")} />
      </div>
    );
  }
  const accountId = c.accountId;
  const active = await db.googleProfile.findMany({ where: { accountId, active: true }, select: { id: true, googleLocation: true } });
  const watchedIds = active.filter((profile) => profile.googleLocation !== null).map((profile) => profile.id);
  const [p, alerts, google, latestReading, withError, { recent, critical }, users, emailOn, endpoints, spent, balance] = await Promise.all([
    readAccountPreferences(accountId),
    listAlerts(accountId, 50),
    db.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: "GOOGLE_BUSINESS" } }, select: { validatedAt: true } }),
    db.profileWatch.findFirst({ where: { accountId }, orderBy: { readAt: "desc" }, select: { readAt: true } }),
    db.profileWatch.findFirst({ where: { accountId, error: { not: null }, profileId: { in: watchedIds } }, orderBy: { readAt: "desc" }, select: { error: true } }),
    alertsSummary(accountId),
    db.user.findMany({ where: { accountId, emailNotifications: true }, select: { email: true } }),
    emailReady().catch(() => false),
    listEndpoints(accountId),
    alertEmailSpend(accountId),
    db.creditBalance.findUnique({ where: { accountId }, select: { balance: true } }),
  ]);
  const when = dateFormatter(locale, { dateStyle: "medium", timeStyle: "short" });
  const formats = { day: dateFormatter(locale, { weekday: "long", day: "numeric", month: "long" }), time: dateFormatter(locale, { timeStyle: "short" }) };
  const profiles = watchedIds.length;
  const notice = !google ? "noGoogle" : !google.validatedAt ? "googleExpired" : profiles === 0 ? "noProfiles" : null;
  const price = alertEmailPrice();
  const outOfCredits = emailOn && p.email.enabled && (balance?.balance ?? 0) < price;

  const items = alertItems(alerts, t, translator(locale, "alertas"), formats, new Set(active.map((profile) => profile.id)));
  const hooks = await Promise.all(
    endpoints.map(async ({ id, kind, name, urlHint, active: on }): Promise<HookView> => {
      const [last] = await deliveryLog(accountId, id, 1);
      return { id, kind, name, urlHint, active: on, last: last ? { status: last.status, when: when.format(new Date(last.createdAt)), code: last.responseCode } : null };
    }),
  );
  const facts: Fact[] = [
    { label: t("factWatching"), value: profiles, note: t("factWatchingNote", { count: profiles }) },
    { label: t("factLastCheck"), value: latestReading ? dateFormatter(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(latestReading.readAt) : t("never"), note: t("schedule"), words: true },
    { label: t("factRecent"), value: recent, note: critical ? t("statCritical", { count: critical }) : t("noneCritical"), ...(critical ? { tone: "bad" as const } : {}) },
    ...(price ? [{ label: t("factEmailCredits"), value: spent, note: t("factEmailCreditsNote") }] : []),
  ];

  return (
    <div className="oml-page oml-settings">
      <Header title={t("title")} lede={t("lede")}>
        <ActionButton action={checkNowAction} label={t("checkNow")} busy={t("checking")} />
      </Header>

      {notice ? (
        <div className="oml-notice" data-tone={notice === "googleExpired" ? "warn" : undefined} role="status">
          <span>{t(notice)}</span>
          <Link href="/app/connections" className="oml-btn2 oml-sm">
            {t("goConnections")}
          </Link>
        </div>
      ) : null}
      {outOfCredits ? (
        <div className="oml-notice" data-tone="warn" role="status">
          <span>{t("outOfCredits")}</span>
          <Link href={PURCHASE_PATH} className="oml-btn2 oml-sm">
            {t("addCredits")}
          </Link>
        </div>
      ) : null}
      {withError?.error ? (
        <p className="oml-notice" data-tone="warn">
          {t("partialError", { error: withError.error })}
        </p>
      ) : null}

      {profiles > 0 ? <AlertFacts facts={facts} /> : null}

      <div className="al-layout">
        <AlertsList items={items} action={alerts.some((a) => !a.read) ? <ActionButton action={markReadAction} label={t("markRead")} busy={t("marking")} variant="text" /> : null} />
        <div className="al-side">
          <Destinations
            email={{ ready: emailOn, enabled: p.email.enabled, to: p.email.to.join(", "), recipients: p.email.to.length ? p.email.to : users.map((user) => user.email), price }}
            hooks={hooks}
            canAdd={endpoints.length < MAX_ENDPOINTS}
          />
          <PreferencesForm preferences={p} t={t} locale={locale} />
        </div>
      </div>
    </div>
  );
}

function Header({ title, lede, children }: { title: string; lede: string; children?: React.ReactNode }) {
  return (
    <PageHeader title={title} lede={lede} className="oml-head-top">
      {children}
    </PageHeader>
  );
}
