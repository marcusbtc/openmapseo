import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { screenTitle } from "@/demo/health";
import { CampaignEditor } from "@/features/campaigns/editor";
import { cleanKeyword } from "@/features/campaigns/keywords";
import { gridSize } from "@/features/grid/model";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.campaigns");
  return { title: { absolute: screenTitle(t("newTitle")) } };
}

export default async function NewCampaignPage({ searchParams }: { searchParams: Promise<{ q?: string | string[]; n?: string | string[] }> }) {
  const sp = await searchParams;
  const keyword = typeof sp.q === "string" ? cleanKeyword(sp.q) : "";
  const size = typeof sp.n === "string" ? gridSize(Number(sp.n)) : null;
  return <CampaignEditor keyword={keyword || undefined} size={size ?? undefined} />;
}
