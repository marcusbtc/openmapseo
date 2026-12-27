import "@/features/businesses/page-test/setup";

import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const { db } = await import("@/platform/db/db");
const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { gridsOfBoth } = await import("./business-world");
const { runGridAction, watchGridAction } = await import("./actions");

const KEY = "grid-12345678";
const request = (profileId: string) => ({ profileId, keyword: "bakery", size: 3, key: KEY });

describe("a grid scan acts on the business the page shows", () => {
  after(async () => {
    await db.$disconnect();
    removeTestDatabase();
  });

  it("answers with the scan of the page's business when the button is pressed twice", async () => {
    const world = await twoBusinesses();
    const grids = await gridsOfBoth(world);
    for (const [id, scan] of [[world.main, grids.main.latest], [world.second, grids.second.latest]] as const) await db.gridReading.update({ where: { id: scan }, data: { reference: `grade:${id}:${KEY}` } });
    for (const [id, scan] of [[world.second, grids.second.latest], [world.main, grids.main.latest]] as const) {
      const result = await runGridAction(request(id));
      assert.ok(result.ok, JSON.stringify(result));
      assert.equal(result.id, scan);
    }
  });

  it("is refused for a business the person may not see", async () => {
    const { main, foreign } = await twoBusinesses("analista", "second");
    for (const id of [main, foreign, ""]) assert.deepEqual(await runGridAction(request(id)), { ok: false, codigo: "sem_permissao" });
    for (const id of [main, foreign, ""]) {
      const { points, result } = await watchGridAction(request(id));
      assert.deepEqual(await result, { ok: false, codigo: "sem_permissao" });
      assert.deepEqual(await points.getReader().read(), { done: true, value: undefined });
    }
  });
});
