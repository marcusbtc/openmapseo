import { getLocale } from "next-intl/server";
import type { ReactNode } from "react";

import { ClientTexts } from "@/platform/i18n/client-texts/client-texts";
import { parseLocale } from "@/platform/i18n/locale";
import "@/ui/styles/app.css";
import "@/ui/styles/panels.css";
import "@/features/account/account.css";
import "@/ui/styles/guides.css";
import "@/ui/styles/oml.css";
import "@/ui/styles/settings.css";
import "@/features/onboarding/onboarding.css";
import "@/features/onboarding/quiz.css";

export const dynamic = "force-dynamic";

export default async function StepsLayout({ children }: { children: ReactNode }) {
  const locale = parseLocale(await getLocale());
  return (
    <div className="app cx-onboarding">
      <div className="cx-background" aria-hidden="true" />
      <ClientTexts locale={locale}>{children}</ClientTexts>
    </div>
  );
}
