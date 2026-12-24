import "server-only";

import { z } from "zod";

import { ISSUE_CODES, type Issue } from "@/features/site-crawl/checks";
import { CRAWL_DEFAULT_PAGES, CRAWL_MAX_PAGES, CRAWL_MIN_PAGES } from "@/features/site-crawl/crawl";
import { crawlCsv } from "@/features/site-crawl/csv";
import { CRAWLS_PER_DAY, crawlDetail, listCrawls, startCrawl, type CrawlDetail, type CrawlStart } from "@/features/site-crawl/store";
import { englishTranslator } from "@/platform/i18n/translator";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { AccountApiError } from "@/features/account-api/failures";
import { accountProfile, isoDate, profileId } from "@/features/account-api/shared";

const crawlId = z.string().min(1).max(64).describe("Crawl id from list_site_crawls or run_site_crawl.");

const crawlRow = z.object({
  id: z.string(),
  site: z.string(),
  status: z.enum(["running", "done", "failed"]),
  error: z.string().nullable().describe("Why it failed: unreachable, home_error, failed or interrupted. null otherwise."),
  maxPages: z.number(),
  pages: z.number().describe("Pages read."),
  score: z.number().nullable().describe("0 to 100. null until it is done."),
  issueCount: z.number(),
  startedAt: isoDate,
  finishedAt: isoDate.nullable(),
});

const issueRow = z.object({
  code: z.enum(ISSUE_CODES),
  name: z.string().describe("The issue in plain words."),
  severity: z.enum(["high", "medium", "low"]),
  page: z.string().nullable().describe("Page the issue is on. null for the whole site."),
  detail: z.string().nullable(),
});

const START_ERRORS: Record<Exclude<CrawlStart, { ok: true }>["code"], AccountApiError> = {
  no_profile: new AccountApiError(404, "no_profile", "No business profile is connected, or the profile id is not in this account."),
  no_site: new AccountApiError(409, "no_site", "The profile has no website."),
  site_address: new AccountApiError(400, "site_address", "The website address is not a public http or https address."),
  running: new AccountApiError(409, "crawl_running", "A crawl of this account is still running. Read it with get_site_crawl."),
  daily_limit: new AccountApiError(429, "rate_limited", `Limit of ${CRAWLS_PER_DAY} crawls per account a day. Try again tomorrow.`),
  wait: new AccountApiError(429, "rate_limited", "A crawl started less than a minute ago. Try again in a minute."),
};

function issueName(): (code: Issue["code"]) => string {
  const t = englishTranslator("app.siteCrawl.issue");
  return (code) => t(code);
}

function rowView(c: CrawlDetail | Awaited<ReturnType<typeof listCrawls>>[number]) {
  return { id: c.id, site: c.site, status: c.status, error: c.error, maxPages: c.maxPages, pages: c.pages, score: c.score, issueCount: c.issueCount, startedAt: c.createdAt.toISOString(), finishedAt: c.finishedAt?.toISOString() ?? null };
}

async function ownCrawl(accountId: string, id: unknown): Promise<CrawlDetail> {
  const found = await crawlDetail(accountId, String(id));
  if (!found) throw new AccountApiError(404, "not_found", "No crawl with this id in this account.");
  return found;
}

const runSiteCrawl = defineAction({
  name: "run_site_crawl",
  description: `Crawl a profile's website now: follows its links on the same site, respects robots.txt, reads up to max_pages pages two at a time, and checks local SEO (name, address and phone against the profile, LocalBusiness schema, titles, descriptions, H1, location and service pages, broken links, canonical, hreflang, mixed content, image alt text, map, click to call, product data on product pages, and home page speed). Free. ${CRAWLS_PER_DAY} crawls per account a day, one at a time. It runs in the background: read it with get_site_crawl.`,
  scope: "write",
  method: "POST",
  path: "/site-crawls",
  input: z.object({ profile_id: profileId, max_pages: z.number().int().min(CRAWL_MIN_PAGES).max(CRAWL_MAX_PAGES).default(CRAWL_DEFAULT_PAGES).describe(`Most pages to read, ${CRAWL_MIN_PAGES} to ${CRAWL_MAX_PAGES}.`) }),
  output: z.object({ id: z.string(), status: z.literal("running"), maxPages: z.number() }),
  async run({ accountId }, args) {
    const profile = await accountProfile(accountId, args.profile_id);
    const started = await startCrawl(accountId, args.max_pages, profile.id);
    if (!started.ok) throw START_ERRORS[started.code];
    return { id: started.id, status: "running" as const, maxPages: started.maxPages };
  },
});

