import type { Metadata } from "next";
import Link from "@/features/site/local-link";
import { DotPair } from "@/features/site/dot-field";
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
      <section className="page-hero band band-first">
        <DotPair seed={17} />
        <h1>{t("hub.title", { count: SLUGS.length })}</h1>
        <p className="page-hero-lede">{t("hub.lede", { from: lowestPaidPrice() })}</p>
        <DiscountNote className="feature-note" />
      </section>
      <section className="band">
        <div className="feature-related">
          {SLUGS.map((slug) => (
            <Link key={slug} className="ring tile-link" href={`/features/${slug}`}>
              <span className="ring-card">
                <span className="tile-name">{t(`items.${slug}.name`)}</span>
                <span className="tile-title">{t(`items.${slug}.title`)}</span>
                <span className="tile-cost">{slug === "grid" && gridCost ? gridCost : slug === "credits" ? t("items.credits.cost", { price: from }) : t(`items.${slug}.cost`, featureCost(slug))}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}
