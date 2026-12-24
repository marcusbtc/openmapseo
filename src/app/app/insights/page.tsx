import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { ProfileInsights } from "@/features/insights/profile-insights";
import { readMeta, InsightsPeriods, periodLabel } from "@/features/insights/insights-filters";
import { screenTitle } from "@/demo/health";
import { readInsightsPeriod } from "@/platform/google-business/performance-api";
import { RefreshButton } from "@/features/insights/refresh-button";
import { storedInsightsState } from "@/features/insights/stored-state";
import { hasPermission } from "@/features/team/scope";
import { requireUser } from "@/platform/auth/session";
import type { PageQuery } from "@/features/businesses/address";
import { businessScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";

import "@/features/insights/insights.css";
import { PageHeader } from "@/ui/app/page-header";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("profileInsights")) } };
}

export default async function InsightsPage({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const sp = await searchParams;
  const screen = await businessScreen("/app/insights", sp);
  if (screen.notice) return screen.notice;
  const [user, t, canRefresh] = await Promise.all([requireUser(), getTranslations("app.insightsPerfil"), hasPermission("escrever")]);
  const days = readInsightsPeriod(sp.p);
  const meta = readMeta(sp.meta);
  const state = await storedInsightsState(user.accountId, screen.business, days);
  const ready = state.state === "ready";
  const refresh = canRefresh && screen.business ? <RefreshButton key={screen.business.id} business={screen.business.id} first={!ready} /> : null;
  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")}>
        <BusinessSelect />
        {ready ? <InsightsPeriods atual={days} meta={meta} titulo={t("period")} rotulo={(n) => periodLabel(t, readInsightsPeriod(n))} /> : null}
        {ready && state.connected ? refresh : null}
      </PageHeader>
      <ProfileInsights state={state} meta={meta} refresh={refresh} />
    </div>
  );
}
