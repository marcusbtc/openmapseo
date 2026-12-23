import "@/features/businesses/action-test/setup";

import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { db } = await import("@/platform/db/db");
const { screenTarget } = await import("./business-target");

after(async () => {
  await db.$disconnect();
  removeTestDatabase();
});

async function secondWithPlace() {
  const { second } = await twoBusinesses();
  await db.googleProfile.update({ where: { id: second }, data: { placeId: "ChIJsecondbakery", cid: "13701608205067440047", latitude: -25.3, longitude: 1e-7 } });
  return second;
}

describe("the place an analysis screen opens on", () => {
  it("is the business of the screen when the address names no place", async () => {
    const { target, own } = await screenTarget({ limit: "100" }, await secondWithPlace());
    assert.equal(own, true);
    assert.deepEqual([target?.placeId, target?.cid, target?.latitude, target?.longitude, target?.limit], ["ChIJsecondbakery", "13701608205067440047", -25.3, 1e-7, 100]);
    assert.match(target?.name ?? "", /^Second bakery/);
  });

  it("is the place in the address when there is one", async () => {
    const { target, own } = await screenTarget({ placeId: "ChIJsomewhereelse" }, await secondWithPlace());
    assert.equal(own, false);
    assert.equal(target?.placeId, "ChIJsomewhereelse");
  });

  it("is nothing when the pasted link cannot be read, so no other place opens by surprise", async () => {
    assert.deepEqual(await screenTarget({ link: "not a link" }, await secondWithPlace()), { target: null, own: false });
  });

  it("is nothing without a business", async () => {
    assert.deepEqual(await screenTarget({}, null), { target: null, own: false });
  });

  it("is only marked as the business when that business has a place", async () => {
    const { second } = await twoBusinesses();
    const { target, own } = await screenTarget({}, second);
    assert.equal(own, target !== null);
  });
});
