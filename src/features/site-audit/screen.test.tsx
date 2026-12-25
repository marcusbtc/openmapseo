import "@/features/businesses/page-test/setup";

import { after, describe, it, snapshot } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";
import type { PageModule } from "@/features/businesses/page-test/render";
import type { CrawlSummary, Issue } from "@/features/site-crawl/checks";

import { rating, type AuditResult, type CheckResult, type LocalCheckId, type ShopAudit, type ShopCheckId } from "./analyze";

process.env.APP_SECRET = "s".repeat(40);

const { db } = await import("@/platform/db/db");
const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { outlineOf } = await import("@/features/businesses/page-test/outline");
const { openPage } = await import("@/features/businesses/page-test/render");
const page = (await import("@/app/app/site-audit/page")) as unknown as PageModule;

snapshot.setDefaultSnapshotSerializers([(value) => value]);
after(removeTestDatabase);

const NAME = "Corner Bakery";
const HOME = "https://corner.example/";
const day = (date: number) => new Date(`2026-12-${String(date).padStart(2, "0")}T15:00:00Z`);

const LOCAL: CheckResult<LocalCheckId>[] = [
  { id: "nap", state: "parcial", detail: "napMissing", values: { missing: "phone,address" } },
  { id: "schema", state: "falta", detail: "schemaMissing" },
  { id: "map", state: "ok", detail: "mapOk" },
  { id: "services", state: "parcial", detail: "servicesMissing", values: { found: 2, total: 4 } },
  { id: "speed", state: "parcial", detail: "speedPsi", values: { score: 62, lcp: 3.4 } },
  { id: "https", state: "ok", detail: "httpsOk" },
];
const NOTHING_TO_FIX: CheckResult<LocalCheckId>[] = [
  { id: "nap", state: "ok", detail: "napOk" },
  { id: "schema", state: "ok", detail: "schemaOk", values: { type: "Bakery" } },
  { id: "map", state: "ok", detail: "mapProfile" },
  { id: "services", state: "sem_dados", detail: "servicesNoData" },
  { id: "speed", state: "sem_dados", detail: "speedNoData" },
  { id: "https", state: "ok", detail: "httpsOk" },
];
const NOT_SAFE_AND_HARD_TO_READ: CheckResult<LocalCheckId>[] = [
  { id: "nap", state: "sem_dados", detail: "napNoData" },
  { id: "services", state: "parcial", detail: "servicesMissing", values: { found: 11, total: 12 } },
  { id: "speed", state: "parcial", detail: "speedTime", values: { s: "3.4" } },
  { id: "https", state: "falta", detail: "httpsMissing" },
];
const SHOP: CheckResult<ShopCheckId>[] = [
  { id: "product", state: "parcial", detail: "productIncomplete", values: { missing: "image,availability" } },
  { id: "policies", state: "parcial", detail: "policiesMissing", values: { missing: "returns" } },
  { id: "copy", state: "ok", detail: "copyOk" },
  { id: "breadcrumb", state: "falta", detail: "breadcrumbMissing" },
  { id: "speed", state: "parcial", detail: "speedPsi", values: { score: 62, lcp: 3.4 } },
  { id: "https", state: "ok", detail: "httpsOk" },
];

const shop: ShopAudit = { score: rating(SHOP, "shop"), checks: SHOP, products: 1, sample: { url: `${HOME}products/bread`, name: "Sourdough bread", price: "8.50", currency: "USD", inStock: true } };

function audited(result: Partial<AuditResult> = {}): AuditResult {
  const checks = result.checks ?? LOCAL;
  return { site: HOME, score: rating(checks), checks, pages: [{ url: `${HOME}menu`, problems: ["sem_titulo", "lenta"] }], speed: null, indexed: 12, toFix: 4, ...result };
}

const issue = (code: Issue["code"], severity: Issue["severity"], path: string | null, detail: string | null = null): Issue => ({ code, severity, url: path === null ? null : HOME + path, detail });
const pageRow = (path: string, title: string | null, status = 200) => ({ url: HOME + path, status, title, description: null, h1: null, ms: 200 });

type Crawl = { pages: ReturnType<typeof pageRow>[]; issues: Issue[]; leftInQueue?: number } | { failed: string } | "running";

const TWO_PAGES: Crawl = {
  pages: [pageRow("", "Corner Bakery"), pageRow("menu", null)],
  issues: [issue("missing_title", "high", "menu"), issue("no_click_to_call", "medium", null), issue("product_data_incomplete", "medium", "menu", "image, price")],
};
const FIVE_PAGES: Crawl = {
  pages: [pageRow("", "Corner Bakery"), pageRow("menu", null), pageRow("about", "About"), pageRow("contact", "Contact"), pageRow("old-menu", null, 404)],
  issues: [
    issue("broken_page", "high", "old-menu", `404 ← ${HOME}`),
    issue("missing_title", "high", "menu"),
    issue("missing_description", "medium", "menu"),
    issue("missing_description", "medium", "about"),
    issue("missing_h1", "medium", "about"),
    issue("no_click_to_call", "medium", null),
    issue("images_without_alt", "low", "", "3"),
    issue("long_title", "low", "about", "About the bakery"),
  ],
  leftInQueue: 9,
};

type State = {
  role?: "dono" | "leitor";
  business?: { site?: string | null; address?: string | null };
  without?: boolean;
  foreign?: boolean;
  view?: "local" | "shop";
  audits?: AuditResult[];
  crawls?: Crawl[];
};

