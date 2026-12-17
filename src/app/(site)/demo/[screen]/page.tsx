import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, getLocale } from "next-intl/server";

import { SCREENS, Screen, type ScreenId } from "@/demo/components/screens";
import { screenTitle } from "@/demo/health";
import { localizedCanonical, languagesOf, pageOpenGraph } from "@/features/site/public";

export function generateStaticParams() {
  return SCREENS.map((screen) => ({ screen }));
}

export async function generateMetadata({ params }: { params: Promise<{ screen: string }> }): Promise<Metadata> {
  const { screen: screenData } = await params;
  if (!SCREENS.includes(screenData as ScreenId)) return { title: { absolute: "Open Map SEO" } };
  const t = await getTranslations(`screens.${screenData as ScreenId}`);
  const title = screenTitle(t("section"));
  return {
    title: { absolute: title },
    alternates: { canonical: localizedCanonical(`/demo/${screenData}`, await getLocale()), languages: languagesOf(`/demo/${screenData}`) },
    openGraph: pageOpenGraph(`/demo/${screenData}`, await getLocale(), { title }),
  };
}

export default async function ScreenPage({ params }: { params: Promise<{ screen: string }> }) {
  const { screen: screenData } = await params;
  if (!SCREENS.includes(screenData as ScreenId)) notFound();
  return <Screen id={screenData as ScreenId} />;
}
