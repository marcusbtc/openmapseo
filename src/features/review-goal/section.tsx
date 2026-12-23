import { getTranslations } from "next-intl/server";

import { withBusiness } from "@/features/businesses/address";
import { knownOwnRating } from "@/features/gbp/own-rating-store";
import { db } from "@/platform/db/db";

import { ReviewGoalCalculator } from "./calculator";
import { competitorRivals } from "./store";

export async function ReviewGoalSection({ accountId, profileId }: { accountId: string; profileId: string }) {
  const profile = await db.googleProfile.findFirst({
    where: { id: profileId, accountId },
    select: { id: true, ratingHundredths: true, reviewCount: true, updatedAt: true },
  });
  if (!profile) return null;
  const [known, rivals, t] = await Promise.all([knownOwnRating(accountId, profile), competitorRivals(accountId, profile.id), getTranslations("reviewGoal")]);
  return (
    <details className="oml-fold oml-fold-box" data-review-goal-section="">
      <summary>{t("appTitle")}</summary>
      <p className="oml-s">{t("appLede")}</p>
      <ReviewGoalCalculator key={profileId} start={{ rating: known.rating, count: known.reviewCount }} rivals={rivals} competitorsHref={withBusiness("/app/competitors", profileId)} heading="h3" look="app" />
    </details>
  );
}
