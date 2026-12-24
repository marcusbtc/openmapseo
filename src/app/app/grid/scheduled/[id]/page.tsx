import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { screenTitle } from "@/demo/health";
import type { PageQuery } from "@/features/businesses/address";
import { itemScreen } from "@/features/businesses/business-screen";
import { campaignBusiness } from "@/features/campaigns/campaign-business";
import { CampaignEditor } from "@/features/campaigns/editor";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.campaigns");
  return { title: { absolute: screenTitle(t("editTitle")) } };
}

export default async function EditCampaignPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<PageQuery> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const screen = await itemScreen(`/app/grid/scheduled/${encodeURIComponent(id)}`, sp, (accountId) => campaignBusiness(accountId, id), "/app/grid/scheduled");
  if (screen.notice) return screen.notice;
  return <CampaignEditor id={id} business={screen.business} />;
}
