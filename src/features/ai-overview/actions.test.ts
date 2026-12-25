import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const { db } = await import("@/platform/db/db");
const { refused, twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { verifyAiOverviewAction } = await import("./actions");
const { deleteAiScheduleAction, runAiScheduleNowAction, saveAiScheduleAction, setAiScheduleActiveAction } = await import("./schedule-actions");

const KEY = "check-12345678";
const SCHEDULE = { searches: ["bakery near me"], engines: ["google"], country: "BR", frequency: "weekly", weekday: 1, hour: 9, timeZone: "America/Sao_Paulo" };

const scheduleOf = (accountId: string, profileId: string) => db.aiVisibilitySchedule.findFirst({ where: { accountId, profileId }, select: { active: true } });

describe("AI overview checks act on the business the page shows", () => {
  after(async () => {
    await db.$disconnect();
    removeTestDatabase();
  });

  it("runs the check for the page's business", async () => {
    const ids = await twoBusinesses();
    await db.aiOverviewCheck.create({ data: { accountId: ids.accountId, profileId: ids.second, round: `${ids.second}:${KEY}`, query: "bakery", engine: "google", country: "BR", status: "ok" } });
    const result = await verifyAiOverviewAction({ profileId: ids.second, searches: ["bakery"], engines: ["google"], country: "BR", key: KEY, confirmedCost: 0 });
    assert.deepEqual(result, { ok: true, checked: 1, failed: 0, citado: 0, charged: 0, repeated: true });
  });

  it("refuses a business the person may not see before any charge", async () => {
    const ids = await twoBusinesses();
    await assert.rejects(verifyAiOverviewAction({ profileId: ids.foreign, searches: ["bakery"], engines: ["google"], country: "BR", key: KEY, confirmedCost: 0 }), refused("clienteFora"));
    const member = await twoBusinesses("analista", "second");
    await assert.rejects(verifyAiOverviewAction({ profileId: member.main, searches: ["bakery"], engines: ["google"], country: "BR", key: KEY, confirmedCost: 0 }), refused("clienteFora"));
    assert.deepEqual(await verifyAiOverviewAction({ profileId: member.second, searches: ["bakery"], engines: ["google"], country: "BR", key: KEY, confirmedCost: 0 }), { ok: false, codigo: "sem_acesso" });
  });

  it("saves, pauses, runs and deletes the schedule of the page's business only", async () => {
    const ids = await twoBusinesses();
    assert.deepEqual(await saveAiScheduleAction(ids.main, SCHEDULE), { ok: true });
    assert.deepEqual(await saveAiScheduleAction(ids.second, SCHEDULE), { ok: true });
    assert.deepEqual(await setAiScheduleActiveAction(ids.second, false), { ok: true });
    assert.deepEqual(await scheduleOf(ids.accountId, ids.second), { active: false });
    assert.deepEqual(await scheduleOf(ids.accountId, ids.main), { active: true });
    const run = await runAiScheduleNowAction(ids.second, -1);
    assert.equal(run.ok === false && run.code, "price");
    assert.deepEqual(await deleteAiScheduleAction(ids.second), { ok: true });
    assert.equal(await scheduleOf(ids.accountId, ids.second), null);
    assert.deepEqual(await scheduleOf(ids.accountId, ids.main), { active: true });
  });

  it("refuses to change the schedule of a business the person may not see", async () => {
    const ids = await twoBusinesses();
    await saveAiScheduleAction(ids.main, SCHEDULE);
    for (const change of [() => setAiScheduleActiveAction(ids.foreign, false), () => deleteAiScheduleAction(ids.foreign), () => runAiScheduleNowAction(ids.foreign, 0), () => saveAiScheduleAction(ids.foreign, SCHEDULE)]) {
      await assert.rejects(change(), refused("clienteFora"));
    }
    assert.deepEqual(await scheduleOf(ids.accountId, ids.main), { active: true });
  });
});
