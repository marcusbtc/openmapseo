import "server-only";

import { readLatestReading } from "@/features/health/store";
import { searchTerms, stringList } from "@/features/keyword-suggestions/store";
import type { OfferItem } from "@/features/offers/model";
import { db } from "@/platform/db/db";

import { serviceIdeas, type ServiceIdea } from "./model";

export type ServiceFacts = { rating: { value: number; total: number } | null; ideas: ServiceIdea[] };

export async function serviceFacts(accountId: string, profileId: string, items: readonly OfferItem[]): Promise<ServiceFacts> {
  const profile = await db.googleProfile.findFirst({
    where: { id: profileId, accountId, active: true },
    select: { name: true, city: true, category: true, categoriesJson: true, googleLocation: true, ratingHundredths: true, reviewCount: true },
  });
  if (!profile) return { rating: null, ideas: [] };
  const [terms, reading] = await Promise.all([searchTerms(accountId, profile.googleLocation), readLatestReading(accountId, profileId)]);
  return {
    rating: profile.ratingHundredths ? { value: profile.ratingHundredths / 100, total: profile.reviewCount ?? 0 } : null,
    ideas: serviceIdeas({
      businessName: profile.name,
      city: profile.city,
      primaryCategory: profile.category,
      additionalCategories: stringList(profile.categoriesJson),
      profileServices: reading?.profile.services ?? [],
      searchTerms: terms,
      listed: items.map((item) => item.name),
    }),
  };
}
