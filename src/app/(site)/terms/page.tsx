import type { Metadata } from "next";
import { getTranslations, getLocale } from "next-intl/server";

import { LegalPage } from "@/features/site/legal-page";
import { localizedCanonical, languagesOf, pageOpenGraph } from "@/features/site/public";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("site.legal.terms");
  return {
    title: t("title"),
    description: t("lede"),
    alternates: { canonical: localizedCanonical("/terms", await getLocale()), languages: languagesOf("/terms") },
    openGraph: pageOpenGraph("/terms", await getLocale(), { title: t("title"), description: t("lede") }),
  };
}

export default function Page() {
  return <LegalPage which="terms" />;
}
