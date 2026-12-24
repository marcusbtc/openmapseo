import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { screenTitle } from "@/demo/health";
import type { PageQuery } from "@/features/businesses/address";
import { businessScreen } from "@/features/businesses/business-screen";
import { CampaignEditor } from "@/features/campaigns/editor";
import { cleanKeyword, KEYWORDS_MAX } from "@/features/campaigns/keywords";
import { readKeywordList } from "@/features/keyword-lists/store";
import { currentScope } from "@/features/team/scope";
import { gridSize } from "@/features/grid/model";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.campaigns");
  return { title: { absolute: screenTitle(t("newTitle")) } };
}

export default async function NewCampaignPage({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const sp = await searchParams;
  const screen = await businessScreen("/app/grid/scheduled/new", sp);
  if (screen.notice) return screen.notice;
  const keyword = typeof sp.q === "string" ? cleanKeyword(sp.q) : "";
  const size = typeof sp.n === "string" ? gridSize(Number(sp.n)) : null;
  const scope = typeof sp.list === "string" ? await currentScope() : null;
  const list = scope && typeof sp.list === "string" ? await readKeywordList(scope.accountId, sp.list, screen.business?.id ?? null, scope.perfis) : null;
  const keywords = list?.items.slice(0, KEYWORDS_MAX).map((item) => item.keyword);
  return <CampaignEditor business={screen.business} keyword={keyword || undefined} size={size ?? undefined} keywords={keywords} />;
}
