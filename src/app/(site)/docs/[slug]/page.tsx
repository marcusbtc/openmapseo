import type { Metadata } from "next";
import Link from "@/features/site/local-link";
import { notFound } from "next/navigation";
import { getTranslations, getLocale } from "next-intl/server";

import { Prose } from "@/demo/components/prose";
import { DocsList } from "@/features/site/docs-list";
import { docText } from "@/features/site/articles";
import { parseLocale } from "@/platform/i18n/locale";
import { localizedCanonical, languagesOf, pageOpenGraph } from "@/features/site/public";
import { DOCS, eDoc } from "@/features/site/slugs";

type Params = { slug: string };

export function generateStaticParams() {
  return DOCS.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  if (!eDoc(slug)) return {};
  const t = await getTranslations(`site.docs.${slug}`);
  const url = localizedCanonical(`/docs/${slug}`, await getLocale());
  return {
    title: t("title"),
    description: t("lede"),
    alternates: { canonical: url, languages: languagesOf(`/docs/${slug}`) },
    robots: { index: true, follow: true },
    openGraph: pageOpenGraph(`/docs/${slug}`, await getLocale(), { title: t("title"), description: t("lede") }),
  };
}

export default async function DocPage({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  if (!eDoc(slug)) notFound();
  const t = await getTranslations(`site.docs.${slug}`);
  const site = await getTranslations("site");
  return (
    <div className="docs-page">
      <header className="docs-head">
        <Link className="k" href="/docs">
          {site("links.docs")}
        </Link>
      </header>
      <div className="docs">
        <DocsList atual={slug} />
        <article className="article docs-card">
          <h1 className="h1">{t("title")}</h1>
          <p className="p">{t("lede")}</p>
          <Prose texto={docText(slug, parseLocale(await getLocale())).body} />
        </article>
      </div>
    </div>
  );
}
