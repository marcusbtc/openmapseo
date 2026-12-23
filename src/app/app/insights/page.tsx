import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { ProfileInsights } from "@/features/insights/profile-insights";
import { readMeta, InsightsPeriods, periodLabel } from "@/features/insights/insights-filters";
import { screenTitle } from "@/demo/health";
import { readInsightsPeriod } from "@/platform/google-business/performance-api";
import { insightsState } from "@/platform/google-business/performance";
import { requireUser } from "@/platform/auth/session";
import { businessForPage } from "@/features/businesses/scoped-business";

import "@/features/insights/insights.css";
import { clientGuard } from "@/features/team/guard";
import { PageHeader } from "@/ui/app/page-header";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("profileInsights")) } };
}

export default async function InsightsPage({ searchParams }: { searchParams: Promise<{ p?: string; meta?: string }> }) {
  const lockout = await clientGuard();
  if (lockout) return lockout;
  const [{ p, meta: rawMeta }, user, t] = await Promise.all([searchParams, requireUser(), getTranslations("app.insightsPerfil")]);
  const days = readInsightsPeriod(p);
  const meta = readMeta(rawMeta);
  const onScreen = await businessForPage(undefined);
  const state = await insightsState(user.accountId, onScreen.state === "found" ? onScreen.business : null, days);
  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")}>
        {state.tipo === "conectado" ? <InsightsPeriods atual={days} meta={meta} titulo={t("period")} rotulo={(n) => periodLabel(t, readInsightsPeriod(n))} /> : null}
      </PageHeader>
      <ProfileInsights estado={state} meta={meta} />
    </div>
  );
}
