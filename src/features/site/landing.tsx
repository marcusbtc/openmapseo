import { ArrowRight } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { isBillingOn } from "@/features/billing/mode";
import { DotPair } from "@/features/site/dot-field";
import { FinalCall } from "@/features/site/final-call";
import { HOME_FAQ, HOME_STEPS, HOME_WORKS, faqAnswer } from "@/features/site/home-content";
import { HomeFigures } from "@/features/site/home-figures";
import { HomeOpenSource } from "@/features/site/home-open-source";
import { HomePanel } from "@/features/site/home-panel";
import { publicRepoUrl } from "@/features/site/legal";
import Link from "@/features/site/local-link";
import { CLAIM_GRID_SIDE } from "@/features/site/price-claims";
import { SiteVideo } from "@/features/site/site-video";

export async function Landing() {
  const t = await getTranslations("site.home");
  const repo = publicRepoUrl();
  return (
    <div className="home">
      <section className="home-hero band band-first" aria-labelledby="inicio-titulo">
        <DotPair seed={11} />
        <div className="home-hero-text">
          {repo ? (
            <Link className="hero-badge" href="/docs/self-host">
              <span>{t("openBadge")}</span>
              {t("openGuide")}
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          ) : null}
          <h1 id="inicio-titulo">
            {t("titleLead")} <span className="accent">{t("titleAccent")}</span>
          </h1>
          <p className="home-hero-lede">{t("lede")}</p>
          <div className="home-actions">
            <Link className="btn-solid" href="/signup">
              {t("cta")}
            </Link>
            <Link className="btn-line" href="/demo">
              {t("seeDemo")}
            </Link>
          </div>
        </div>
        <div className="ring home-hero-demo">
          <HomePanel />
        </div>
      </section>

      <section className="home-with band" aria-labelledby="home-with-title">
        <h2 id="home-with-title" className="band-kicker">
          {t("worksWith")}
        </h2>
        <ul>
          {HOME_WORKS.map((item) => (
            <li key={item}>{t(`works.${item}`)}</li>
          ))}
        </ul>
      </section>

      <section className="home-phrase band" aria-labelledby="home-phrase-title">
        <div className="band-head">
          <h2 id="home-phrase-title">
            {t("statement")} <span className="accent">{t("statementQuiet")}</span>
          </h2>
          <p className="band-sub">{t("statementBody", { size: CLAIM_GRID_SIDE, points: CLAIM_GRID_SIDE * CLAIM_GRID_SIDE })}</p>
        </div>
        <div className="band-body">
          <p className="band-kicker">{t("videoTitle")}</p>
          <div className="ring">
            <SiteVideo id="demo" />
          </div>
        </div>
      </section>

      <section className="home-section band" aria-labelledby="inicio-funcoes">
        <div className="band-head band-head-row">
          <h2 id="inicio-funcoes">{t("featuresTitle")}</h2>
          <Link className="btn-line" href="/features">
            {t("seeFeatures")}
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>
        <HomeFigures />
      </section>

      <section className="home-steps-section band" aria-labelledby="inicio-passos">
        <div className="band-head">
          <h2 id="inicio-passos">{t("howTitle")}</h2>
        </div>
        <ol className="home-steps">
          {HOME_STEPS.map((step) => (
            <li key={step} className="ring">
              <span className="ring-card">
                <span className="home-step-n" aria-hidden="true">
                  {String(step).padStart(2, "0")}
                </span>
                <span className="home-step-title">{t(`step${step}Title`)}</span>
                <span className="home-step-text">{t(`step${step}`)}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>

      {repo ? <HomeOpenSource repo={repo} /> : null}

      <section className="band" aria-labelledby="home-pricing-title">
        <div className="band-head band-head-row">
          <h2 id="home-pricing-title">{t("pricingTitle")}</h2>
          <Link className="btn-line" href="/pricing">
            {t("seePricing")}
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>
        <p className="band-sub">{t("pricingLede")}</p>
      </section>

      <section className="home-faq band" aria-labelledby="inicio-faq">
        <h2 id="inicio-faq">{t("faqTitle")}</h2>
        <div>
          {HOME_FAQ.map((item, index) => (
            <details key={item} open={index === 0}>
              <summary>
                {t(`faq${item}q`)}
                <span aria-hidden="true">+</span>
              </summary>
              <p>{faqAnswer((key, values) => t(key, values), item)}</p>
            </details>
          ))}
        </div>
      </section>

      <FinalCall title={t("finalTitle")} note={isBillingOn() ? t("finalNote") : null} primary={t("cta")} secondary={t("seePricing")} secondaryHref="/pricing" />
    </div>
  );
}
