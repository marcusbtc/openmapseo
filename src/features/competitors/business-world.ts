import type { TwoBusinesses } from "@/features/businesses/action-test/fixtures";
import { db } from "@/platform/db/db";

import type { GapReading } from "./gap";
import type { CompetitorsReading } from "./model";

const siteOf = (profileId: string) => `own-${profileId}.example.com`;

async function addReadings(accountId: string, profileId: string): Promise<void> {
  const place = { address: null, category: null, reviewCount: 10, phone: null, mapsLink: null, latitude: null, longitude: null };
  const reading: CompetitorsReading = {
    version: 1,
    term: `trade of ${profileId}`,
    city: "Asunción",
    source: "dataforseo",
    searched: 2,
    you: { name: `You at ${profileId}`, rank: 2, rating: 4.1, reviewCount: 7, hasSite: true, latitude: null, longitude: null },
    competitors: [{ ...place, placeId: `rival-${profileId}`, name: `Rival of ${profileId}`, rating: 4.5, site: `https://rival-${profileId}.example.com`, rank: 1 }],
  };
  const gap: GapReading = {
    version: 1,
    yourDomain: siteOf(profileId),
    competitorDomain: `rival-${profileId}.example.com`,
    competitorName: `Rival of ${profileId}`,
    country: "BR",
    total: 1,
    keywords: [{ keyword: `gap keyword of ${profileId}`, volume: 90, cpc: null, difficulty: null, rank: 3, url: null }],
  };
  await db.googleProfile.update({ where: { id: profileId }, data: { category: `Trade of ${profileId}`, site: `https://${siteOf(profileId)}` } });
  await db.competitorReading.create({ data: { accountId, profileId, reference: `competitors-of-${profileId}`, term: reading.term, city: reading.city, dataJson: JSON.stringify(reading), credits: 1 } });
  await db.keywordGapReading.create({ data: { accountId, profileId, reference: `gap-of-${profileId}`, competitorDomain: gap.competitorDomain, dataJson: JSON.stringify(gap), credits: 1 } });
}

export async function competitorsOfBoth({ accountId, main, second }: Pick<TwoBusinesses, "accountId" | "main" | "second">): Promise<void> {
  await addReadings(accountId, main);
  await addReadings(accountId, second);
}
