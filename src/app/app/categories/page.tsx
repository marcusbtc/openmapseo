import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";

import { screenTitle } from "@/demo/health";
import { BUSINESS_PARAM, withBusiness, type PageQuery } from "@/features/businesses/address";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("profile")) } };
}

export default async function LegacyCategories({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const business = (await searchParams)[BUSINESS_PARAM];
  redirect(withBusiness("/app/profile#categories", typeof business === "string" ? business : null));
}
