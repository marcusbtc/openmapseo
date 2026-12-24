import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import type { PageQuery } from "@/features/businesses/address";
import { businessScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";
import { siteDomain } from "@/features/reports/format";
import { businessSummary } from "@/features/reports/profile";
import { hasNumbers } from "@/features/search-console/model";
import { Notice, NotShownYet } from "@/features/search-console/notice";
import { Results } from "@/features/search-console/results";
import { currentScope } from "@/features/team/scope";
import { screenTitle } from "@/demo/health";
import { searchConsoleState } from "@/platform/google-business/search-console";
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
  const [t, locale] = await Promise.all([getTranslations("app.searchConsole"), getLocale()]);
  const profile = await businessSummary(scope.accountId, screen.business?.id ?? null);
  const site = siteDomain(profile?.site);
  const state = await searchConsoleState(scope.accountId, profile?.site ?? null);

  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")}>
        <BusinessSelect />
      </PageHeader>
      {state.tipo !== "conectado" ? (
        <Notice state={state} site={site} t={t} />
      ) : hasNumbers(state.dados) ? (
        <Results key={screen.business?.id} data={state.dados} t={t} locale={locale} />
      ) : (
        <NotShownYet site={site ?? state.dados.property} t={t} />
      )}
    </div>
  );
}
