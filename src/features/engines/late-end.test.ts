import "@/features/businesses/action-test/setup";

import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const { db } = await import("@/platform/db/db");
const { readTarget } = await import("@/features/extension/target");
const { advance } = await import("./flow");
const { storeDeps } = await import("./store");

after(async () => {
  await db.$disconnect();
  removeTestDatabase();
});

describe("an engine analysis that two tabs wait for", () => {
  it("stays ready, and stays paid, when the read of the other tab fails later", async () => {
    const { id: accountId } = await db.account.create({ data: { name: "Two tabs" } });
    const target = readTarget({ cid: "1111111111111111111", lat: "-25.49", lng: "-54.57", name: "Bakery" });
    assert.ok(target);
    const refunds: number[] = [];
    const store = { ...storeDeps(accountId), refund: async (_account: string, credits: number) => void refunds.push(credits) };
    const { id } = await store.create({ accountId, engine: "avaliacoes", targetKey: "t", target, key: "two-tabs", status: "rodando", task: null, result: null, credits: 2, costMicroUsd: 0, error: null, createdAt: new Date() });
    await store.update(id, { task: { endpoint: "reviews/task_get/", id: "task-1" } });
    const { promise: failure, resolve: fail } = Promise.withResolvers<void>();
    const { promise: reading, resolve: read } = Promise.withResolvers<void>();
    const late = advance(accountId, id, {
      ...store,
      call: async () => {
        read();
        await failure;
        return { ok: false, body: null, costMicroUsd: 0, error: "timeout" };
      },
    });
    await reading;
    const ready = { ok: true, body: { tasks: [{ status_code: 20000, result: [{ items: [] }] }] }, costMicroUsd: 0, error: null };
    assert.equal((await advance(accountId, id, { ...store, call: async () => ready }))?.status, "pronta");
    fail();
    assert.equal((await late)?.status, "pronta");
    assert.deepEqual(refunds, []);
  });
});
