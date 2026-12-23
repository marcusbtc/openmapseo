import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const { db } = await import("@/platform/db/db");
const { refused, twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { verifyCitationsAction } = await import("./actions");

const KEY = "cite-12345678";

describe("the citation check acts on the business the page shows", () => {
  after(async () => {
    await db.$disconnect();
    removeTestDatabase();
  });

  it("checks the page's business, not the main one", async () => {
    const ids = await twoBusinesses();
    await db.citationCheck.create({ data: { accountId: ids.accountId, profileId: ids.second, reference: `citacoes:${ids.second}:seed`, found: 3, mismatched: 0, resultJson: "{}" } });
    assert.deepEqual(await verifyCitationsAction(ids.second, KEY), { ok: true, achadas: 0, divergentes: 0, charged: 0, repetida: true });
  });

  it("refuses a business the person may not see before any charge", async () => {
    const ids = await twoBusinesses();
    await assert.rejects(verifyCitationsAction(ids.foreign, KEY), refused("clienteFora"));
    const member = await twoBusinesses("analista", "second");
    await assert.rejects(verifyCitationsAction(member.main, KEY), refused("clienteFora"));
    assert.deepEqual(await verifyCitationsAction(member.second, KEY), { ok: false, codigo: "sem_acesso" });
    const reader = await twoBusinesses("leitor");
    await assert.rejects(verifyCitationsAction(reader.second, KEY), refused("semPermissao"));
  });
});
