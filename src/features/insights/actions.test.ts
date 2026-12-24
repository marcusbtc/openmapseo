import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

process.env.APP_SECRET = "s".repeat(40);

const { db } = await import("@/platform/db/db");
const { refused, twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { linkToGoogle, locationOf } = await import("@/features/reviews/business-world");
const { insightsPerLocation } = await import("./business-world");
const { refreshInsightsAction } = await import("./actions");

const formOf = (business: string) => {
  const form = new FormData();
  form.set("business", business);
  return form;
};

after(async () => {
  await db.$disconnect();
  removeTestDatabase();
});

describe("updating the insights of a business", () => {
  it("asks Google about that business only and stores the answer under it", async () => {
    const world = await twoBusinesses();
    await linkToGoogle(world);
    const asked: string[] = [];
    globalThis.fetch = insightsPerLocation(asked);
    assert.deepEqual(await refreshInsightsAction(null, formOf(world.second)), { error: null });
    assert.deepEqual([...new Set(asked)], [world.second]);
    const stored = await db.searchTermMonth.findMany({ where: { accountId: world.accountId }, distinct: ["location", "term"], select: { location: true, term: true } });
    assert.deepEqual(stored, [{ location: locationOf(world.second), term: `search term of ${world.second}` }]);
  });

  it("answers with the reason and keeps the stored days when Google fails", async () => {
    const world = await twoBusinesses();
    await linkToGoogle(world);
    await db.insightsDay.create({ data: { accountId: world.accountId, location: locationOf(world.second), day: "2026-12-01", calls: 3 } });
    globalThis.fetch = async () => Response.json({ error: { status: "RESOURCE_EXHAUSTED" } }, { status: 429 });
    assert.deepEqual(await refreshInsightsAction(null, formOf(world.second)), { error: "limite" });
    assert.equal(await db.insightsDay.count({ where: { accountId: world.accountId } }), 1);
  });

  it("refuses a business of another account and a reader", async () => {
    const world = await twoBusinesses();
    await assert.rejects(refreshInsightsAction(null, formOf(world.foreign)), refused("clienteFora"));
    const reader = await twoBusinesses("leitor", "second");
    await assert.rejects(refreshInsightsAction(null, formOf(reader.second)), refused("semPermissao"));
  });
});
