import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";

import { ClientPanelPage } from "@/features/clients/panel-page";
import { clientPanel } from "@/features/clients/store";
import { clientBrand } from "@/features/reports/brand";
import { sharedLinkMetadata } from "@/features/reports/shared-missing";

import "@/features/reports/shared-report.css";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const panel = await clientPanel((await params).token);
  if (!panel) return sharedLinkMetadata();
  const [brand, t] = await Promise.all([clientBrand(panel.accountId), getTranslations({ locale: await getLocale(), namespace: "app.clientPanel" })]);
  const title = `${t("badge")}: ${panel.name} · ${brand.name}`;
  return { title: { absolute: title }, description: t("count", { n: panel.locations.length }), openGraph: { title, siteName: brand.name }, robots: { index: false, follow: false }, referrer: "no-referrer" };
}

export default async function PanelPage({ params }: Props) {
  const panel = await clientPanel((await params).token);
  if (!panel) notFound();
  const [brand, locale] = await Promise.all([clientBrand(panel.accountId), getLocale()]);
  return <ClientPanelPage panel={panel} brand={brand} lang={locale} />;
}
