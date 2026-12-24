import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { screenTitle } from "@/demo/health";
import type { PageQuery } from "@/features/businesses/address";
import { businessScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";
import { listedBusinesses } from "@/features/campaigns/campaign-business";
import { CampaignsScreen, type Translate } from "@/features/campaigns/campaigns-screen";
import { listCampaigns, withLastResults } from "@/features/campaigns/store";
import { GridTabs } from "@/features/grid/tabs";
import { can } from "@/features/team/roles";
import { currentScope } from "@/features/team/scope";
import { db } from "@/platform/db/db";

import "@/features/grid/grid.css";
import "@/features/campaigns/campaigns.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("campaigns")) } };
}

export default async function CampaignsPage({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const screen = await businessScreen("/app/grid/scheduled", await searchParams);
  if (screen.notice) return screen.notice;
  const scope = await currentScope();
  if (!scope) return null;
  const [t, locale, campaigns, balance] = await Promise.all([
    getTranslations("app.campaigns"),
    getLocale(),
    screen.business ? listedBusinesses(scope, screen.business.id).then((ids) => listCampaigns(scope.accountId, ids)).then((found) => withLastResults(scope.accountId, found)) : [],
    db.creditBalance.findUnique({ where: { accountId: scope.accountId }, select: { balance: true } }),
  ]);
  return (
    <CampaignsScreen
      t={t as unknown as Translate}
      picker={<BusinessSelect />}
      tabs={<GridTabs current="scheduled" />}
      openBusiness={screen.business?.id ?? null}
      campaigns={campaigns}
      locale={locale}
      canEdit={can(scope.papel, "gerirConta")}
      balance={t("balance", { balance: balance?.balance ?? 0 })}
    />
  );
}
