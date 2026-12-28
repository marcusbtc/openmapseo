import "@/features/businesses/page-test/setup";

import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";
import type { TwoBusinesses } from "@/features/businesses/action-test/fixtures";
import type { Read } from "@/features/businesses/page-test/reads";
import type { PageModule } from "@/features/businesses/page-test/render";

const { db } = await import("@/platform/db/db");
const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { givenIn, mentions } = await import("@/features/businesses/page-test/given");
const { readsOf } = await import("@/features/businesses/page-test/reads");
const { openPage } = await import("@/features/businesses/page-test/render");
const { addBusinessRows } = await import("@/features/businesses/page-test/rows");
const { SHARED_READS } = await import("@/features/businesses/page-test/shared-reads");
const { aiChecksOfBoth, aiGridsOfBoth } = await import("@/features/ai-overview/business-world");
const { domainOf, giveSites } = await import("@/features/businesses/page-test/sites");
const { citationsOfBoth } = await import("@/features/citations/business-world");
const { competitorsOfBoth } = await import("@/features/competitors/business-world");
const { domainsOfBoth } = await import("@/features/domain/business-world");
const { gridsOfBoth } = await import("@/features/grid/business-world");
const { insightsOfBoth } = await import("@/features/insights/business-world");
const { questionsOfBoth } = await import("@/features/questions/business-world");
const { rankingsOfBoth } = await import("@/features/organic-rank/business-world");
const { linkToGoogle, reviewsInEveryStage } = await import("@/features/reviews/business-world");
const { auditsOfBoth } = await import("@/features/site-audit/business-world");
const { searchConsoleOf } = await import("@/platform/google-business/search-console-world");
const { isBusinessScreen } = await import("@/ui/app/business-address");

const SCREENS = {
  "/app/ai-overview": () => import("@/app/app/ai-overview/page"),
  "/app/ai-overview/grid": () => import("@/app/app/ai-overview/grid/page"),
  "/app/ai-overview/prompts": () => import("@/app/app/ai-overview/prompts/page"),
  "/app/grid/scheduled": () => import("@/app/app/grid/scheduled/page"),
  "/app/grid/scheduled/new": () => import("@/app/app/grid/scheduled/new/page"),
  "/app/citations": () => import("@/app/app/citations/page"),
  "/app/competitors": () => import("@/app/app/competitors/page"),
  "/app/domain": () => import("@/app/app/domain/page"),
  "/app/grid": () => import("@/app/app/grid/page"),
  "/app/brand/profile": () => import("@/app/app/brand/profile/page"),
  "/app/health": () => import("@/app/app/health/page"),
  "/app/insights": () => import("@/app/app/insights/page"),
  "/app/keywords": () => import("@/app/app/keywords/page"),
  "/app/posts": () => import("@/app/app/posts/page"),
  "/app/posts/analyze": () => import("@/app/app/posts/analyze/page"),
  "/app/products": () => import("@/app/app/products/page"),
  "/app/profile": () => import("@/app/app/profile/page"),
  "/app/questions": () => import("@/app/app/questions/page"),
  "/app/rankings": () => import("@/app/app/rankings/page"),
  "/app/review-card": () => import("@/app/app/review-card/page"),
  "/app/reviews": () => import("@/app/app/reviews/page"),
  "/app/reviews/analyze": () => import("@/app/app/reviews/analyze/page"),
  "/app/reviews/queue": () => import("@/app/app/reviews/queue/page"),
  "/app/reviews/themes": () => import("@/app/app/reviews/themes/page"),
  "/app/search-console": () => import("@/app/app/search-console/page"),
  "/app/services": () => import("@/app/app/services/page"),
  "/app/site-audit": () => import("@/app/app/site-audit/page"),
};

const SHOWS: Partial<Record<keyof typeof SCREENS, string[]>> = {
  "/app/ai-overview": ["Tracked question of"],
  "/app/ai-overview/grid": ["Grid prompt of"],
  "/app/ai-overview/prompts": ["Saved prompt of"],
  "/app/grid/scheduled": ["campaign keyword of"],
  "/app/citations": ["Street of", "Listing of"],
  "/app/competitors": ["Rival of", "gap keyword of"],
  "/app/domain": ["Anchor text of"],
  "/app/grid": ["latest scan of", "older scan of", "Rival of", "campaign keyword of"],
  "/app/insights": ["search term of"],
  "/app/keywords": ["Trade city of"],
  "/app/questions": ["asked about"],
  "/app/rankings": ["ranked keyword of"],
  "/app/reviews": ["New client of", "Waiting reply of", "Approved reply of", "Published reply of"],
  "/app/reviews/queue": ["Waiting reply of", "Approved reply of", "Published reply of"],
  "/app/site-audit": ["Crawl issue of"],
};

type World = Pick<TwoBusinesses, "accountId" | "main" | "second">;

