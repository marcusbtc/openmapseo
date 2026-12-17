import { listPrice } from "@/features/gbp/prices";
import type { Metadata } from "next";
import Link from "@/features/site/local-link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";

import { Prose } from "@/demo/components/prose";
import { localizedCanonical, languagesOf, ePost, POST_UPDATED_AT, POSTS, pageOpenGraph } from "@/features/site/public";

type Params = { slug: string };

export function generateStaticParams() {
  return POSTS.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  if (!ePost(slug)) return {};
  const t = await getTranslations(`blog.posts.${slug}`);
  const url = localizedCanonical(`/blog/${slug}`, await getLocale());
  return {
    title: t("title"),
    description: t("lede"),
    alternates: { canonical: url, languages: languagesOf(`/blog/${slug}`) },
    robots: { index: true, follow: true },
    openGraph: pageOpenGraph(`/blog/${slug}`, await getLocale(), { title: t("title"), description: t("lede"), type: "article" }),
  };
}

export default async function PostPage({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  if (!ePost(slug)) notFound();
  const t = await getTranslations(`blog.posts.${slug}`);
  const blog = await getTranslations("blog");
  const article = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: t("title"),
    description: t("lede"),
    url: localizedCanonical(`/blog/${slug}`, await getLocale()),
    inLanguage: await getLocale(),
    dateModified: POST_UPDATED_AT[slug],
  };
  const format = new Intl.DateTimeFormat(await getLocale(), { dateStyle: "medium", timeZone: "UTC" });
  return (
    <article className="article">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(article) }} />
      <Link className="k" href="/blog">
        {blog("title")}
      </Link>
      <h1 className="h1">{t("title")}</h1>
      <p className="p">{t("lede")}</p>
      <p className="s">{blog("updated", { date: format.format(new Date(POST_UPDATED_AT[slug])) })}</p>
      <Prose texto={t("body", { keyword: listPrice("categoriasPalavra"), batch: listPrice("avaliacoesPor100") })} />
    </article>
  );
}
