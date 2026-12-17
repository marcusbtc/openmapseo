import type { Metadata } from "next";
import Link from "@/features/site/local-link";
import { getTranslations, getLocale } from "next-intl/server";

import { activeDiscount } from "@/features/billing/discount";
import { DiscountNote } from "@/features/billing/discount-note";
import { gridLine } from "@/features/billing/discount-texts";
import { entryPrice } from "@/features/billing/fee-text";
import { listPrice, regularPrice } from "@/features/gbp/prices";
import { localizedCanonical, languagesOf, pageOpenGraph } from "@/features/site/public";
import { featureCost, lowestPaidPrice, SLUGS } from "@/features/site/resources";

const SAMPLE_GRID_POINTS = 7 * 7;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("site.hub");
  const url = localizedCanonical("/features", await getLocale());
  const title = t("title", { count: SLUGS.length });
  return {
    title,
    description: t("lede", { from: lowestPaidPrice() }),
    alternates: { canonical: url, languages: languagesOf("/features") },
    robots: { index: true, follow: true },
    openGraph: pageOpenGraph("/features", await getLocale(), { title, description: t("lede", { from: lowestPaidPrice() }) }),
  };
}

export default async function FeaturesPage() {
  const t = await getTranslations("site");
  const discountText = (await getTranslations("discount")) as unknown as (key: string, values?: Record<string, string | number>) => string;
  const from = await entryPrice();
  const gridCost = activeDiscount(new Date()) ? gridLine(discountText, listPrice("gradePonto", SAMPLE_GRID_POINTS), regularPrice("gradePonto", SAMPLE_GRID_POINTS)) : null;
  return (
    <>
      <section className="page-top">
        <h1 className="h1">{t("hub.title", { count: SLUGS.length })}</h1>
        <p className="p">{t("hub.lede", { from: lowestPaidPrice() })}</p>
        <DiscountNote className="p" />
      </section>
      <div className="g3">
        {SLUGS.map((slug) => (
          <Link key={slug} className="tile" href={`/features/${slug}`}>
            <span className="k">{t(`items.${slug}.name`)}</span>
            <span className="h3">{t(`items.${slug}.title`)}</span>
            <span className="s">{slug === "grid" && gridCost ? gridCost : slug === "credits" ? t("items.credits.cost", { price: from }) : t(`items.${slug}.cost`, featureCost(slug))}</span>
          </Link>
        ))}
      </div>
    </>
  );
}
