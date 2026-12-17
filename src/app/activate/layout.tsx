import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import "@/ui/styles/app.css";
import "@/ui/styles/panels.css";
import "@/features/account/account.css";
import "@/ui/styles/oml.css";
import "@/ui/styles/settings.css";
import "@/features/onboarding/onboarding.css";
import "@/features/paywall/paywall.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("paywall");
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

export default async function ActivateLayout({ children }: { children: ReactNode }) {
  const [locale, messages] = await Promise.all([getLocale(), getMessages()]);
  return (
    <div className="app cx-onboarding">
      <div className="cx-background" aria-hidden="true" />
      <NextIntlClientProvider locale={locale} messages={messages}>
        {children}
      </NextIntlClientProvider>
    </div>
  );
}
