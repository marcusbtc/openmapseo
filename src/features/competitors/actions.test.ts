import assert from "node:assert/strict";
import { after, afterEach, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const { db } = await import("@/platform/db/db");
const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { competitorsOfBoth } = await import("./business-world");
const { searchCompetitorsAction, searchGapAction } = await import("./actions");

const KEY = "comp-12345678";
const closed = globalThis.fetch;
const asked: string[] = [];

process.env.DATAFORSEO_LOGIN = "login-of-this-test";
process.env.DATAFORSEO_PASSWORD = "password-of-this-test";
globalThis.fetch = async (_url, init) => {
  asked.push(String(init?.body));
  return Response.json({ status_code: 20000, tasks: [{ status_code: 20000, result: [{ items: [] }] }] });
};

afterEach(() => void (asked.length = 0));
after(async () => {
  globalThis.fetch = closed;
  await db.$disconnect();
  removeTestDatabase();
});

async function world(...person: Parameters<typeof twoBusinesses>) {
  const ids = await twoBusinesses(...person);
  await competitorsOfBoth(ids);
  for (const id of [ids.main, ids.second]) await db.googleProfile.update({ where: { id }, data: { city: `City of ${id}`, mapsLink: "https://www.google.com/maps/@-25.28,-57.63,15z" } });
  await db.creditBalance.upsert({ where: { accountId: ids.accountId }, create: { accountId: ids.accountId, balance: 1000 }, update: { balance: 1000 } });
  return ids;
}

describe("a competitor search acts on the business the page shows", () => {
  it("looks for rivals of the page's business", async () => {
    const { main, second } = await world();
    await searchCompetitorsAction(second, KEY);
    assert.ok(asked.length > 0);
    for (const body of asked) {
      assert.ok(body.toLowerCase().includes(second.toLowerCase()), body);
      assert.ok(!body.toLowerCase().includes(main.toLowerCase()), body);
    }
  });

  it("compares the website of the page's business with its own rival", async () => {
    const { main, second } = await world();
    await searchGapAction(second, `rival-${second}`, KEY);
    assert.ok(asked.length > 0);
    for (const body of asked) {
      assert.ok(body.includes(`own-${second}.example.com`), body);
      assert.ok(!body.includes(main), body);
    }
  });

  it("asks nothing for a business the person may not see", async () => {
    const { main, foreign } = await world("analista", "second");
    for (const id of [main, foreign, ""]) {
      assert.deepEqual(await searchCompetitorsAction(id, KEY), { ok: false, codigo: "sem_perfil" });
      assert.deepEqual(await searchGapAction(id, `rival-${id}`, KEY), { ok: false, codigo: "sem_perfil" });
    }
    assert.deepEqual(asked, []);
  });
});
