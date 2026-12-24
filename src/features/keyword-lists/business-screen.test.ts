import "@/features/businesses/page-test/setup";

import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";
import type { TwoBusinesses } from "@/features/businesses/action-test/fixtures";
import type { PageModule } from "@/features/businesses/page-test/render";

const { db } = await import("@/platform/db/db");
const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { openedOrSent } = await import("@/features/businesses/page-test/render");
const { citiesOfBoth, SECOND_CITY, MAIN_CITY, volumesPerCity } = await import("@/features/keywords/business-world");
const { keywordListVolumeAction } = await import("./actions");
const page = (await import("@/app/app/keyword-lists/page")) as unknown as PageModule;

const realFetch = globalThis.fetch;
after(async () => {
  globalThis.fetch = realFetch;
  await removeTestDatabase();
});

const opened = ({ main, second }: TwoBusinesses, address: string) =>
  openedOrSent(page, address, [
    { id: main, name: "Main bakery", city: null, primary: true },
    { id: second, name: "Second bakery", city: null, primary: false },
  ]);

async function readyToSearch(world: TwoBusinesses): Promise<void> {
  await citiesOfBoth(world);
  await db.creditBalance.create({ data: { accountId: world.accountId, balance: 1000 } });
}

const ITEMS = JSON.stringify([{ keyword: "wedding cake", volume: null, cpc: null }]);

function addList(accountId: string, name: string, profileId: string | null): Promise<{ id: string }> {
  return db.keywordList.create({ data: { accountId, name, profileId, itemsJson: ITEMS }, select: { id: true } });
}

async function threeLists(world: TwoBusinesses) {
  const shared = await addList(world.accountId, "Shared list", null);
  const second = await addList(world.accountId, "Second list", world.second);
  const main = await addList(world.accountId, "Main list", world.main);
  return { shared: shared.id, second: second.id, main: main.id };
}

describe("the keyword lists", () => {
  it("open the grid and a new campaign for the business of the list", async () => {
    const world = await twoBusinesses();
    const lists = await threeLists(world);
    const html = await opened(world, `/app/keyword-lists?list=${lists.second}&business=${world.second}`);
    assert.match(html, new RegExp(`href="/app/grid\\?list=${lists.second}&amp;business=${world.second}"`));
    assert.match(html, new RegExp(`href="/app/grid/scheduled/new\\?list=${lists.second}&amp;business=${world.second}"`));
  });

  it("open a link to one list with the business of the list", async () => {
    const world = await twoBusinesses();
    const lists = await threeLists(world);
    assert.equal(await opened(world, `/app/keyword-lists?list=${lists.second}`), `sent to /app/keyword-lists?list=${lists.second}&business=${world.second}`);
    assert.equal(await opened(world, `/app/keyword-lists?list=${lists.second}&business=${world.main}`), `sent to /app/keyword-lists?list=${lists.second}&business=${world.second}`);
  });

  it("start on a list of the open business, and a new list belongs to it", async () => {
    const world = await twoBusinesses();
    const lists = await threeLists(world);
    const html = await opened(world, `/app/keyword-lists?business=${world.second}`);
    assert.match(html, new RegExp(`data-keyword-list="${lists.second}"`));
    const create = /<form[^>]*data-keyword-list-create=""[\s\S]*?<\/form>/.exec(html)?.[0] ?? "";
    assert.match(create, new RegExp(`<option value="${world.second}" selected="">`));
  });

  it("show every list, but never open one of another business by themselves", async () => {
    const world = await twoBusinesses();
    const main = await addList(world.accountId, "Main list", world.main);
    const html = await opened(world, `/app/keyword-lists?business=${world.second}`);
    assert.match(html, new RegExp(`data-keyword-list-link="${main.id}"`));
    assert.doesNotMatch(html, /data-keyword-list="/);
  });

  it("read the volume of a list without a business in the city of the open one", async () => {
    const world = await twoBusinesses();
    await readyToSearch(world);
    const lists = await threeLists(world);
    const cities: number[] = [];
    globalThis.fetch = volumesPerCity(cities);
    assert.equal((await keywordListVolumeAction(lists.shared, world.second, "volume-of-shared")).ok, true);
    assert.equal((await keywordListVolumeAction(lists.main, world.second, "volume-of-main")).ok, true);
    assert.deepEqual(cities, [SECOND_CITY.code, MAIN_CITY.code]);
  });

  it("read no volume for a business the person cannot open", async () => {
    const world = await twoBusinesses("analista", "second");
    await readyToSearch(world);
    const lists = await threeLists(world);
    const cities: number[] = [];
    globalThis.fetch = volumesPerCity(cities);
    assert.deepEqual(await keywordListVolumeAction(lists.shared, world.main, "volume-refused"), { ok: false, code: "no_profile" });
    assert.deepEqual(cities, []);
  });
});
