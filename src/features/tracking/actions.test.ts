import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const { db } = await import("@/platform/db/db");
const { refused, twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { saveTrackingAction } = await import("./actions");

describe("the automatic health reading is scheduled for the business the page shows", () => {
  after(async () => {
    await db.$disconnect();
    removeTestDatabase();
  });

  it("turns the schedule on and off for the page's business only", async () => {
    const ids = await twoBusinesses();
    assert.deepEqual(await saveTrackingAction({ profileId: ids.second, tipo: "saude", frequencia: "semanal" }), { ok: true });
    const rows = await db.scheduledRun.findMany({ where: { accountId: ids.accountId }, select: { profileId: true, active: true } });
    assert.deepEqual(rows, [{ profileId: ids.second, active: true }]);
    assert.deepEqual(await saveTrackingAction({ profileId: ids.second, tipo: "saude", frequencia: "desligado" }), { ok: true });
    assert.equal((await db.scheduledRun.findFirst({ where: { accountId: ids.accountId, profileId: ids.second } }))?.active, false);
  });

  it("refuses a business of another account and a member who may not manage the account", async () => {
    const ids = await twoBusinesses();
    await assert.rejects(saveTrackingAction({ profileId: ids.foreign, tipo: "saude", frequencia: "semanal" }), refused("clienteFora"));
    const member = await twoBusinesses("analista", "second");
    assert.deepEqual(await saveTrackingAction({ profileId: member.second, tipo: "saude", frequencia: "semanal" }), { ok: false, codigo: "papel" });
    assert.equal(await db.scheduledRun.count({ where: { accountId: { in: [ids.accountId, member.accountId] } } }), 0);
  });
});
