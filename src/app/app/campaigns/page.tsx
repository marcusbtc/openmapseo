import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { screenTitle } from "@/demo/health";
import { CampaignsScreen, type Translate } from "@/features/campaigns/campaigns-screen";
import { listCampaigns } from "@/features/campaigns/store";
import { can, sees } from "@/features/team/roles";
import { currentScope } from "@/features/team/scope";
import { db } from "@/platform/db/db";

import "@/features/campaigns/campaigns.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("campaigns")) } };
}

export default async function CampaignsPage() {
  const scope = await currentScope();
  if (!scope) return null;
  const [t, locale, campaigns, balance] = await Promise.all([
    getTranslations("app.campaigns"),
    getLocale(),
    listCampaigns(scope.accountId),
    db.creditBalance.findUnique({ where: { accountId: scope.accountId }, select: { balance: true } }),
  ]);
  const visible = campaigns.filter((c) => sees(scope.perfis, c.profileId));
  return (
    <CampaignsScreen
      t={t as unknown as Translate}
      campaigns={visible}
      locale={locale}
      canEdit={can(scope.papel, "gerirConta")}
      balance={t("balance", { balance: balance?.balance ?? 0 })}
    />
  );
}
