import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import type { PageQuery } from "@/features/businesses/address";
import { businessScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";
import { businessSummary } from "@/features/reports/profile";
import { GoogleNumbers } from "@/features/search-console/google-numbers";
import { currentScope } from "@/features/team/scope";
import { screenTitle } from "@/demo/health";
import { PageHeader } from "@/ui/app/page-header";

import "@/features/reports/reports.css";
import "@/features/insights/insights.css";
import "@/features/organic-rank/rankings.css";
import "@/features/search-console/search-console.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("searchConsole")) } };
}

export default async function SearchConsolePage({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const screen = await businessScreen("/app/search-console", await searchParams);
  if (screen.notice) return screen.notice;
  const scope = await currentScope();
  if (!scope) return null;
  const [t, profile] = await Promise.all([getTranslations("app.searchConsole"), businessSummary(scope.accountId, screen.business?.id ?? null)]);

  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")}>
        <BusinessSelect />
      </PageHeader>
      <Suspense
        key={screen.business?.id}
        fallback={
          <p className="oml-notice" role="status">
            {t("reading")}
          </p>
        }
      >
        <GoogleNumbers accountId={scope.accountId} website={profile?.site ?? null} />
      </Suspense>
    </div>
  );
}
