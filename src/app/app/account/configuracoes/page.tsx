import { screenTitle } from "@/demo/health";
import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { blockUnlessAdmin } from "@/features/admin/admin-access";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("settings")) } };
}

export default async function LegacySettings() {
  await blockUnlessAdmin();
  redirect("/app/settings");
}
