import type { Metadata } from "next";
import { getTranslations, getLocale } from "next-intl/server";

import { DocsList } from "@/features/site/docs-list";
import { Prose } from "@/demo/components/prose";
import { docText } from "@/features/site/articles";
import { localizedCanonical, languagesOf, pageOpenGraph } from "@/features/site/public";
import { parseLocale } from "@/platform/i18n/locale";
import { DOCS } from "@/features/site/slugs";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("site.docsHub");
  const title = t("title", { count: DOCS.length });
  const url = localizedCanonical("/docs", await getLocale());
  return {
    title,
    description: t("lede"),
    alternates: { canonical: url, languages: languagesOf("/docs") },
    robots: { index: true, follow: true },
    openGraph: pageOpenGraph("/docs", await getLocale(), { title, description: t("lede") }),
  };
}

export default async function DocsPage() {
  const t = await getTranslations("site");
  const first = DOCS[0];
  return (
    <div className="docs-page">
      <header className="docs-head">
        <h1 className="h1">{t("docsHub.title", { count: DOCS.length })}</h1>
        <p className="p">{t("docsHub.lede")}</p>
      </header>
      <div className="docs">
        <DocsList />
        <article className="article docs-card">
          <h2 className="h2">{t(`docs.${first}.title`)}</h2>
          <Prose texto={docText(first, parseLocale(await getLocale())).body} />
        </article>
      </div>
    </div>
  );
}
