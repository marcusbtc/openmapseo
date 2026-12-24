import "@/features/businesses/page-test/setup";

import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";
import type { TwoBusinesses } from "@/features/businesses/action-test/fixtures";
import type { PageModule } from "@/features/businesses/page-test/render";

const { db } = await import("@/platform/db/db");
const { refused, twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { openedOrSent } = await import("@/features/businesses/page-test/render");
const { runKeywordResearchAction, runRelatedKeywordsAction } = await import("./actions");
const { citiesOfBoth, SECOND_CITY, volumesPerCity } = await import("./business-world");
const { moreKeywordsCredits } = await import("./store");
const page = (await import("@/app/app/keywords/page")) as unknown as PageModule;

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

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

async function sentTo(run: () => Promise<void>): Promise<string> {
  const error = await run().then(
    () => null,
    (thrown: { digest?: string }) => thrown,
  );
  const address = error?.digest?.split(";")[2];
  if (!address) throw error ?? new Error("the search did not open its result");
  return address;
}

describe("a keyword search of one business", () => {
  it("asks for the city of that business and opens its result with the same business", async () => {
    const world = await twoBusinesses();
    await readyToSearch(world);
    const cities: number[] = [];
    globalThis.fetch = volumesPerCity(cities);
    const address = await sentTo(() => runKeywordResearchAction(form({ service: "sourdough bread", synonyms: "", neighborhoods: "", business: world.second })));
    assert.deepEqual([...new Set(cities)], [SECOND_CITY.code]);
    assert.equal(new URL(address, "https://example.com").searchParams.get("business"), world.second);
    const html = await opened(world, address);
    assert.match(html, /data-keyword="sourdough bread Londrina"/);
    assert.match(html, new RegExp(`href="/app/grid\\?q=sourdough\\+bread\\+Londrina&amp;business=${world.second}"`));
    assert.match(html, new RegExp(`<input type="hidden"[^>]*name="business"[^>]*value="${world.second}"`));
  });

  it("offers the lists of that business first when saving the result", async () => {
    const world = await twoBusinesses();
    await readyToSearch(world);
    globalThis.fetch = volumesPerCity([]);
    await db.keywordList.create({ data: { accountId: world.accountId, name: "Second list", profileId: world.second } });
    await db.keywordList.create({ data: { accountId: world.accountId, name: "Main list", profileId: world.main } });
    const address = await sentTo(() => runKeywordResearchAction(form({ service: "rye bread", synonyms: "", neighborhoods: "", business: world.second })));
    const html = await opened(world, address);
    assert.match(html, /<option value="[^"]+" selected="">Second list<\/option>/);
  });

  it("is refused for a business the person cannot open, and charges nothing", async () => {
    const world = await twoBusinesses("analista", "second");
    await readyToSearch(world);
    const cities: number[] = [];
    globalThis.fetch = volumesPerCity(cities);
    for (const business of [world.main, world.foreign, ""]) {
      await assert.rejects(runKeywordResearchAction(form({ service: "corn bread", synonyms: "", neighborhoods: "", business })), refused("clienteFora"));
    }
    assert.deepEqual(cities, []);
    assert.equal((await db.creditBalance.findUniqueOrThrow({ where: { accountId: world.accountId } })).balance, 1000);
    assert.match(await sentTo(() => runKeywordResearchAction(form({ service: "corn bread", synonyms: "", neighborhoods: "", business: world.second }))), new RegExp(`business=${world.second}`));
  });

  it("searches the whole country for an online store, with the business still open", async () => {
    const world = await twoBusinesses();
    await readyToSearch(world);
    const places: number[] = [];
    globalThis.fetch = volumesPerCity(places);
    const address = await sentTo(() => runKeywordResearchAction(form({ market: "online", country: "US", service: "running shoes", synonyms: "", business: world.second })));
    assert.deepEqual([...new Set(places)], [2840]);
    const html = await opened(world, address);
    assert.match(html, /data-keyword="cheap running shoes"/);
    assert.match(html, new RegExp(`href="/app/rankings\\?q=running\\+shoes&amp;business=${world.second}"`));
  });

  it("lets an account without any business search as an online store, and only that way", async () => {
    const world = await twoBusinesses();
    await readyToSearch(world);
    globalThis.fetch = volumesPerCity([]);
    const online = { market: "online", country: "US", service: "trail shoes", synonyms: "", business: "" };
    await assert.rejects(runKeywordResearchAction(form(online)), refused("clienteFora"));
    await db.googleProfile.updateMany({ where: { accountId: world.accountId }, data: { active: false } });
    const address = await sentTo(() => runKeywordResearchAction(form(online)));
    assert.equal(new URL(address, "https://example.com").searchParams.has("business"), false);
    assert.doesNotMatch(address, /failed/);
    await assert.rejects(runKeywordResearchAction(form({ ...online, market: "local" })), refused("clienteFora"));
  });

  it("offers more keywords with the price on the button, adds them to the same result and keeps it when credits run out", async () => {
    const world = await twoBusinesses();
    await readyToSearch(world);
    const places: number[] = [];
    globalThis.fetch = volumesPerCity(places);
    const fields = { market: "online", country: "US", service: "hiking boots", synonyms: "", neighborhoods: "", business: world.second };
    const address = await sentTo(() => runKeywordResearchAction(form(fields)));
    const offer = await opened(world, address);
    assert.match(offer, new RegExp(`data-keywords-more="offer".*${moreKeywordsCredits()} `, "s"));
    await db.creditBalance.update({ where: { accountId: world.accountId }, data: { balance: 1 } });
    const refusedAddress = await sentTo(() => runRelatedKeywordsAction(form(fields)));
    assert.equal(new URL(refusedAddress, "https://example.com").searchParams.get("more"), "balance");
    const kept = await opened(world, refusedAddress);
    assert.match(kept, /role="alert"/);
    assert.match(kept, /data-keyword="cheap hiking boots"/);

    await db.creditBalance.update({ where: { accountId: world.accountId }, data: { balance: 1000 } });
    const answer = volumesPerCity(places);
    globalThis.fetch = async (url, init) => {
      if (!String(url).includes("keywords_for_keywords")) return answer(url, init);
      const result = Array.from({ length: 130 }, (_, i) => ({ keyword: `hiking boots style ${i}`, search_volume: 200 - i, competition: "LOW", monthly_searches: null }));
      return Response.json({ status_code: 20000, cost: 0, tasks: [{ id: "task", status_code: 20000, cost: 0, result }] });
    };
    const html = await opened(world, await sentTo(() => runRelatedKeywordsAction(form(fields))));
    assert.match(html, /data-keywords-more="done"/);
    assert.match(html, /data-keywords-filter="related"/);
    assert.match(html, /data-keywords-show-more/);
    assert.equal([...html.matchAll(/<tr data-keyword="/g)].length, 100);
    assert.equal((await db.creditBalance.findUniqueOrThrow({ where: { accountId: world.accountId } })).balance, 1000 - moreKeywordsCredits());
  });
});
