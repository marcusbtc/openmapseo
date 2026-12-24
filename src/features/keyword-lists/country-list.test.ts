import "@/features/businesses/page-test/setup";

import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";
import type { PageModule } from "@/features/businesses/page-test/render";

const { db } = await import("@/platform/db/db");
const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { openedOrSent } = await import("@/features/businesses/page-test/render");
const { citiesOfBoth, SECOND_CITY, volumesPerCity } = await import("@/features/keywords/business-world");
const { researchKeywords } = await import("@/features/keywords/store");
const { createKeywordListAction, keywordListVolumeAction } = await import("./actions");
const keywordsPage = (await import("@/app/app/keywords/page")) as unknown as PageModule;

const PARAGUAY = 2600;
const realFetch = globalThis.fetch;
after(async () => {
  globalThis.fetch = realFetch;
  await removeTestDatabase();
});

async function world() {
  const made = await twoBusinesses();
  await citiesOfBoth(made);
  await db.creditBalance.create({ data: { accountId: made.accountId, balance: 1000 } });
  return made;
}

describe("a list saved from a country search", () => {
  it("updates its volume in that country, while a list without one keeps the city of its business", async () => {
    const { second } = await world();
    const places: number[] = [];
    globalThis.fetch = volumesPerCity(places);
    const items = [{ keyword: "zapatillas", volume: 900, cpc: 0.4 }];
    const national = await createKeywordListAction({ name: "National", profileId: second, country: "PY", items });
    const local = await createKeywordListAction({ name: "Local", profileId: second, items });
    assert.ok(national.ok && local.ok);
    assert.equal((await keywordListVolumeAction(national.id, second, "volume-national")).ok, true);
    assert.equal((await keywordListVolumeAction(local.id, second, "volume-local")).ok, true);
    assert.deepEqual(places, [PARAGUAY, SECOND_CITY.code]);
  });

  it("refuses a country Google Ads does not know", async () => {
    const { second } = await world();
    assert.deepEqual(await createKeywordListAction({ name: "Nowhere", profileId: second, country: "ZZ" }), { ok: false, code: "country" });
  });

  it("is offered only to searches of the same country, so numbers of two places never mix", async () => {
    const { accountId, main, second } = await world();
    globalThis.fetch = volumesPerCity([]);
    for (const [name, country] of [["City list", null], ["Paraguay list", "PY"], ["Brazil list", "BR"]] as const) await createKeywordListAction({ name, profileId: second, country });
    await researchKeywords(accountId, { product: "zapatillas", country: "PY", synonyms: [] });
    const html = await openedOrSent(keywordsPage, `/app/keywords?market=online&country=PY&service=zapatillas&synonyms=&business=${second}`, [
      { id: main, name: "Main bakery", city: null, primary: true },
      { id: second, name: "Second bakery", city: null, primary: false },
    ]);
    assert.match(html, /<option value="[^"]+" selected="">Paraguay list<\/option>/);
    assert.doesNotMatch(html, /City list|Brazil list/);
  });
});
