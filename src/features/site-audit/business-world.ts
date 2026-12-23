import { domainOf, giveSites, type BusinessWorld } from "@/features/businesses/page-test/sites";
import type { CrawlSummary } from "@/features/site-crawl/checks";
import { db } from "@/platform/db/db";

import type { AuditResult } from "./analyze";

export async function auditsOfBoth({ accountId, main, second }: BusinessWorld): Promise<void> {
  await giveSites({ main, second });
  for (const profileId of [main, second]) {
    const site = `https://${domainOf(profileId)}`;
    const result: AuditResult = { site, score: 61, checks: [{ id: "https", state: "ok", detail: "httpsOk" }], pages: [{ url: `${site}/audited`, problems: ["sem_titulo"] }], speed: null, indexed: null, toFix: 1 };
    const summary: CrawlSummary = { score: 72, pages: 2, htmlPages: 2, brokenPages: 0, robotsBlocked: 0, leftInQueue: 0, stoppedEarly: false, issues: [{ code: "missing_title", severity: "high", url: `${site}/crawled`, detail: `Crawl issue of ${profileId}` }], speed: null };
    await db.siteAudit.create({ data: { accountId, profileId, site, score: result.score, result } });
    await db.siteCrawl.create({
      data: { accountId, profileId, site, status: "done", maxPages: 50, pages: 2, score: summary.score, issueCount: 1, summaryJson: JSON.stringify(summary), pagesJson: "[]", createdAt: new Date(Date.now() + 1_000), finishedAt: new Date() },
    });
  }
}
