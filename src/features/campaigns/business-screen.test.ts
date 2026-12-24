import "@/features/businesses/page-test/setup";

import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";
import type { TwoBusinesses } from "@/features/businesses/action-test/fixtures";
import type { PageModule } from "@/features/businesses/page-test/render";

const { db } = await import("@/platform/db/db");
const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { openedOrSent } = await import("@/features/businesses/page-test/render");
const { addCampaign, gridsOfBoth } = await import("@/features/grid/business-world");
const { listCampaigns, withLastResults } = await import("./store");
const list = (await import("@/app/app/grid/scheduled/page")) as unknown as PageModule;
const create = (await import("@/app/app/grid/scheduled/new/page")) as unknown as PageModule;
const edit = (await import("@/app/app/grid/scheduled/[id]/page")) as unknown as PageModule;

after(removeTestDatabase);

const opened = (page: PageModule, { main, second }: TwoBusinesses, address: string, id = "") =>
  openedOrSent(
    page,
    address,
    [
      { id: main, name: "Main bakery", city: null, primary: true },
      { id: second, name: "Second bakery", city: null, primary: false },
    ],
    { id },
  );

describe("the campaign list of one business", () => {
  it("shows a campaign of a business out of use with the main business, and nowhere else", async () => {
    const world = await twoBusinesses();
    await gridsOfBoth(world);
    const closed = await db.googleProfile.create({ data: { accountId: world.accountId, name: "Closed bakery", active: false, source: "manual" } });
    await addCampaign(world.accountId, closed.id);
    const main = await opened(list, world, `/app/grid/scheduled?business=${world.main}`);
    assert.match(main, new RegExp(`campaign keyword of ${world.main}`));
    assert.match(main, new RegExp(`campaign keyword of ${closed.id}`));
    assert.doesNotMatch(main, new RegExp(`campaign keyword of ${world.second}`));
    const second = await opened(list, world, `/app/grid/scheduled?business=${world.second}`);
    assert.match(second, new RegExp(`campaign keyword of ${world.second}`));
    assert.doesNotMatch(second, new RegExp(`campaign keyword of (${closed.id}|${world.main})`));
  });

  it("still lists every business for the callers that ask for all of them", async () => {
    const world = await twoBusinesses();
    await gridsOfBoth(world);
    assert.deepEqual((await listCampaigns(world.accountId, "every")).map((item) => item.profileId).sort(), [world.main, world.second].sort());
    assert.deepEqual((await listCampaigns(world.accountId, [world.second])).map((item) => item.profileId), [world.second]);
    assert.deepEqual(await listCampaigns(world.accountId, []), []);
  });
});

describe("the last result of each keyword", () => {
  async function ran(accountId: string, campaignId: string, grid: { keyword: string; week: number; inTop3: number; size?: number }) {
    const size = grid.size ?? 3;
    const slotAt = new Date(Date.UTC(2026, 10, 7 * grid.week));
    const reading = await db.gridReading.create({
      data: { accountId, profileId: "p", reference: `${campaignId}-${grid.keyword}-${grid.week}`, keyword: grid.keyword, size, source: "real", pointsJson: "[]", average: 5, nearAverage: 5, inTop3: grid.inTop3, inTop20: size * size, total: size * size, readAt: slotAt },
      select: { id: true },
    });
    await db.gridCampaignRun.create({ data: { campaignId, accountId, keyword: grid.keyword, slotAt, status: "done", readyAt: slotAt, finishedAt: slotAt, gridReadingId: reading.id } });
    return reading.id;
  }

  it("compares the last two runs of a keyword, and only when the grid is the same", async () => {
    const world = await twoBusinesses();
    const { main } = await gridsOfBoth(world);
    await db.gridCampaign.update({ where: { id: main.campaign }, data: { keywordsJson: JSON.stringify(["bakery", "cake", "coffee", "bread"]) } });
    await ran(world.accountId, main.campaign, { keyword: "bakery", week: 1, inTop3: 9 });
    await ran(world.accountId, main.campaign, { keyword: "bakery", week: 2, inTop3: 0 });
    const bakery = await ran(world.accountId, main.campaign, { keyword: "bakery", week: 3, inTop3: 9 });
    await ran(world.accountId, main.campaign, { keyword: "cake", week: 2, inTop3: 9, size: 5 });
    const cake = await ran(world.accountId, main.campaign, { keyword: "cake", week: 3, inTop3: 9 });
    const coffee = await ran(world.accountId, main.campaign, { keyword: "coffee", week: 3, inTop3: 0 });
    const [schedule] = await withLastResults(world.accountId, await listCampaigns(world.accountId, [world.main]));
    assert.deepEqual(schedule!.results, [
      { keyword: "bakery", gridId: bakery, top3: 100, change: 100 },
      { keyword: "cake", gridId: cake, top3: 100, change: null },
      { keyword: "coffee", gridId: coffee, top3: 0, change: null },
      { keyword: "bread", gridId: null, top3: null, change: null },
    ]);
  });
});

