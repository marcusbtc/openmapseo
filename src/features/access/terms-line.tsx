import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { localizedPath } from "@/features/site/locale-route";
import type { Locale } from "@/platform/i18n/locale";

export async function TermsLine({ locale }: { locale: Locale }) {
  const t = await getTranslations("acesso");
  return (
    <p className="ac-legal">
      {t.rich("loginTerms", {
        terms: (text) => <Link prefetch={false} href={localizedPath("/terms", locale)}>{text}</Link>,
        privacy: (text) => <Link prefetch={false} href={localizedPath("/privacy", locale)}>{text}</Link>,
      })}
    </p>
  );
}
