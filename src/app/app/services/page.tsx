import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { OffersPage } from "@/features/offers/offers-page";
import { screenTitle } from "@/demo/health";
import type { PageQuery } from "@/features/businesses/address";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("services")) } };
}

export default async function Page({ searchParams }: { searchParams: Promise<PageQuery> }) {
  return <OffersPage tipo="services" query={await searchParams} />;
}