const listSiteCrawls = defineAction({
  name: "list_site_crawls",
  description: "The latest crawls of a profile's website, newest first, with status and score.",
  scope: "read",
  method: "GET",
  path: "/site-crawls",
  input: z.object({ profile_id: profileId }),
  output: z.object({ profile: z.object({ id: z.string(), name: z.string() }), crawls: z.array(crawlRow) }),
  async run({ accountId }, args) {
    const profile = await accountProfile(accountId, args.profile_id);
    const crawls = await listCrawls(accountId, profile.id);
    return { profile: { id: profile.id, name: profile.name }, crawls: crawls.map(rowView) };
  },
});

const getSiteCrawl = defineAction({
  name: "get_site_crawl",
  description: "One website crawl: score, every issue with the page it is on, each page's title, description and H1, and what changed since the crawl before.",
  scope: "read",
  method: "GET",
  path: "/site-crawls/{id}",
  input: z.object({ id: crawlId }),
  output: crawlRow.extend({
    issues: z.array(issueRow),
    pageList: z.array(z.object({ url: z.string(), status: z.number(), title: z.string().nullable(), description: z.string().nullable(), h1: z.string().nullable() })),
    robotsBlocked: z.number().describe("Links skipped because robots.txt disallows them."),
    leftInQueue: z.number().describe("Links found but not read because of max_pages."),
    homeSpeed: z.number().nullable().describe("PageSpeed score of the home page on mobile, 0 to 100, when Google answered."),
    sincePrevious: z.object({ previousId: z.string(), scoreChange: z.number().nullable(), newIssues: z.number(), fixedIssues: z.number() }).nullable(),
  }),
  async run({ accountId }, args) {
    const crawl = await ownCrawl(accountId, args.id);
    const name = issueName();
    const summary = crawl.summary;
    return {
      ...rowView(crawl),
      issues: (summary?.issues ?? []).map((i) => ({ code: i.code, name: name(i.code), severity: i.severity, page: i.url, detail: i.detail })),
      pageList: crawl.pageRows.map((p) => ({ url: p.url, status: p.status, title: p.title, description: p.description, h1: p.h1 })),
      robotsBlocked: summary?.robotsBlocked ?? 0,
      leftInQueue: summary?.leftInQueue ?? 0,
      homeSpeed: summary?.speed?.source === "psi" ? summary.speed.score : null,
      sincePrevious: crawl.diff && crawl.previousId ? { previousId: crawl.previousId, scoreChange: crawl.diff.scoreChange, newIssues: crawl.diff.added.length, fixedIssues: crawl.diff.fixed.length } : null,
    };
  },
});

const exportSiteCrawlCsv = defineAction({
  name: "export_site_crawl_csv",
  description: "The issues of one website crawl as CSV, the same file the app downloads: severity, issue, page and detail.",
  scope: "read",
  method: "GET",
  path: "/site-crawls/{id}/csv",
  format: "csv",
  input: z.object({ id: crawlId }),
  output: z.object({ filename: z.string(), csv: z.string().describe("The CSV text. REST answers it as text/csv; MCP returns it as the tool text.") }),
  async run({ accountId }, args) {
    const crawl = await ownCrawl(accountId, args.id);
    const name = issueName();
    const csv = crawlCsv(crawl.summary?.issues ?? [], { header: ["Severity", "Issue", "Page", "Detail"], severity: { high: "High", medium: "Medium", low: "Low" }, issue: name, site: "Whole site" });
    return { filename: `site-crawl-${crawl.createdAt.toISOString().slice(0, 10)}.csv`, csv };
  },
});

export const SITE_CRAWL_ACTIONS: AccountAction[] = [runSiteCrawl, listSiteCrawls, getSiteCrawl, exportSiteCrawlCsv];
