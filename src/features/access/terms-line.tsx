import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { sourceCodeUrl } from "@/features/site/legal";
import { localizedPath } from "@/features/site/locale-route";
import type { Locale } from "@/platform/i18n/locale";
import { sitePath } from "@/platform/public-site/links";

export async function TermsLine({ locale }: { locale: Locale }) {
  const t = await getTranslations("acesso");
  const terms = sitePath("/terms");
  const privacy = sitePath("/privacy");
  if (!terms || !privacy) {
    return (
      <p className="ac-legal">
        <a href={sourceCodeUrl()}>{t("sourceCode")}</a>
      </p>
    );
  }
  return (
    <p className="ac-legal">
      {t.rich("loginTerms", {
        terms: (text) => <Link prefetch={false} href={localizedPath(terms, locale)}>{text}</Link>,
        privacy: (text) => <Link prefetch={false} href={localizedPath(privacy, locale)}>{text}</Link>,
      })}
    </p>
  );
}
