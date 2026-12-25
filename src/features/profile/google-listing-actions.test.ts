import "@/features/businesses/page-test/setup";

import assert from "node:assert/strict";
import { after, afterEach, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

process.env.APP_SECRET = "s".repeat(40);
const { db } = await import("@/platform/db/db");
const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { linkToGoogle, locationOf } = await import("@/features/reviews/business-world");
const { prepareGoogleListing, saveGoogleListing } = await import("./google-listing-actions");

const edit = { description: "A neighborhood bakery with fresh bread every morning." };
const closed = globalThis.fetch;
const sent: string[] = [];
globalThis.fetch = async (url, init) => {
  sent.push(`${init?.method ?? "GET"} ${String(url)}`);
  return Response.json({ title: "Bakery", profile: { description: "Old text" } });
};

afterEach(() => void (sent.length = 0));
after(async () => {
  globalThis.fetch = closed;
  await db.$disconnect();
  removeTestDatabase();
});

describe("the Google listing editor acts on the business the page shows", () => {
  it("prepares and saves the listing of the page's business", async () => {
    const world = await twoBusinesses();
    await linkToGoogle(world);
    const preview = await prepareGoogleListing(world.second, edit);
    assert.ok(preview.ok);
    assert.deepEqual([preview.business.id, preview.business.local], [world.second, locationOf(world.second)]);
    await saveGoogleListing(world.second, preview.business.local, edit, preview.signature, true);
    assert.ok(sent.some((call) => call.startsWith("PATCH ")), sent.join("\n"));
    for (const call of sent) {
      assert.ok(call.includes(`locations/${world.second}`), call);
      assert.ok(!call.includes(world.main), call);
    }
  });

  it("does not send a preview of one business to another one", async () => {
    const world = await twoBusinesses();
    await linkToGoogle(world);
    const preview = await prepareGoogleListing(world.second, edit);
    assert.ok(preview.ok);
    assert.equal((await saveGoogleListing(world.main, preview.business.local, edit, preview.signature, true)).ok, false);
    assert.equal((await saveGoogleListing(world.main, locationOf(world.main), edit, preview.signature, true)).ok, false);
    assert.deepEqual(sent, []);
  });

  it("is refused for a business the person may not see", async () => {
    const world = await twoBusinesses("analista", "second");
    await linkToGoogle(world);
    for (const id of [world.main, world.foreign, ""]) assert.deepEqual(await prepareGoogleListing(id, edit), { ok: false, error: "fora" });
    assert.deepEqual(sent, []);
  });
});
