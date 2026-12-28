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
const { readPositions } = await import("./positions");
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

async function measured(accountId: string, profileId: string, keyword: string, average: number, daysAgo = 0, inTop3 = 0): Promise<string> {
  const readAt = new Date(Date.now() - daysAgo * 86_400_000);
  const row = await db.gridReading.create({
    data: { accountId, profileId, keyword, reference: `${profileId}-${average}-${daysAgo}`, size: 3, source: "real", pointsJson: "[]", average, nearAverage: average, inTop3, inTop20: 9, total: 9, readAt },
    select: { id: true },
  });
  return row.id;
}

async function threeLists(world: TwoBusinesses) {
  const shared = await addList(world.accountId, "Shared list", null);
  const second = await addList(world.accountId, "Second list", world.second);
  const main = await addList(world.accountId, "Main list", world.main);
  return { shared: shared.id, second: second.id, main: main.id };
}

describe("the keyword lists", () => {
  it("measure a keyword and schedule the list for the business of the list", async () => {
    const world = await twoBusinesses();
    await db.creditBalance.create({ data: { accountId: world.accountId, balance: 1000 } });
    const lists = await threeLists(world);
    const address = `/app/keyword-lists?list=${lists.second}&business=${world.second}`;
    assert.match(await opened(world, address), /data-keyword-measure=""/);
    const reading = await measured(world.accountId, world.second, "Wedding Cake", 2.2);
    const html = await opened(world, address);
    assert.match(html, new RegExp(`href="/app/grid\\?leitura=${reading}&amp;business=${world.second}"`));
    assert.match(html, new RegExp(`href="/app/grid/scheduled/new\\?list=${lists.second}&amp;q=wedding\\+cake&amp;business=${world.second}"`));
  });

  it("show the latest rank of the open business, never the rank of another one", async () => {
    const world = await twoBusinesses();
    const lists = await threeLists(world);
    await measured(world.accountId, world.main, "wedding cake", 1);
    const second = await measured(world.accountId, world.second, "wedding cake", 8, 1);
    await measured(world.accountId, world.second, "wedding cake", 15, 30);
    const positions = await readPositions(world.accountId, world.second, [{ keyword: "wedding cake", volume: null, cpc: null }], "en");
    assert.equal(positions["wedding cake"]?.readingId, second);
    assert.equal(positions["wedding cake"]?.rank, 8);
    const html = await opened(world, `/app/keyword-lists?list=${lists.shared}&business=${world.second}`);
    assert.match(html, /data-band="middle">[\s\S]{0,80}?8<\/span>/);
  });

  it("compare a map only with an older one of the same shape", async () => {
    const world = await twoBusinesses();
    await measured(world.accountId, world.main, "wedding cake", 4, 1, 6);
    const older = await measured(world.accountId, world.main, "wedding cake", 6, 9, 3);
    const items = [{ keyword: "wedding cake", volume: null, cpc: null }];
    assert.equal((await readPositions(world.accountId, world.main, items, "en"))["wedding cake"]?.change?.points, 34);
    await db.gridReading.update({ where: { id: older }, data: { size: 5 } });
    assert.equal((await readPositions(world.accountId, world.main, items, "en"))["wedding cake"]?.change, null);
  });

  it("say when the searches of a list are for a whole country", async () => {
    const world = await twoBusinesses();
    const { id } = await addList(world.accountId, "National", world.main);
    assert.match(await opened(world, `/app/keyword-lists?list=${id}&business=${world.main}`), /for the city of the business/);
    await db.keywordList.update({ where: { id }, data: { country: "PY" } });
    assert.match(await opened(world, `/app/keyword-lists?list=${id}&business=${world.main}`), /for the whole of Paraguay/);
  });

  it("ask for the first keywords when the account has no list", async () => {
    const world = await twoBusinesses();
    const html = await opened(world, `/app/keyword-lists?business=${world.main}`);
    assert.match(html, /data-keyword-list-form="first"/);
    assert.match(html, /data-keyword-list-create=""/);
  });

  it("open a link to one list with the business of the list", async () => {
    const world = await twoBusinesses();
    const lists = await threeLists(world);
    assert.equal(await opened(world, `/app/keyword-lists?list=${lists.second}`), `sent to /app/keyword-lists?list=${lists.second}&business=${world.second}`);
    assert.equal(await opened(world, `/app/keyword-lists?list=${lists.second}&business=${world.main}`), `sent to /app/keyword-lists?list=${lists.second}&business=${world.second}`);
  });

  it("start on a list of the open business", async () => {
    const world = await twoBusinesses();
    const lists = await threeLists(world);
    const html = await opened(world, `/app/keyword-lists?business=${world.second}`);
    assert.match(html, new RegExp(`data-keyword-list="${lists.second}"`));
  });

  it("say which business they are of and let the person pick another one", async () => {
    const world = await twoBusinesses();
    const picker = /<select[^>]*aria-label="Business on this screen"[\s\S]*?<option value="[^"]*">Main bakery<\/option><option value="[^"]*" selected="">Second bakery<\/option>/;
    assert.match(await opened(world, `/app/keyword-lists?business=${world.second}`), picker);
    const lists = await threeLists(world);
    assert.match(await opened(world, `/app/keyword-lists?list=${lists.second}&business=${world.second}`), picker);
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
