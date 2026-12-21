import type { Metadata } from "next";
import { ArrowRight } from "lucide-react";
import Link from "@/features/site/local-link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";

import { Pins } from "@/features/site/pins";
import { SAMPLE_GRID_DATA, sampleGridRanks, sampleGridStats } from "@/demo/grid";
import { SAMPLE_HEALTH_SCORE } from "@/demo/health";
import { FeatureFigure } from "@/features/site/feature-figures";
import { SiteVideo } from "@/features/site/site-video";
import { featureVideo } from "@/features/site/videos";
import { MONTHLY_PLANS } from "@/features/billing/offer";
import { DotPair } from "@/features/site/dot-field";
import { FinalCall } from "@/features/site/final-call";
import { FeatureTabs, type FeatureTab } from "@/features/site/feature-tabs";
import { isBillingOn } from "@/features/billing/mode";

import { localizedCanonical, languagesOf, pageOpenGraph } from "@/features/site/public";
import { eSlug, featureFacts, hasFigure, hasGridFigure, related, SLUGS } from "@/features/site/resources";

type Params = { slug: string };

export function generateStaticParams() {
  return SLUGS.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  if (!eSlug(slug)) return {};
  const t = await getTranslations(`site.items.${slug}`);
  const url = localizedCanonical(`/features/${slug}`, await getLocale());
  const lede = t("lede", { count: MONTHLY_PLANS.length, ...featureFacts(slug) });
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
  const values = { count: MONTHLY_PLANS.length, ...featureFacts(slug) };
  const video = featureVideo(slug);
  const stats = sampleGridStats();
  const page = await getTranslations("site.featurePage");
  const figures = await getTranslations("site.figures");
  const note = t.has("note") ? t("note", values) : null;
  const cards = [
    { key: "get", text: t("benefit", values) },
    note ? { key: "know", text: note } : null,
  ].filter((card): card is { key: string; text: string } => card !== null);
  const sample = hasGridFigure(slug) ? (
    <>
      <pre className="code">{`$ ${ceu("exemploComando")}\n${ceu("exemploBloco", { points: stats.points, average: stats.average.toLocaleString(locale), health: SAMPLE_HEALTH_SCORE })}`}</pre>
      <p className="s">{ceu("exemploNota")}</p>
    </>
  ) : (
    <>
      <p className="p">{t("benefit", values)}</p>
      <p className="s">{site("figures.sample")}</p>
    </>
  );
  const candidates: Array<FeatureTab | null> = [
    { id: "sample", label: page("sampleTab"), content: sample },
    note ? { id: "know", label: page("know"), content: <p className="p">{note}</p> } : null,
  ];
  const tabs = candidates.filter((tab): tab is FeatureTab => tab !== null);
  const billing = isBillingOn();
  const faq = [
    { key: "cost", q: page("faqCostQ"), a: page("faqCostA") },
    billing ? { key: "try", q: page("faqTryQ"), a: page("faqTryA") } : null,
    { key: "expire", q: page("faqExpireQ"), a: page("faqExpireA") },
    { key: "approve", q: page("faqApproveQ"), a: home("faq3a") },
  ].filter((item): item is { key: string; q: string; a: string } => item !== null);
  return (
    <>
      <section className="feature-hero band band-first">
        <DotPair seed={slug.length * 7 + 3} />
        <Link className="hero-badge" href="/features">
          {site("links.features")}
        </Link>
        <h1 className="feature-title">
          <span>{`${t("name")}.`}</span> <span className="accent">{t("title")}</span>
        </h1>
        <p className="feature-lede">{t("lede", values)}</p>
        <div className="home-actions">
          <Link className="btn-solid" href="/signup">
            {home("cta")}
          </Link>
          <Link className="btn-line" href={video ? "/demo" : "/docs"}>
            {video ? home("seeDemo") : page("docs")}
          </Link>
        </div>
      </section>
      {hasGridFigure(slug) || hasFigure(slug) ? (
        <div className="ring feature-demo">
          <div className="feature-demo-pane">
            <p className="feature-demo-label">{t("name")}</p>
            {hasGridFigure(slug) ? (
              <div className="map">
                <Pins grade={sampleGridRanks(SAMPLE_GRID_DATA)} voce={home("panel.you")} rotulo={home("panel.gridTitle")} />
              </div>
            ) : hasFigure(slug) ? (
              <FeatureFigure slug={slug} t={(key, values) => figures(`${slug}.${key}`, values)} />
            ) : null}
          </div>
          <div className="feature-demo-pane feature-demo-side">
            <FeatureTabs label={page("tabsLabel")} tabs={tabs} />
          </div>
        </div>
      ) : null}
      {video ? (
        <div className="ring feature-video">
          <SiteVideo id={video} />
        </div>
      ) : null}
      <section className="band" aria-labelledby="feature-cards-title">
        <div className="band-head">
          <h2 id="feature-cards-title">
            {page("cardsTitle")}
            <br />
            <span className="accent">{page("cardsAccent")}</span>
          </h2>
        </div>
        <div className="feature-cards" data-count={cards.length}>
          {cards.map((card) => (
            <article key={card.key} className="ring">
              <div className="ring-card">
                <h3>{page(card.key)}</h3>
                <p>{card.text}</p>
              </div>
            </article>
          ))}
        </div>
      </section>
      <section className="band" aria-labelledby="feature-related-title">
        <div className="band-head band-head-row">
          <h2 id="feature-related-title">{page("relatedTitle")}</h2>
          <Link className="btn-line" href="/features">
            {page("allFeatures")}
          </Link>
        </div>
        <div className="feature-related">
          {related(slug).map((item) => (
            <Link key={item} className="ring tile-link" href={`/features/${item}`}>
              <span className="ring-card">
                <span className="tile-name">{site(`items.${item}.name`)}</span>
                <span className="tile-title">{site(`items.${item}.title`)}</span>
                <span className="tile-more">
                  {page("open")}
                  <ArrowRight size={14} aria-hidden="true" />
                </span>
              </span>
            </Link>
          ))}
        </div>
      </section>
      <section className="home-faq band" aria-labelledby="feature-faq-title">
        <h2 id="feature-faq-title">{page("faqTitle", { name: t("name") })}</h2>
        <div>
          {faq.map((item, index) => (
            <details key={item.key} open={index === 0}>
              <summary>
                {item.q}
                <span aria-hidden="true">+</span>
              </summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
      </section>
      <FinalCall title={home("finalTitle")} note={billing ? home("finalNote") : null} primary={home("cta")} secondary={home("seePricing")} secondaryHref="/pricing" />
    </>
  );
}
