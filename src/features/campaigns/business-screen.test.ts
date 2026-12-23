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
const { listCampaigns } = await import("./store");
const list = (await import("@/app/app/campaigns/page")) as unknown as PageModule;
const create = (await import("@/app/app/campaigns/new/page")) as unknown as PageModule;
const edit = (await import("@/app/app/campaigns/[id]/page")) as unknown as PageModule;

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
    const main = await opened(list, world, `/app/campaigns?business=${world.main}`);
    assert.match(main, new RegExp(`campaign keyword of ${world.main}`));
    assert.match(main, new RegExp(`campaign keyword of ${closed.id}`));
    assert.doesNotMatch(main, new RegExp(`campaign keyword of ${world.second}`));
    const second = await opened(list, world, `/app/campaigns?business=${world.second}`);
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

describe("a new campaign", () => {
  it("is for the business in the address, with one place to change it", async () => {
    const world = await twoBusinesses();
    const html = await opened(create, world, `/app/campaigns/new?business=${world.second}`);
    assert.equal(html.match(/<select[^>]*data-campaign="business"/g), null);
    assert.equal(html.match(/data-business-picker/g)?.length, 1);
    assert.match(html, new RegExp(`data-campaign="form" data-business="${world.second}"`));
  });
});

describe("a link to one campaign", () => {
  it("opens the business of the campaign, whatever business the link says", async () => {
    const world = await twoBusinesses();
    const { second } = await gridsOfBoth(world);
    const page = `/app/campaigns/${second.campaign}`;
    const right = `${page}?business=${world.second}`;
    assert.equal(await opened(edit, world, page, second.campaign), `sent to ${right}`);
    assert.equal(await opened(edit, world, `${page}?business=${world.main}`, second.campaign), `sent to ${right}`);
    assert.match(await opened(edit, world, right, second.campaign), new RegExp(`campaign keyword of ${world.second}`));
  });

  it("opens the campaign of a business out of use with the main business", async () => {
    const world = await twoBusinesses();
    const { second } = await gridsOfBoth(world);
    await db.googleProfile.update({ where: { id: world.second }, data: { active: false } });
    const page = `/app/campaigns/${second.campaign}`;
    const right = `${page}?business=${world.main}`;
    assert.equal(await opened(edit, world, page, second.campaign), `sent to ${right}`);
    assert.match(await opened(edit, world, right, second.campaign), new RegExp(`campaign keyword of ${world.second}`));
  });

  it("says the campaign was not found instead of opening another one", async () => {
    const other = await gridsOfBoth(await twoBusinesses());
    const world = await twoBusinesses();
    await gridsOfBoth(world);
    for (const id of ["a-campaign-that-does-not-exist", other.second.campaign]) {
      const html = await opened(edit, world, `/app/campaigns/${id}?business=${world.second}`, id);
      assert.match(html, /data-business="missing"/);
      assert.match(html, /href="\/app\/campaigns\?business=/);
      assert.doesNotMatch(html, /campaign keyword of/);
    }
  });
});
