import { domainOf, giveSites, type BusinessWorld } from "@/features/businesses/page-test/sites";
import { db } from "@/platform/db/db";

import type { BacklinksReading, OverviewReading } from "./read";

export async function domainsOfBoth({ accountId, main, second }: BusinessWorld): Promise<void> {
  await giveSites({ main, second });
  for (const profileId of [main, second]) {
    const domain = domainOf(profileId);
    const overview: OverviewReading = { organic: { traffic: 40, keywords: 9, top3: 1, top10: 3, usdValue: 12, newKeywords: 1, lostKeywords: 0, paidKeywords: 0 }, pages: [{ url: `https://${domain}/bread`, traffic: 20, keywords: 4, top3: 1 }] };
    const backlinks: BacklinksReading = {
      authority: 20,
      backlinks: 3,
      domains: 2,
      nofollowDomains: 0,
      broken: 0,
      spam: null,
      since: null,
      items: [{ domain: "news.example.com", url: "https://news.example.com/a", target: `https://${domain}/`, anchor: `Anchor text of ${profileId}`, dofollow: true, strength: 10, firstSeen: null, spam: null }],
    };
    await db.domainAnalysis.create({ data: { accountId, profileId, reference: `domain-of-${profileId}`, domain, country: "BR", overviewJson: JSON.stringify(overview), backlinksJson: JSON.stringify(backlinks), doneAt: new Date(Date.now() + 1_000) } });
    await db.domainAnalysis.create({ data: { accountId, profileId, reference: `rival-domain-of-${profileId}`, domain: `rival-${profileId}.example.com`, country: "BR", doneAt: new Date(Date.now() - 60_000) } });
  }
}
