import "@/features/businesses/action-test/setup";

import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { connectProfile } = await import("@/features/gbp/record");
const { setPrimary } = await import("@/platform/google-business/locations-store");
const { db } = await import("@/platform/db/db");
const { removeOffer, saveOffer } = await import("./actions");
const { readOffers } = await import("./store");

const bread = { name: "Bread", description: "Baked at seven", price: "3" };
const old = { id: "old", name: "Old cake", description: "", price: "", photos: 0, onGoogle: false };

async function names(accountId: string, profileId: string | null) {
  const reading = await readOffers(accountId, profileId);
  assert.ok(reading.ok);
  return reading.offers.products.map((item) => item.name);
}

after(async () => {
  await db.$disconnect();
  removeTestDatabase();
});

describe("each business has its own products and services", () => {
  it("saves and removes in the business of the screen and leaves the other one alone", async () => {
    const { accountId, main, second } = await twoBusinesses();
    assert.deepEqual(await saveOffer(second, "products", null, bread), { ok: true });
    assert.deepEqual(await names(accountId, second), ["Bread"]);
    assert.deepEqual(await names(accountId, main), []);
    const row = await db.businessOffers.findUniqueOrThrow({ where: { profileId: second } });
    const [{ id }] = row.products as Array<{ id: string }> as [{ id: string }];
    assert.deepEqual(await removeOffer(main, "products", id), { ok: false, erro: "nao_achado" });
    assert.deepEqual(await removeOffer(second, "products", id), { ok: true });
    assert.deepEqual(await names(accountId, second), []);
  });

  it("refuses a business the person may not see and a person who only reads", async () => {
    const { accountId, main, second, foreign } = await twoBusinesses("analista", "second");
    for (const profileId of [main, foreign, null, undefined, { not: "" }]) assert.deepEqual(await saveOffer(profileId, "products", null, bread), { ok: false, erro: "acesso" });
    assert.deepEqual(await saveOffer(second, "products", null, bread), { ok: true });
    assert.deepEqual(await names(accountId, main), []);
    const reader = await twoBusinesses("leitor");
    assert.deepEqual(await saveOffer(reader.second, "products", null, bread), { ok: false, erro: "acesso" });
  });

  it("reads nothing when there is no business", async () => {
    const { accountId } = await twoBusinesses();
    assert.deepEqual(await names(accountId, null), []);
  });
});

describe("the list the account kept before", () => {
  it("goes to the main business once, whichever business is opened first", async () => {
    const { accountId, main, second } = await twoBusinesses();
    await db.offerList.create({ data: { accountId, products: [old], services: [] } });
    assert.deepEqual(await names(accountId, second), []);
    assert.deepEqual(await names(accountId, main), ["Old cake"]);
    assert.deepEqual(await removeOffer(main, "products", "old"), { ok: true });
    assert.deepEqual(await names(accountId, main), []);
  });

  it("stays with that business when another one becomes the main one", async () => {
    const { accountId, main, second } = await twoBusinesses();
    await db.offerList.create({ data: { accountId, products: [old], services: [] } });
    assert.deepEqual(await names(accountId, main), ["Old cake"]);
    await setPrimary(accountId, second);
    assert.deepEqual(await names(accountId, second), []);
    assert.deepEqual(await names(accountId, main), ["Old cake"]);
  });

  it("stays with that business when another one is added as the main one before anyone opens the list", async () => {
    const { accountId, main } = await twoBusinesses();
    await db.offerList.create({ data: { accountId, products: [old], services: [] } });
    const added = await connectProfile(accountId, { nome: "Third shop", cidade: "Austin", link: "" }, { makeMain: true });
    assert.ok(added.ok);
    assert.deepEqual(await names(accountId, added.profile.id), []);
    assert.deepEqual(await names(accountId, main), ["Old cake"]);
  });

  it("is not lost when the first change is made in another business", async () => {
    const { accountId, main, second } = await twoBusinesses();
    await db.offerList.create({ data: { accountId, products: [old], services: [] } });
    assert.deepEqual(await saveOffer(second, "products", null, bread), { ok: true });
    assert.deepEqual(await names(accountId, main), ["Old cake"]);
    assert.deepEqual(await names(accountId, second), ["Bread"]);
  });
});
