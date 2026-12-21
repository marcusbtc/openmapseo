import type { Metadata } from "next";
import Link from "@/features/site/local-link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";

import { Prose } from "@/demo/components/prose";
import { postJsonLd, postText, postUpdated } from "@/features/site/articles";
import { parseLocale } from "@/platform/i18n/locale";
import { localizedCanonical, languagesOf, pageOpenGraph } from "@/features/site/public";
import { ePost, POSTS } from "@/features/site/slugs";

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
  const locale = parseLocale(await getLocale());
  const blog = await getTranslations("blog");
  const text = postText(slug, locale);
  return (
    <article className="article">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(postJsonLd(slug, locale)) }} />
      <Link className="k" href="/blog">
        {blog("title", { count: POSTS.length })}
      </Link>
      <h1 className="h1">{text.title}</h1>
      <p className="p">{text.lede}</p>
      <p className="s">{postUpdated(slug, locale)}</p>
      <Prose texto={text.body} />
    </article>
  );
}
