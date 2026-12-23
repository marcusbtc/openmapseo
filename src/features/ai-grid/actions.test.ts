import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const { db } = await import("@/platform/db/db");
const { refused, twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { runAiGridAction, scheduleAiGridAction } = await import("./actions");
const { saveAiSchedule } = await import("@/features/ai-overview/schedule-store");

const KEY = "grid-12345678";
const CENTER = { latitude: -25.2637, longitude: -57.5759 };
const GRID = { prompt: "best bakery", engines: ["google"], size: 3, spacing: 1000 };
const SCHEDULE = { searches: ["bakery"], engines: ["google" as const], country: "BR" as const, schedule: { frequency: "weekly" as const, weekday: 1, hour: 9, timeZone: "America/Sao_Paulo" } };

async function storedRun(accountId: string, profileId: string) {
  return db.aiGridRun.create({
    data: { accountId, profileId, reference: `ai-grid:${profileId}:${KEY}`, prompt: "best bakery", enginesJson: "[]", country: "BR", size: 3, spacingMeters: 1000, centerLatitude: CENTER.latitude, centerLongitude: CENTER.longitude, cellsJson: "[]", answers: 0, failed: 0, mentioned: 0, saiv: 0 },
  });
}

describe("the AI grid acts on the business the page shows", () => {
  after(async () => {
    await db.$disconnect();
    removeTestDatabase();
  });

  it("runs the grid for the page's business", async () => {
    const ids = await twoBusinesses();
    const run = await storedRun(ids.accountId, ids.second);
    const result = await runAiGridAction({ profileId: ids.second, ...GRID, country: "BR", key: KEY, confirmedCost: 0, center: CENTER });
    assert.deepEqual(result, { ok: true, id: run.id, repeated: true, charged: 0, answers: 0, failed: 0, saiv: 0 });
  });

  it("refuses a business the person may not see before any charge", async () => {
    const ids = await twoBusinesses();
    await assert.rejects(runAiGridAction({ profileId: ids.foreign, ...GRID, country: "BR", key: KEY, confirmedCost: 0, center: CENTER }), refused("clienteFora"));
    const member = await twoBusinesses("analista", "second");
    await assert.rejects(runAiGridAction({ profileId: member.main, ...GRID, country: "BR", key: KEY, confirmedCost: 0, center: CENTER }), refused("clienteFora"));
  });

  it("adds the grid to the schedule of the page's business only", async () => {
    const ids = await twoBusinesses();
    await saveAiSchedule(ids.accountId, ids.main, SCHEDULE);
    await saveAiSchedule(ids.accountId, ids.second, SCHEDULE);
    assert.deepEqual(await scheduleAiGridAction(ids.second, GRID), { ok: true });
    const grids = await db.aiVisibilitySchedule.findMany({ where: { accountId: ids.accountId }, select: { profileId: true, gridJson: true } });
    assert.equal(grids.find((g) => g.profileId === ids.second)?.gridJson !== null, true);
    assert.equal(grids.find((g) => g.profileId === ids.main)?.gridJson, null);
    await assert.rejects(scheduleAiGridAction(ids.foreign, GRID), refused("clienteFora"));
  });
});
