import "@/features/businesses/action-test/setup";

import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const { db } = await import("@/platform/db/db");
const { AccountApiError } = await import("./failures");
const { replayOnce } = await import("./idempotency");
const { databaseReplayStore } = await import("./idempotency-store");

after(async () => {
  await db.$disconnect();
  removeTestDatabase();
});

async function stoppedCall(minutesAgo: number) {
  const { id: accountId } = await db.account.create({ data: { name: "API" } });
  const scope = { accountId, action: "publish_google_post", key: "same-key-1" };
  assert.deepEqual(await databaseReplayStore.reserve(scope), { state: "reserved" });
  await db.apiIdempotency.updateMany({ where: { accountId }, data: { createdAt: new Date(Date.now() - minutesAgo * 60_000) } });
  let runs = 0;
  const again = (key = scope.key) => replayOnce(databaseReplayStore, { ...scope, key }, async () => (runs += 1));
  return { scope, again, runs: () => runs };
}

const refused = (code: string) => (error: unknown) => error instanceof AccountApiError && error.status === 409 && error.code === code;

describe("an API call that stopped before it stored its result", () => {
  it("does not run again with the same key, and a new key runs it", async () => {
    const { again, runs } = await stoppedCall(11);
    await assert.rejects(again(), refused("outcome_unknown"));
    await assert.rejects(again(), refused("outcome_unknown"));
    assert.equal(runs(), 0);
    assert.equal(await again("other-key-1"), 1);
  });

  it("may still be running in the first ten minutes", async () => {
    const { again } = await stoppedCall(9);
    await assert.rejects(again(), refused("in_progress"));
  });

  it("frees its key when it failed after all", async () => {
    const { scope, again } = await stoppedCall(11);
    await databaseReplayStore.release(scope);
    assert.equal(await again(), 1);
  });
});
