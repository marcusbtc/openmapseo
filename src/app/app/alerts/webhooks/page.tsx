import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

import { screenTitle } from "@/demo/health";
import { routeGuard } from "@/features/team/guard";
import { WebhooksScreen } from "@/features/webhooks/screen";
import { isWebhookKind } from "@/features/webhooks/events";
import { deliveryLog, listEndpoints, MAX_ENDPOINTS } from "@/features/webhooks/store";
import { context } from "@/platform/app-context";
import { PageHeader } from "@/ui/app/page-header";

import "@/ui/styles/settings.css";
import "@/features/alerts/alerts.css";
import "@/features/webhooks/webhooks.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.webhooks");
  return { title: { absolute: screenTitle(t("title")) } };
}

export default async function WebhooksPage({ searchParams }: { searchParams: Promise<{ kind?: string | string[] }> }) {
  const lockout = await routeGuard("/app/alerts");
  if (lockout) return lockout;
  const c = await context();
  if (!c) return null;
  const [t, locale] = await Promise.all([getTranslations("app.webhooks"), getLocale()]);
  if (!c.accountId) {
    return (
      <div className="oml-page oml-settings">
        <PageHeader title={t("title")} lede={t("ledeNoAccount")} />
      </div>
    );
  }
  const accountId = c.accountId;
  const { kind } = await searchParams;
  const endpoints = await listEndpoints(accountId);
  const rows = await Promise.all(endpoints.map(async (endpoint) => ({ ...endpoint, log: await deliveryLog(accountId, endpoint.id, 10) })));
  return (
    <div className="oml-page oml-settings">
      <PageHeader title={t("title")} lede={t("lede", { max: MAX_ENDPOINTS })}>
        <Link href="/app/alerts" className="oml-btn3 oml-sm">
          {t("back")}
        </Link>
      </PageHeader>
      <WebhooksScreen rows={rows} locale={locale} canAdd={endpoints.length < MAX_ENDPOINTS} startKind={isWebhookKind(kind) ? kind : "slack"} />
    </div>
  );
}
