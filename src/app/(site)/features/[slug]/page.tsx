import type { Metadata } from "next";
import Link from "@/features/site/local-link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";

import { Pins } from "@/features/site/pins";
import { SAMPLE_GRID_DATA, sampleGridRanks, sampleGridStats } from "@/demo/grid";
import { SAMPLE_HEALTH_SCORE } from "@/demo/health";
import { FeatureFigure } from "@/features/site/feature-figures";
import { SiteVideo } from "@/features/site/site-video";
import { featureVideo } from "@/features/site/videos";
import { activeDiscount } from "@/features/billing/discount";
import { DiscountNote } from "@/features/billing/discount-note";
import { gridNote } from "@/features/billing/discount-texts";
import { MONTHLY_PLANS } from "@/features/billing/offer";
import { listPrice, regularPrice } from "@/features/gbp/prices";
import { OfferCards } from "@/features/site/offer-cards";

import { localizedCanonical, languagesOf, pageOpenGraph } from "@/features/site/public";
import { eSlug, featureCost, featureNumbers, hasFigure, related, SLUGS, type FeatureSlug } from "@/features/site/resources";

const SAMPLE_GRID_POINTS = 7 * 7;

const COM_GRADE: ReadonlySet<FeatureSlug> = new Set(["grid", "categories", "pre-analysis", "keywords"]);

type Params = { slug: string };

export function generateStaticParams() {
  return SLUGS.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  if (!eSlug(slug)) return {};
  const t = await getTranslations(`site.items.${slug}`);
  const url = localizedCanonical(`/features/${slug}`, await getLocale());
  const lede = t("lede", { count: MONTHLY_PLANS.length, ...featureCost(slug) });
  return {
    title: t("title"),
    description: lede,
    alternates: { canonical: url, languages: languagesOf(`/features/${slug}`) },
    robots: { index: true, follow: true },
    openGraph: pageOpenGraph(`/features/${slug}`, await getLocale(), { title: t("title"), description: lede }),
  };
}

export default async function FeaturePage({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  if (!eSlug(slug)) notFound();
  const t = await getTranslations(`site.items.${slug}`);
  const site = await getTranslations("site");
  const ceu = await getTranslations("ceu");
  const home = await getTranslations("site.home");
  const locale = await getLocale();
  const numbers = featureNumbers(slug);
  const discountText = (await getTranslations("discount")) as unknown as (key: string, values?: Record<string, string | number>) => string;
  const gridRow = slug === "grid" && activeDiscount(new Date()) ? gridNote(discountText, listPrice("gradePonto", SAMPLE_GRID_POINTS), regularPrice("gradePonto", SAMPLE_GRID_POINTS)) : null;
  const launch = activeDiscount(new Date()) !== null && t.has("priceLaunch");
  const row = gridRow ?? (numbers ? t(launch ? "priceLaunch" : "price", numbers) : null);
  const values = { count: MONTHLY_PLANS.length, ...(numbers ?? {}) };
  const video = featureVideo(slug);
  const stats = sampleGridStats();
  return (
    <>
      <section className="page-top">
        <Link className="k" href="/features">
          {site("links.features")}
        </Link>
        <h1 className="h1">{t("title")}</h1>
        <p className="p">{t("lede", values)}</p>
        <p className="p">{t("benefit", values)}</p>
        {numbers && Object.keys(numbers).length > 0 ? <DiscountNote className="p" /> : null}
      </section>
      {video ? <SiteVideo id={video} /> : null}
      {COM_GRADE.has(slug) ? (
        <div className="feature">
          <div className="map">
            <Pins
              grade={sampleGridRanks(SAMPLE_GRID_DATA)}
              voce={home("panel.you")}
              rotulo={home("panel.gridTitle")}
            />
          </div>
          <div className="col">
            {row ? <p className="h4">{row}</p> : null}
            <pre className="code">{`$ ${ceu("exemploComando")}\n${ceu("exemploBloco", { quick: listPrice("preAnaliseRapida"), points: stats.points, average: stats.average.toLocaleString(locale), health: SAMPLE_HEALTH_SCORE })}`}</pre>
            <p className="s">{ceu("exemploNota")}</p>
          </div>
        </div>
      ) : hasFigure(slug) ? (
        <div className="feature">
          <FeatureFigure slug={slug} />
          <div className="col">
            {row ? <p className="h4">{row}</p> : null}
            <p className="p">{t("note", values)}</p>
            <p className="s">{site("figures.sample")}</p>
          </div>
        </div>
      ) : row ? (
        <p className="h4">{row}</p>
      ) : null}
      {slug === "credits" ? (
        <OfferCards />
      ) : null}
      <nav className="row related" aria-label={site("links.related")}>
        <span className="k">{site("links.related")}</span>
        {related(slug).map((item) => (
          <Link key={item} href={`/features/${item}`}>
            {site(`items.${item}.title`)}
          </Link>
        ))}
        <Link href="/">{site("links.home")}</Link>
      </nav>
    </>
  );
}
