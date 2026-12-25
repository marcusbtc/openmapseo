import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import type { PageQuery } from "@/features/businesses/address";
import { businessScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";
import { SiteAuditScreen } from "@/features/site-audit/screen";
import { can } from "@/features/team/roles";
import { currentScope } from "@/features/team/scope";
import { screenTitle } from "@/demo/health";
import { PageHeader } from "@/ui/app/page-header";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("siteAudit")) } };
}

export default async function SiteAuditPage({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const query = await searchParams;
  const screen = await businessScreen("/app/site-audit", query);
  if (screen.notice) return screen.notice;
  const scope = await currentScope();
  if (!scope) return null;
  const t = await getTranslations("app.siteAudit");

  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")}>
        <BusinessSelect />
      </PageHeader>
      <SiteAuditScreen accountId={scope.accountId} businessId={screen.business?.id ?? null} asked={query.view} canRun={can(scope.papel, "escrever")} />
    </div>
  );
}
