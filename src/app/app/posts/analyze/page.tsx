import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { PageHeader } from "@/ui/app/page-header";
import { EngineScreen } from "@/features/engines/engine-screen";
import { GoogleEdit } from "@/features/posts/google-edit";
import { screenTitle } from "@/demo/health";
import { screenTarget } from "@/features/extension/business-target";
import { cameFromLink } from "@/features/extension/target";

import "@/ui/app/reviews-posts.css";
import type { PageQuery } from "@/features/businesses/address";
import { businessScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("postsAnalysis")) } };
}

export default async function PostAnalysis({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const sp = await searchParams;
  const screen = await businessScreen("/app/posts/analyze", sp);
  if (screen.notice) return screen.notice;
  const businessId = screen.business?.id ?? null;
  const [t, { target, own }] = await Promise.all([getTranslations("app.alvo"), screenTarget(sp, businessId)]);
  return (
    <div className="oml-page ap">
      <PageHeader title={t("postsTitle")} lede={t("postsLede")}>
        <BusinessSelect />
      </PageHeader>
      <EngineScreen motor="postagens" alvo={target} own={own} businessId={businessId} doLink={cameFromLink(sp)} />
      <GoogleEdit business={screen.business} />
    </div>
  );
}
