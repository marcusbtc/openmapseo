import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { ClientTexts } from "@/platform/i18n/client-texts/client-texts";
import { parseLocale } from "@/platform/i18n/locale";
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
  const locale = parseLocale(await getLocale());
  return (
    <div className="app cx-onboarding">
      <div className="cx-background" aria-hidden="true" />
      <ClientTexts locale={locale}>
        {children}
      </ClientTexts>
    </div>
  );
}
