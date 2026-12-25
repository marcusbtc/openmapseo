import "@/features/businesses/action-test/setup";

import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import sharp from "sharp";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { db } = await import("@/platform/db/db");
const { removeOffer, saveOffer } = await import("@/features/offers/actions");
const { copyOffers, readOffers } = await import("@/features/offers/store");
const { markProductAction, saveProductAction } = await import("./actions");

const picture = (side: number) => sharp({ create: { width: side, height: side, channels: 3, background: "#d1e231" } }).png().toBuffer();
const PHOTO = await picture(400);

function form(fields: Record<string, string>, photo?: Buffer): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  if (photo) data.set("photo", new File([new Uint8Array(photo)], "photo.png", { type: "image/png" }));
  return data;
}

async function products(accountId: string, profileId: string) {
  const reading = await readOffers(accountId, profileId);
  assert.ok(reading.ok);
  return reading.offers.products;
}

const stored = (photo: string | undefined) => db.storedFile.findUnique({ where: { path: String(photo).replace("/api/uploads/", "") } });

async function withCake() {
  const ids = await twoBusinesses();
  assert.deepEqual(await saveProductAction(ids.second, null, form({ name: "Cake", description: "Warm", price: "3" }, PHOTO)), { ok: true });
  const [cake] = await products(ids.accountId, ids.second);
  return { ...ids, cake };
}

after(async () => {
  await db.$disconnect();
  removeTestDatabase();
});

describe("the photo of a product", () => {
  it("is kept as a JPG in the business of the screen", async () => {
    const { accountId, main, cake } = await withCake();
    assert.match(cake.photo ?? "", /^\/api\/uploads\/products\/photo-[\w-]+\.jpg$/);
    assert.equal(cake.photos, 1);
    assert.equal((await stored(cake.photo))?.type, "image/jpeg");
    assert.deepEqual(await products(accountId, main), []);
  });

  it("stays when the texts change, here or in the shared list", async () => {
    const { accountId, second, cake } = await withCake();
    await saveProductAction(second, cake.id, form({ name: "Big cake", description: "", price: "" }));
    await saveOffer(second, "products", cake.id, { name: "Bigger cake", description: "", price: "" });
    const [after] = await products(accountId, second);
    assert.deepEqual([after.name, after.photo], ["Bigger cake", cake.photo]);
  });

  it("leaves the disk when it is replaced, taken off or the product goes away", async () => {
    const { accountId, second, cake } = await withCake();
    await saveProductAction(second, cake.id, form({ name: "Cake" }, PHOTO));
    const [replaced] = await products(accountId, second);
    assert.notEqual(replaced.photo, cake.photo);
    assert.equal(await stored(cake.photo), null);
    await saveProductAction(second, cake.id, form({ name: "Cake", removePhoto: "on" }));
    const [without] = await products(accountId, second);
    assert.deepEqual([without.photo, without.photos], [undefined, 0]);
    assert.equal(await stored(replaced.photo), null);
    await saveProductAction(second, cake.id, form({ name: "Cake" }, PHOTO));
    const [again] = await products(accountId, second);
    await removeOffer(second, "products", cake.id);
    assert.equal(await stored(again.photo), null);
  });

  it("stays while another business of the account still shows it", async () => {
    const { accountId, main, second, cake } = await withCake();
    await copyOffers(accountId, second, main);
    await removeOffer(second, "products", cake.id);
    assert.ok(await stored(cake.photo));
    await removeOffer(main, "products", cake.id);
    assert.equal(await stored(cake.photo), null);
  });

  it("is refused when it is small or not a picture, and nothing is saved", async () => {
    const { accountId, main } = await twoBusinesses();
    assert.deepEqual(await saveProductAction(main, null, form({ name: "Cake" }, await picture(100))), { ok: false, error: "foto_pequena" });
    assert.deepEqual(await saveProductAction(main, null, form({ name: "Cake" }, Buffer.from("hello"))), { ok: false, error: "foto_tipo" });
    assert.deepEqual(await products(accountId, main), []);
  });
});

describe("the mark that says a product is on Google", () => {
  it("goes on, survives an edit and comes off", async () => {
    const { accountId, second, cake } = await withCake();
    assert.deepEqual(await markProductAction(second, cake.id, true), { ok: true });
    await saveProductAction(second, cake.id, form({ name: "Cake", description: "Cold", price: "" }));
    assert.equal((await products(accountId, second))[0].onGoogle, true);
    assert.deepEqual(await markProductAction(second, cake.id, false), { ok: true });
    assert.equal((await products(accountId, second))[0].onGoogle, false);
  });
});

describe("who may change products", () => {
  it("refuses another account, a reader, a missing item and an empty name", async () => {
    const { foreign, main } = await twoBusinesses();
    assert.deepEqual(await saveProductAction(foreign, null, form({ name: "Cake" })), { ok: false, error: "acesso" });
    assert.deepEqual(await markProductAction(main, "nothing", true), { ok: false, error: "nao_achado" });
    assert.deepEqual(await saveProductAction(main, "nothing", form({ name: "Cake" })), { ok: false, error: "nao_achado" });
    assert.deepEqual(await saveProductAction(main, null, form({ name: " " })), { ok: false, error: "nome_vazio" });
    const reader = await twoBusinesses("leitor");
    assert.deepEqual(await saveProductAction(reader.main, null, form({ name: "Cake" }, PHOTO)), { ok: false, error: "acesso" });
  });
});
