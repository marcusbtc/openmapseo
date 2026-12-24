import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";

import { ClientPanelPage } from "@/features/clients/panel-page";
import { clientPanel, sharedClientName } from "@/features/clients/store";
import { clientBrand } from "@/features/reports/brand/brand";
import { sharedLinkMetadata } from "@/features/reports/shared-report/shared-missing";

import "@/ui/styles/app.css";
import "@/ui/styles/oml.css";
import "@/features/home/dashboard.css";
import "@/features/reports/shared-report/shared-report.css";
import "@/features/clients/panel.css";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }>; searchParams: Promise<{ location?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const client = await sharedClientName((await params).token);
  if (!client) return sharedLinkMetadata();
  const [brand, t] = await Promise.all([clientBrand(client.accountId), getTranslations({ locale: await getLocale(), namespace: "app.clientPanel" })]);
  const title = `${t("badge")}: ${client.name} · ${brand.name}`;
  return { title: { absolute: title }, description: t("badge"), openGraph: { title, siteName: brand.name }, robots: { index: false, follow: false }, referrer: "no-referrer" };
}

export default async function PanelPage({ params, searchParams }: Props) {
  const [{ token }, { location }] = await Promise.all([params, searchParams]);
  const panel = await clientPanel(token, location);
  if (!panel) notFound();
  const [brand, locale, messages] = await Promise.all([clientBrand(panel.accountId), getLocale(), getMessages()]);
  return (
    <NextIntlClientProvider locale={locale} messages={{ app: { dashboard: messages.app.dashboard } }}>
      <ClientPanelPage panel={panel} brand={brand} lang={locale} />
    </NextIntlClientProvider>
  );
}
