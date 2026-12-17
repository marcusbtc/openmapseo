import type { Metadata } from "next";
import { getTranslations, getLocale } from "next-intl/server";

import { DocsList } from "@/features/site/docs-list";
import { Prose } from "@/demo/components/prose";
import { docBody } from "@/features/site/doc-body";
import { localizedCanonical, languagesOf, DOCS, pageOpenGraph } from "@/features/site/public";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("site.docsHub");
  const url = localizedCanonical("/docs", await getLocale());
  return {
    title: t("title"),
    description: t("lede"),
    alternates: { canonical: url, languages: languagesOf("/docs") },
    robots: { index: true, follow: true },
    openGraph: pageOpenGraph("/docs", await getLocale(), { title: t("title"), description: t("lede") }),
  };
}

export default async function DocsPage() {
  const t = await getTranslations("site");
  const first = DOCS[0];
  return (
    <div className="docs-page">
      <header className="docs-head">
        <h1 className="h1">{t("docsHub.title")}</h1>
        <p className="p">{t("docsHub.lede")}</p>
      </header>
      <div className="docs">
        <DocsList />
        <article className="article docs-card">
          <h2 className="h2">{t(`docs.${first}.title`)}</h2>
          <Prose texto={await docBody(first)} />
        </article>
      </div>
    </div>
  );
}
