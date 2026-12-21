import type { Metadata } from "next";
import Link from "@/features/site/local-link";
import { DotPair } from "@/features/site/dot-field";
import { getLocale, getTranslations } from "next-intl/server";

import { localizedCanonical, languagesOf, pageOpenGraph } from "@/features/site/public";
import { POST_UPDATED_AT, POSTS } from "@/features/site/slugs";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("blog");
  const title = t("title", { count: POSTS.length });
  const url = localizedCanonical("/blog", await getLocale());
  return {
    title,
    description: t("lede"),
    alternates: { canonical: url, languages: languagesOf("/blog") },
    robots: { index: true, follow: true },
    openGraph: pageOpenGraph("/blog", await getLocale(), { title, description: t("lede") }),
  };
}

export default async function BlogPage() {
  const t = await getTranslations("blog");
  const format = new Intl.DateTimeFormat(await getLocale(), { dateStyle: "medium", timeZone: "UTC" });
  return (
    <>
      <section className="page-hero band band-first">
        <DotPair seed={31} />
        <h1>{t("title", { count: POSTS.length })}</h1>
        <p className="page-hero-lede">{t("lede")}</p>
      </section>
      <section className="band">
        <div className="feature-related">
          {POSTS.map((slug) => (
            <Link key={slug} className="ring tile-link" href={`/blog/${slug}`}>
              <span className="ring-card">
                <span className="tile-name">{t("updated", { date: format.format(new Date(POST_UPDATED_AT[slug])) })}</span>
                <span className="tile-title">{t(`posts.${slug}.title`)}</span>
                <span className="tile-cost">{t(`posts.${slug}.lede`)}</span>
                <span className="tile-more">{t("read")}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}