const PREPARE: Partial<Record<keyof typeof SCREENS, (world: World) => Promise<void>>> = {
  "/app/ai-overview": aiChecksOfBoth,
  "/app/ai-overview/grid": aiGridsOfBoth,
  "/app/ai-overview/prompts": aiGridsOfBoth,
  "/app/grid/scheduled": async (world) => void (await gridsOfBoth(world)),
  "/app/citations": citationsOfBoth,
  "/app/competitors": competitorsOfBoth,
  "/app/domain": domainsOfBoth,
  "/app/grid": async (world) => void (await gridsOfBoth(world)),
  "/app/insights": insightsOfBoth,
  "/app/keywords": async ({ main, second }) => {
    for (const id of [main, second]) await db.googleProfile.update({ where: { id }, data: { city: `Trade city of ${id}` } });
  },
  "/app/questions": questionsOfBoth,
  "/app/rankings": rankingsOfBoth,
  "/app/reviews": reviewsInEveryStage,
  "/app/reviews/queue": reviewsInEveryStage,
  "/app/reviews/themes": reviewsInEveryStage,
  "/app/reviews/analyze": reviewsInEveryStage,
  "/app/search-console": async (world) => {
    await linkToGoogle(world);
    await giveSites(world);
    globalThis.fetch = searchConsoleOf([domainOf(world.main), domainOf(world.second)]);
  },
  "/app/site-audit": auditsOfBoth,
};

const root = process.cwd();
const files = mkdtempSync(path.join(tmpdir(), "screens-"));
process.chdir(files);
process.env.APP_SECRET = "s".repeat(40);
const noOutsideService: typeof fetch = async () => {
  throw new Error("a screen must not call an outside service in this test");
};
after(async () => {
  process.chdir(root);
  rmSync(files, { recursive: true, force: true });
  await removeTestDatabase();
});

const PICKER = /<span class="biz-select(?:-only)?" data-business-picker="">[\s\S]*?<\/(?:select><\/span><\/span|span>[^<]*<\/span)>/g;

function wrongLinks(html: string, businessId: string): string[] {
  const links = [...html.matchAll(/href="(\/app[^"]*)"/g)].map((match) => match[1]!.replaceAll("&amp;", "&"));
  return links.filter((href) => {
    const url = new URL(href, "https://example.com");
    return isBusinessScreen(url.pathname) && url.searchParams.get("business") !== businessId;
  });
}

function nameOf(read: Read): string {
  const { select } = JSON.parse(read.args) as { select?: Record<string, unknown> };
  return [`${read.model}.${read.operation}`, Object.keys(select ?? {}).join(",")].filter(Boolean).join(" ");
}

const MAIN_NAME = "Main bakery";
const sharedSeen = new Set<string>();

async function opened(pathname: keyof typeof SCREENS, { accountId, main, second }: World) {
  const businesses = await db.googleProfile.findMany({ where: { accountId }, select: { id: true, name: true, city: true, favorite: true } });
  const menu = businesses.map((b) => ({ id: b.id, name: b.name, city: b.city, primary: b.favorite }));
  const page = (await SCREENS[pathname]()) as unknown as PageModule;
  const { result, reads } = await readsOf(() => givenIn(() => openPage(page, `${pathname}?business=${second}`, menu)));
  const { result: html, given } = result;
  const text = html.replace(PICKER, "");
  const shared = SHARED_READS.filter((item) => item.screen === pathname).map((item) => item.read);
  const outside = reads.filter((read) => read.args.includes(main) || read.found.includes(main));
  for (const read of outside) sharedSeen.add(`${pathname} ${nameOf(read)}`);
  const problems = [
    ...(html.match(PICKER)?.length === 1 ? [] : ["no business picker, or more than one"]),
    ...(text.includes(MAIN_NAME) ? ["shows the name of the main business"] : []),
    ...(text.includes(main) ? ["shows data of the main business"] : []),
    ...new Set(given.filter((item) => item.value !== menu && [main, MAIN_NAME].some((mark) => mentions(item.value, mark))).map((item) => `gives the main business to ${item.to} in ${item.prop}`)),
    ...new Set(wrongLinks(html, second).map((href) => `link without the business: ${href}`)),
    ...outside.filter((read) => !shared.includes(nameOf(read))).map((read) => `reads the main business: ${nameOf(read)} ${read.args.slice(0, 160)}`),
  ];
  return { html, problems };
}

describe("a screen opened for a business that is not the main one", () => {
  for (const pathname of Object.keys(SCREENS) as (keyof typeof SCREENS)[]) {
    it(`${pathname} reads, shows and links only to that business`, async () => {
      const { accountId, main, second, userId } = await twoBusinesses();
      await addBusinessRows(accountId, [main, second], userId);
      globalThis.fetch = noOutsideService;
      await PREPARE[pathname]?.({ accountId, main, second });
      const { html, problems } = await opened(pathname, { accountId, main, second });
      const missing = (SHOWS[pathname] ?? []).filter((text) => !html.includes(`${text} ${second}`)).map((text) => `does not show "${text}" of the business`);
      assert.deepEqual([...problems, ...missing], []);
    });

    it(`${pathname} keeps to that business when nothing is saved yet`, async () => {
      globalThis.fetch = noOutsideService;
      const { problems } = await opened(pathname, await twoBusinesses());
      assert.deepEqual(problems, []);
    });
  }

  it("needs every shared read that is written down", () => {
    assert.deepEqual(SHARED_READS.filter((item) => !sharedSeen.has(`${item.screen} ${item.read}`)).map((item) => `${item.screen} ${item.read}`), []);
  });
});
