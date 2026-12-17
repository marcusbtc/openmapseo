import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { OffersPage } from "@/features/offers/offers-page";
import { screenTitle } from "@/demo/health";
import { clientGuard } from "@/features/team/guard";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("services")) } };
}

export default async function Page() {
  const lockout = await clientGuard();
  if (lockout) return lockout;
  return <OffersPage tipo="services" />;
}
