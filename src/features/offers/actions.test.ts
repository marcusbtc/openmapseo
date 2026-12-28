import "@/features/businesses/action-test/setup";

import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { connectProfile } = await import("@/features/gbp/record");
const { setPrimary } = await import("@/features/businesses/locations-store");
const { db } = await import("@/platform/db/db");
const { removeOffer, saveOffer } = await import("./actions");
const { giveAccountList, keepOffers, readOffers } = await import("./store");
const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
const { PrismaClient } = await import("@/generated/prisma/client");
const { databaseUrl } = await import("@/platform/db/database-url.mjs");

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
    assert.deepEqual(await removeOffer(main, "products", id), { ok: false, error: "nao_achado" });
    assert.deepEqual(await removeOffer(second, "products", id), { ok: true });
    assert.deepEqual(await names(accountId, second), []);
  });

  it("keeps both products when two are saved at once, and one save next to a removal", async () => {
    const { accountId, second } = await twoBusinesses();
    assert.deepEqual(await Promise.all([saveOffer(second, "products", null, bread), saveOffer(second, "products", null, { ...bread, name: "Cake" })]), [{ ok: true }, { ok: true }]);
    assert.deepEqual((await names(accountId, second)).sort(), ["Bread", "Cake"]);
    const { products } = await db.businessOffers.findUniqueOrThrow({ where: { profileId: second } });
    const cake = (products as Array<{ id: string; name: string }>).find(({ name }) => name === "Cake")!;
    await Promise.all([saveOffer(second, "products", null, { ...bread, name: "Pie" }), removeOffer(second, "products", cake.id)]);
    assert.deepEqual((await names(accountId, second)).sort(), ["Bread", "Pie"]);
  });

  it("refuses a business the person may not see and a person who only reads", async () => {
    const { accountId, main, second, foreign } = await twoBusinesses("analista", "second");
    for (const profileId of [main, foreign, null, undefined, { not: "" }]) assert.deepEqual(await saveOffer(profileId, "products", null, bread), { ok: false, error: "acesso" });
    assert.deepEqual(await saveOffer(second, "products", null, bread), { ok: true });
    assert.deepEqual(await names(accountId, main), []);
    const reader = await twoBusinesses("leitor");
    assert.deepEqual(await saveOffer(reader.second, "products", null, bread), { ok: false, error: "acesso" });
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
    const added = await connectProfile(accountId, { name: "Third shop", city: "Austin", link: "" }, { makeMain: true });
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

  it("is kept when another request hands it over while a product is being saved", async () => {
    const { accountId, main } = await twoBusinesses();
    await db.offerList.create({ data: { accountId, products: [old], services: [] } });
    const count = db.businessOffers.count;
    const handedOverFirst = async (query: Parameters<typeof count>[0]) => {
      Object.assign(db.businessOffers, { count });
      await keepOffers(db, accountId, main, { products: [old], services: [] });
      return count(query);
    };
    Object.assign(db.businessOffers, { count: handedOverFirst });
    assert.deepEqual(await saveOffer(main, "products", null, bread), { ok: true });
    assert.deepEqual(await names(accountId, main), ["Old cake", "Bread"]);
  });

  it("is handed over and copied in one statement each, so two requests cannot collide", async () => {
    const { accountId, main, second } = await twoBusinesses();
    await db.offerList.create({ data: { accountId, products: [old], services: [] } });
    const sql: string[] = [];
    const watched = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: databaseUrl() }), log: [{ emit: "event", level: "query" }] });
    watched.$on("query", (event) => sql.push(event.query));
    const afterReading = () => sql.slice(sql.findLastIndex((text) => text.startsWith("SELECT") && text.includes("listas_ofertas")) + 1).filter((text) => text.includes("ofertas_da_empresa"));
    await giveAccountList(watched, accountId, async () => main);
    assert.equal(afterReading().length, 1);
    assert.match(afterReading()[0] ?? "", /^INSERT .* ON CONFLICT /s);
    sql.length = 0;
    await keepOffers(watched, accountId, second, { products: [old], services: [] });
    assert.equal(sql.length, 1);
    assert.match(sql[0] ?? "", /^INSERT .* ON CONFLICT /s);
    await watched.$disconnect();
  });
});
