import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const { db } = await import("@/platform/db/db");
const { refused, twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { trackRankAction } = await import("./actions");

const KEY = "rank-12345678";
const request = (perfilId: string) => ({ perfilId, palavras: ["bakery"], pais: "BR", dispositivo: "desktop", chave: KEY, confirmedCost: 0 });

describe("rank tracking acts on the business the page shows", () => {
  after(async () => {
    await db.$disconnect();
    removeTestDatabase();
  });

  it("tracks the page's business while another one is the main one", async () => {
    const ids = await twoBusinesses();
    await db.organicRank.create({ data: { accountId: ids.accountId, profileId: ids.second, round: `${ids.second}:${KEY}`, keyword: "bakery", country: "BR", device: "desktop", domain: "secondbakery.example.com", status: "ok" } });
    assert.deepEqual(await trackRankAction(request(ids.second)), { ok: true, feitas: 1, falharam: 0, achadas: 0, charged: 0, repetida: true });
  });

  it("refuses a business the person may not see before any charge", async () => {
    const ids = await twoBusinesses();
    await assert.rejects(trackRankAction(request(ids.foreign)), refused("clienteFora"));
    const member = await twoBusinesses("analista", "second");
    await assert.rejects(trackRankAction(request(member.main)), refused("clienteFora"));
    assert.deepEqual(await trackRankAction(request(member.second)), { ok: false, codigo: "sem_acesso" });
  });
});
