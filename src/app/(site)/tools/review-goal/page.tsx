import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { ReviewGoalCalculator } from "@/features/review-goal/calculator";
import "@/features/review-goal/review-goal.css";
import Link from "@/features/site/local-link";
import { localizedCanonical, languagesOf, pageOpenGraph } from "@/features/site/public";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("site.tools.reviewGoal");
  const url = localizedCanonical("/tools/review-goal", await getLocale());
  return {
    title: t("title"),
    description: t("lede"),
    alternates: { canonical: url, languages: languagesOf("/tools/review-goal") },
    robots: { index: true, follow: true },
    openGraph: pageOpenGraph("/tools/review-goal", await getLocale(), { title: t("title"), description: t("lede") }),
  };
}

export default async function ReviewGoalPage() {
  const t = await getTranslations("site.tools.reviewGoal");
  return (
    <>
      <section className="page-top">
        <p className="k">{t("kicker")}</p>
        <h1 className="h1">{t("title")}</h1>
        <p className="p">{t("lede")}</p>
      </section>
      <section className="card tool-card" aria-label={t("calculatorLabel")}>
        <ReviewGoalCalculator start={{ rating: 4.3, count: 128 }} />
      </section>
      <section className="col tool-text" aria-labelledby="review-goal-how">
        <h2 className="h2" id="review-goal-how">
          {t("howTitle")}
        </h2>
        <p className="p">{t("howBody")}</p>
        <p className="p">{t("tipsBody")}</p>
        <p className="p">
          {t("appNote")} <Link href="/features/reviews">{t("appLink")}</Link>
        </p>
      </section>
    </>
  );
}
