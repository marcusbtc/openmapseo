import type { Metadata } from "next";
import { ArrowRight } from "lucide-react";
import Link from "@/features/site/local-link";
import { DotPair } from "@/features/site/dot-field";
import { getTranslations, getLocale } from "next-intl/server";

import { localizedCanonical, languagesOf, pageOpenGraph } from "@/features/site/public";
import { SLUGS } from "@/features/site/resources";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("site.hub");
  const url = localizedCanonical("/features", await getLocale());
  const title = t("title", { count: SLUGS.length });
  return {
    title,
    description: t("lede"),
    alternates: { canonical: url, languages: languagesOf("/features") },
    robots: { index: true, follow: true },
    openGraph: pageOpenGraph("/features", await getLocale(), { title, description: t("lede") }),
  };
}

export default async function FeaturesPage() {
  const t = await getTranslations("site");
  return (
    <>
      <section className="page-hero band band-first">
        <DotPair seed={17} />
        <h1>{t("hub.title", { count: SLUGS.length })}</h1>
        <p className="page-hero-lede">{t("hub.lede")}</p>
      </section>
      <section className="band">
        <div className="feature-related">
          {SLUGS.map((slug) => (
            <Link key={slug} className="ring tile-link" href={`/features/${slug}`}>
              <span className="ring-card">
                <span className="tile-name">{t(`items.${slug}.name`)}</span>
                <span className="tile-title">{t(`items.${slug}.title`)}</span>
                <span className="tile-more">
                  {t("featurePage.open")}
                  <ArrowRight size={14} aria-hidden="true" />
                </span>
              </span>
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}
