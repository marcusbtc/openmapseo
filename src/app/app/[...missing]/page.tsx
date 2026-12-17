import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { screenTitle } from "@/demo/health";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("acesso");
  return { title: { absolute: screenTitle(t("missing")) } };
}

export default function MissingAppScreen() {
  notFound();
}