describe("a new campaign", () => {
  it("is for the business in the address, with one place to change it", async () => {
    const world = await twoBusinesses();
    const html = await opened(create, world, `/app/grid/scheduled/new?business=${world.second}`);
    assert.equal(html.match(/<select[^>]*data-campaign="business"/g), null);
    assert.equal(html.match(/data-business-picker/g)?.length, 1);
    assert.match(html, new RegExp(`data-campaign="form" data-business="${world.second}"`));
  });

  it("from a list starts with the opened keyword and leaves out the ones already scheduled", async () => {
    const world = await twoBusinesses();
    await gridsOfBoth(world);
    const words = [`campaign keyword of ${world.second}`, ...Array.from({ length: 25 }, (_, index) => `word ${index}.`)];
    const { id } = await db.keywordList.create({ data: { accountId: world.accountId, name: "Words", profileId: world.second, itemsJson: JSON.stringify(words.map((keyword) => ({ keyword, volume: null, cpc: null }))) }, select: { id: true } });
    const html = await opened(create, world, `/app/grid/scheduled/new?list=${id}&q=word+24.&business=${world.second}`);
    const filled = /<textarea[^>]*>([^<]*)</.exec(html)![1]!.trim().split("\n");
    assert.deepEqual(filled, ["word 24.", ...Array.from({ length: 19 }, (_, index) => `word ${index}.`)]);
  });
});

describe("a link to one campaign", () => {
  it("opens the business of the campaign, whatever business the link says", async () => {
    const world = await twoBusinesses();
    const { second } = await gridsOfBoth(world);
    const page = `/app/grid/scheduled/${second.campaign}`;
    const right = `${page}?business=${world.second}`;
    assert.equal(await opened(edit, world, page, second.campaign), `sent to ${right}`);
    assert.equal(await opened(edit, world, `${page}?business=${world.main}`, second.campaign), `sent to ${right}`);
    assert.match(await opened(edit, world, right, second.campaign), new RegExp(`campaign keyword of ${world.second}`));
  });

  it("opens the campaign of a business out of use with the main business", async () => {
    const world = await twoBusinesses();
    const { second } = await gridsOfBoth(world);
    await db.googleProfile.update({ where: { id: world.second }, data: { active: false } });
    const page = `/app/grid/scheduled/${second.campaign}`;
    const right = `${page}?business=${world.main}`;
    assert.equal(await opened(edit, world, page, second.campaign), `sent to ${right}`);
    assert.match(await opened(edit, world, right, second.campaign), new RegExp(`campaign keyword of ${world.second}`));
  });

  it("says the campaign was not found instead of opening another one", async () => {
    const other = await gridsOfBoth(await twoBusinesses());
    const world = await twoBusinesses();
    await gridsOfBoth(world);
    for (const id of ["a-campaign-that-does-not-exist", other.second.campaign]) {
      const html = await opened(edit, world, `/app/grid/scheduled/${id}?business=${world.second}`, id);
      assert.match(html, /data-business="missing"/);
      assert.match(html, /href="\/app\/grid\/scheduled\?business=/);
      assert.doesNotMatch(html, /campaign keyword of/);
    }
  });
});
