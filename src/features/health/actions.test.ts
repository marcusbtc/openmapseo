import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const { db } = await import("@/platform/db/db");
const { refused, twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { readHealthAction } = await import("./actions");

async function reading(accountId: string, profileId: string, score: number) {
  await db.healthReading.create({ data: { accountId, profileId, reference: `saude:${profileId}:seed`, score, missing: 0, partial: 0, profileJson: "{}" } });
}

describe("the health reading acts on the business the page shows", () => {
  after(async () => {
    await db.$disconnect();
    removeTestDatabase();
  });

  it("reads the page's business, not the main one", async () => {
    const ids = await twoBusinesses();
    await reading(ids.accountId, ids.main, 11);
    await reading(ids.accountId, ids.second, 77);
    assert.deepEqual(await readHealthAction(ids.second, "key-12345678"), { ok: true, score: 77, charged: 0, repeated: true });
  });

  it("refuses a business the person may not see before any charge", async () => {
    const ids = await twoBusinesses();
    await assert.rejects(readHealthAction(ids.foreign, "key-12345678"), refused("clienteFora"));
    const member = await twoBusinesses("analista", "second");
    await assert.rejects(readHealthAction(member.main, "key-12345678"), refused("clienteFora"));
    assert.deepEqual(await readHealthAction(member.second, "key-12345678"), { ok: false, codigo: "sem_acesso" });
    const reader = await twoBusinesses("leitor");
    await assert.rejects(readHealthAction(reader.second, "key-12345678"), refused("semPermissao"));
  });
});
