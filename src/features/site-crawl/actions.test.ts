import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const { db } = await import("@/platform/db/db");
const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { startCrawlAction } = await import("./actions");

const ADDRESS_THAT_IS_REFUSED = "http://127.0.0.1/";

describe("the site crawl reads the site of the business the page shows", () => {
  after(async () => {
    await db.$disconnect();
    removeTestDatabase();
  });

  it("starts for the page's business, not for the main one", async () => {
    const { main, second } = await twoBusinesses();
    await db.googleProfile.update({ where: { id: main }, data: { site: ADDRESS_THAT_IS_REFUSED } });
    await db.googleProfile.update({ where: { id: second }, data: { site: null } });
    assert.deepEqual(await startCrawlAction(second, 25), { ok: false, code: "no_site" });
    assert.deepEqual(await startCrawlAction(main, 25), { ok: false, code: "site_address" });
  });

  it("lets a member who may see only that business start it", async () => {
    const { second } = await twoBusinesses("analista", "second");
    await db.googleProfile.update({ where: { id: second }, data: { site: null } });
    assert.deepEqual(await startCrawlAction(second, 25), { ok: false, code: "no_site" });
  });

  it("refuses a business the person may not see, and a person who only reads", async () => {
    const owner = await twoBusinesses();
    assert.deepEqual(await startCrawlAction(owner.foreign, 25), { ok: false, code: "role" });
    const member = await twoBusinesses("analista", "second");
    assert.deepEqual(await startCrawlAction(member.main, 25), { ok: false, code: "role" });
    const reader = await twoBusinesses("leitor", "second");
    assert.deepEqual(await startCrawlAction(reader.second, 25), { ok: false, code: "role" });
    assert.equal(await db.siteCrawl.count(), 0);
  });
});
