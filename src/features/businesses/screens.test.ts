import "@/features/businesses/page-test/setup";

import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";
import type { Read } from "@/features/businesses/page-test/reads";
import type { PageModule } from "@/features/businesses/page-test/render";

const { db } = await import("@/platform/db/db");
const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { readsOf } = await import("@/features/businesses/page-test/reads");
const { openPage } = await import("@/features/businesses/page-test/render");
const { addBusinessRows } = await import("@/features/businesses/page-test/rows");
const { SHARED_READS } = await import("@/features/businesses/page-test/shared-reads");
const { isBusinessScreen } = await import("./address");

const SCREENS = {
  "/app/health": () => import("@/app/app/health/page"),
  "/app/posts": () => import("@/app/app/posts/page"),
  "/app/posts/analyze": () => import("@/app/app/posts/analyze/page"),
  "/app/products": () => import("@/app/app/products/page"),
  "/app/profile": () => import("@/app/app/profile/page"),
  "/app/services": () => import("@/app/app/services/page"),
};

after(removeTestDatabase);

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

describe("a screen opened for a business that is not the main one", () => {
  for (const [pathname, load] of Object.entries(SCREENS)) {
    it(`${pathname} reads, shows and links only to that business`, async () => {
      const { accountId, main, second, userId } = await twoBusinesses();
      await addBusinessRows(accountId, [main, second], userId);
      const businesses = await db.googleProfile.findMany({ where: { accountId }, select: { id: true, name: true, city: true, favorite: true } });
      const page = (await load()) as unknown as PageModule;
      const { result: html, reads } = await readsOf(() => openPage(page, `${pathname}?business=${second}`, businesses.map((b) => ({ id: b.id, name: b.name, city: b.city, primary: b.favorite }))));
      const shared = SHARED_READS.filter((item) => item.screen === pathname).map((item) => item.read);
      const outside = reads.filter((read) => read.args.includes(main) || read.found.includes(main));
      const problems = [
        ...(html.match(PICKER)?.length === 1 ? [] : ["no business picker, or more than one"]),
        ...(html.replace(PICKER, "").match(/Main bakery/g) ?? []).map(() => "shows the name of the main business"),
        ...(html.replace(PICKER, "").includes(main) ? ["shows data of the main business"] : []),
        ...new Set(wrongLinks(html, second).map((href) => `link without the business: ${href}`)),
        ...outside.filter((read) => !shared.includes(nameOf(read))).map((read) => `reads the main business: ${nameOf(read)} ${read.args.slice(0, 160)}`),
        ...shared.filter((read) => !outside.some((item) => nameOf(item) === read)).map((read) => `no longer needs the shared read ${read}`),
      ];
      assert.deepEqual(problems, []);
    });
  }
});
