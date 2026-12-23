import "@/features/businesses/page-test/setup";

import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const { db } = await import("@/platform/db/db");
const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { citationsOfBoth } = await import("@/features/citations/business-world");
const { GET } = await import("@/app/app/citations/build/csv/route");

const file = (query = "") => GET(new Request(`https://example.com/app/citations/build/csv${query}`));

describe("the citation spreadsheet", () => {
  after(async () => {
    await db.$disconnect();
    removeTestDatabase();
  });

  it("has the listings of the business in the address", async () => {
    const world = await twoBusinesses();
    await citationsOfBoth(world);
    for (const [asked, other] of [[world.main, world.second], [world.second, world.main]] as const) {
      const text = await (await file(`?business=${asked}`)).text();
      assert.match(text, new RegExp(`Own directory of ${asked}`));
      assert.doesNotMatch(text, new RegExp(`Own directory of ${other}`));
    }
  });

  it("follows the choice of the person when the address names no business", async () => {
    const world = await twoBusinesses();
    await citationsOfBoth(world);
    await db.user.update({ where: { id: world.userId }, data: { chosenProfileId: world.second } });
    assert.match(await (await file()).text(), new RegExp(`Own directory of ${world.second}`));
  });

  it("does not answer for a business the person may not see", async () => {
    const owner = await twoBusinesses();
    assert.equal((await file(`?business=${owner.foreign}`)).status, 404);
    const member = await twoBusinesses("leitor", "second");
    await citationsOfBoth(member);
    assert.equal((await file(`?business=${member.main}`)).status, 404);
    assert.equal((await file(`?business=${member.second}`)).status, 200);
  });
});
