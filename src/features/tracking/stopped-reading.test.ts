import "@/features/businesses/action-test/setup";

import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

process.env.DATAFORSEO_LOGIN = "login";
process.env.DATAFORSEO_PASSWORD = "password";

const { db } = await import("@/platform/db/db");
const { runTrackings, saveTracking } = await import("./store");

const START = new Date("2027-01-31T08:00:00Z");
const minutes = (n: number) => () => new Date(START.getTime() + n * 60_000);

after(async () => {
  await db.$disconnect();
  removeTestDatabase();
});

describe("a monthly health reading whose worker stopped", () => {
  it("runs again an hour later and then waits for the last day of February", async () => {
    const { id: accountId } = await db.account.create({ data: { name: "Stopped reading" } });
    const { id: profileId } = await db.googleProfile.create({ data: { accountId, name: "Bakery", source: "manual", placeId: "place-1" } });
    await db.creditBalance.create({ data: { accountId, balance: 100 } });
    assert.deepEqual(await saveTracking(accountId, profileId, { type: "saude", choice: "mensal", keyword: "", size: 0 }, START), { ok: true });

    let started = () => {};
    const reading = new Promise<void>((resolve) => void (started = resolve));
    globalThis.fetch = () => {
      started();
      return new Promise(() => {});
    };
    void runTrackings(minutes(0));
    await reading;
    await db.googleProfile.update({ where: { id: profileId }, data: { active: false } });

    assert.equal((await runTrackings(minutes(59))).ran, 0);
    assert.equal((await runTrackings(minutes(60))).ran, 1);
    const row = await db.scheduledRun.findFirstOrThrow({ where: { accountId } });
    assert.deepEqual([row.lastStatus, row.nextAt.toISOString(), row.claimedUntil], ["sem_perfil", "2027-02-28T08:00:00.000Z", null]);
  });
});