function crawlRow(crawl: Crawl) {
  if (crawl === "running") return { status: "running", pages: 7, createdAt: new Date() };
  if ("failed" in crawl) return { status: "failed", error: crawl.failed };
  const { pages, issues, leftInQueue = 0 } = crawl;
  const summary: CrawlSummary = { score: 70, pages: pages.length, htmlPages: pages.length, brokenPages: 0, robotsBlocked: 0, leftInQueue, stoppedEarly: false, issues, speed: null };
  return { status: "done", pages: pages.length, score: summary.score, issueCount: issues.length, summaryJson: JSON.stringify(summary), pagesJson: JSON.stringify(pages), finishedAt: day(20) };
}

async function openedIn({ role = "dono", business, without, foreign, view, audits = [], crawls = [] }: State) {
  const { accountId, second: profileId, foreign: notMine } = await twoBusinesses(role, "second");
  await db.googleProfile.updateMany({ where: { accountId }, data: { name: NAME, site: HOME, address: "1 Sample St, Austin", phone: "+1 512 555 0100", active: !without, ...business } });
  for (const [n, result] of audits.entries()) await db.siteAudit.create({ data: { accountId, profileId, site: HOME, score: result.score, result, createdAt: day(n + 1) } });
  const ids: string[] = [];
  for (const [n, crawl] of crawls.entries()) ids.push((await db.siteCrawl.create({ data: { accountId, profileId, site: HOME, maxPages: 50, createdAt: day(n + 1), ...crawlRow(crawl) } })).id);
  const address = new URLSearchParams({ ...(without ? {} : { business: foreign ? notMine : profileId }), ...(view ? { view } : {}) });
  const html = await openPage(page, `/app/site-audit?${address}`, without ? [] : [{ id: profileId, name: NAME, city: null, primary: true }]);
  return { html, profileId, ids };
}

async function screenIn(state: State): Promise<string> {
  const { html, profileId, ids } = await openedIn(state);
  return ids.reduce((text, id, n) => text.replaceAll(id, `crawl-${n + 1}`), outlineOf(html).replaceAll(profileId, "bakery"));
}

async function drawingIn(state: State): Promise<string> {
  const [, preview] = (await openedIn(state)).html.split('data-audit="preview"');
  const drawn = preview!.split("</section>")[0]!.matchAll(/lucide lucide-(?<icon>[a-z0-9-]+)|(?<width>width:\d+%)|<i(?: data-(?<tile>on|blank)="")?><\/i>/g);
  return [...drawn].map(({ groups }) => groups!.icon ?? groups!.width ?? groups!.tile ?? "off").join(" ");
}

const STATES: Record<string, State> = {
  "no business yet": { without: true },
  "a business of another account": { foreign: true },
  "a business without a website": { business: { site: null } },
  "never checked": {},
  "never checked, for a person who only reads": { role: "leitor" },
  "never checked, with the pages read": { crawls: [TWO_PAGES] },
  "never checked, while the pages are read": { crawls: ["running"] },
  "checked, with no reading of the pages": { audits: [audited()] },
  "checked, with a reading of the pages that failed": { audits: [audited({ pages: [], indexed: null })], crawls: [{ failed: "robots_blocked" }] },
  "checked, with nothing to fix": { audits: [audited({ checks: NOTHING_TO_FIX })], crawls: [{ pages: [pageRow("", "Corner Bakery")], issues: [] }] },
  "checked, with something to fix only on the pages": { audits: [audited({ checks: NOTHING_TO_FIX })], crawls: [TWO_PAGES] },
  "checked many times, with the pages read": {
    audits: [audited({ checks: NOTHING_TO_FIX }), audited(), audited({ score: 30 }), audited({ score: 41 }), audited({ score: 41 }), audited({ shop: null })],
    crawls: [TWO_PAGES, { failed: "robots_blocked" }, FIVE_PAGES],
  },
  "checked, for a person who only reads": { role: "leitor", audits: [audited(), audited()], crawls: [TWO_PAGES] },
  "the store side": { view: "shop", audits: [audited({ shop: { ...shop, score: 90 } }), audited({ shop })], crawls: [TWO_PAGES] },
  "the store side, sold out and without a price": { view: "shop", audits: [audited({ shop: { ...shop, sample: { ...shop.sample, name: null, price: null, inStock: null } } })] },
  "the store side of a check made before it looked at products": { view: "shop", audits: [audited()], crawls: [TWO_PAGES] },
  "the store side of a site that sells nothing": { view: "shop", audits: [audited({ shop: null })] },
  "a store without an address opens on the store side": { business: { address: null }, audits: [audited({ shop })] },
};

const DRAWN: Record<string, State> = {
  "never checked": {},
  "with a problem in most of the checks": { audits: [audited()] },
  "with nothing to fix": { audits: [audited({ checks: NOTHING_TO_FIX })] },
  "without a safe address, a phone to compare or a speed score": { audits: [audited({ checks: NOT_SAFE_AND_HARD_TO_READ })] },
  "the store side": { view: "shop", audits: [audited({ shop })] },
};

describe("site audit screen: what each state shows", () => {
  for (const [name, state] of Object.entries(STATES)) it(name, async (t) => t.assert.snapshot(await screenIn(state)));

  it("the icons, the tiles and the speed bar of the picture of the site", async (t) => {
    const drawings: string[] = [];
    for (const [name, state] of Object.entries(DRAWN)) drawings.push(`${name}\n${await drawingIn(state)}`);
    t.assert.snapshot(drawings.join("\n\n"));
  });
});
