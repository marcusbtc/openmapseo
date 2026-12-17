import type { Metadata } from "next";
import Link from "@/features/site/local-link";
import { getLocale, getTranslations } from "next-intl/server";

import { localizedCanonical, languagesOf, POST_UPDATED_AT, POSTS, pageOpenGraph } from "@/features/site/public";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("blog");
  const url = localizedCanonical("/blog", await getLocale());
  return {
    title: t("title"),
    description: t("lede"),
    alternates: { canonical: url, languages: languagesOf("/blog") },
    robots: { index: true, follow: true },
    openGraph: pageOpenGraph("/blog", await getLocale(), { title: t("title"), description: t("lede") }),
  };
}

export default async function BlogPage() {
  const t = await getTranslations("blog");
  const format = new Intl.DateTimeFormat(await getLocale(), { dateStyle: "medium", timeZone: "UTC" });
  return (
    <>
      <div className="page-top">
        <h1 className="h1">{t("title")}</h1>
        <p className="p">{t("lede")}</p>
      </div>
      <div className="g3">
        {POSTS.map((slug) => (
          <Link key={slug} className="tile" href={`/blog/${slug}`}>
            <span className="k">{t("updated", { date: format.format(new Date(POST_UPDATED_AT[slug])) })}</span>
            <span className="h3">{t(`posts.${slug}.title`)}</span>
            <span className="s">{t(`posts.${slug}.lede`)}</span>
            <span>{t("read")}</span>
          </Link>
        ))}
      </div>
    </>
  );
}
