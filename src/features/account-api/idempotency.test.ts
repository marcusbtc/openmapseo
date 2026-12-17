import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

import { z } from "zod";

import { replySearch, type SavedSearch, type SearchDeps } from "@/features/leads/flow";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const { memoryReplayStore, replayOnce, uuidFromKey } = await import("./idempotency");
const { AccountApiError } = await import("./failures");
const { defineAction } = await import("./action");
const { runAccountAction } = await import("./run");
const { leadSearchKey } = await import("./shared");

type Key = Parameters<typeof runAccountAction>[0]["key"];

const scope = { accountId: "account", action: "set_tracking_schedule", key: "retry-key-1" };

function context(id: string) {
  const key = { id, accountId: "account", name: "test", prefix: "oms_test", hash: "hash", scopes: ["run"], createdById: null, createdAt: new Date(), lastUsedAt: null, revokedAt: null } as unknown as Key;
  return { accountId: "account", key, locked: false };
}

describe("replay of a repeated idempotency_key", () => {
  it("runs once and returns the first answer again", async () => {
    const store = memoryReplayStore();
    let runs = 0;
    const run = async () => ({ charged: 2, run: (runs += 1) });
    assert.deepEqual(await replayOnce(store, scope, run), { charged: 2, run: 1 });
    assert.deepEqual(await replayOnce(store, scope, run), { charged: 2, run: 1 });
    assert.equal(runs, 1);
  });

  it("keeps keys apart by account, action and key", async () => {
    const store = memoryReplayStore();
    let runs = 0;
    const run = async () => (runs += 1);
    await replayOnce(store, scope, run);
    await replayOnce(store, { ...scope, key: "retry-key-2" }, run);
    await replayOnce(store, { ...scope, action: "create_post_draft" }, run);
    await replayOnce(store, { ...scope, accountId: "other" }, run);
    assert.equal(runs, 4);
  });

  it("lets a failed call be retried with the same key", async () => {
    const store = memoryReplayStore();
    await assert.rejects(replayOnce(store, scope, async () => Promise.reject(new Error("provider down"))), /provider down/);
    assert.equal(await replayOnce(store, scope, async () => "second try"), "second try");
  });

  it("answers 409 in_progress while the first call is still running", async () => {
    const store = memoryReplayStore();
    let finish: (value: string) => void = () => {};
    const first = replayOnce(store, scope, () => new Promise<string>((resolve) => (finish = resolve)));
    await new Promise((resolve) => setImmediate(resolve));
    await assert.rejects(replayOnce(store, scope, async () => "second"), (error: unknown) => error instanceof AccountApiError && error.status === 409 && error.code === "in_progress");
    finish("first");
    assert.equal(await first, "first");
    assert.equal(await replayOnce(store, scope, async () => "third"), "first");
  });
});

describe("an action that replays its idempotency_key", () => {
  function chargingAction() {
    const ledger = { charges: 0 };
    const action = defineAction({
      name: "set_tracking_schedule",
      description: "Test double that charges two credits each time it really runs.",
      scope: "run",
      method: "POST",
      path: "/tracking",
      idempotency: "replay",
      input: z.object({ idempotency_key: z.string().optional() }),
      output: z.object({ creditsCharged: z.number(), run: z.number() }),
      async run() {
        ledger.charges += 1;
        return { creditsCharged: 2, run: ledger.charges };
      },
    });
    return { action, ledger };
  }

  it("charges once for a repeated key and answers the same", async () => {
    const { action, ledger } = chargingAction();
    const store = memoryReplayStore();
    const first = await runAccountAction(context("idem-1"), action, { idempotency_key: "retry-key-1" }, store);
    const second = await runAccountAction(context("idem-1"), action, { idempotency_key: "retry-key-1" }, store);
    assert.deepEqual(first, { creditsCharged: 2, run: 1 });
    assert.deepEqual(second, first);
    assert.equal(ledger.charges, 1);
  });

  it("charges again for a new key and for a call without a key", async () => {
    const { action, ledger } = chargingAction();
    const store = memoryReplayStore();
    await runAccountAction(context("idem-2"), action, { idempotency_key: "retry-key-1" }, store);
    await runAccountAction(context("idem-2"), action, { idempotency_key: "retry-key-2" }, store);
    await runAccountAction(context("idem-2"), action, {}, store);
    await runAccountAction(context("idem-2"), action, {}, store);
    assert.equal(ledger.charges, 4);
  });
});

function mapsBody() {
  const item = (n: number) => ({ type: "maps_search", title: `Bakery ${n}`, category: "Bakery", address: `Street ${n}`, phone: "+55 41 3333-0000", url: `https://bakery${n}.example/`, rating: { value: 4.5, votes_count: 10 * n }, is_claimed: true, place_id: `ChIJplace${n}`, cid: `${1000 + n}` });
  return { status_code: 20000, tasks: [{ status_code: 20000, result: [{ items: [item(1), item(2)] }] }] };
}

function leadDeps(initialBalance: number) {
  const cost = 25;
  const debits: string[] = [];
  const stored = new Map<string, SavedSearch>();
  let balance = initialBalance;
  let providerCalls = 0;
  const deps: SearchDeps = {
    custo: cost,
    credentials: () => true,
    saldo: async () => balance,
    saved: async (_account, key) => stored.get(key) ?? null,
    async chamar() {
      providerCalls += 1;
      return { ok: true, corpo: mapsBody() };
    },
    async debitar(_account, key) {
      if (debits.includes(key)) return { ok: true, saldo: balance, charged: 0 };
      debits.push(key);
      balance -= cost;
      return { ok: true, saldo: balance, charged: cost };
    },
    async gravar(_account, request, finding) {
      const id = `search-${stored.size + 1}`;
      stored.set(request.chave, { id, found: finding.found, refunded: finding.items.length, items: finding.items });
      return { id };
    },
    async apagar() {},
  };
  return { deps, debits, balance: () => balance, providerCalls: () => providerCalls };
}

describe("run_lead_search idempotency_key", () => {
  const query = { term: "bakery", city: "Curitiba", country: "BR", limite: 10 };

  it("turns the key into the stable search key the lead flow stores", () => {
    const key = leadSearchKey({ idempotency_key: "retry-key-1" });
    assert.match(key, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    assert.equal(key, uuidFromKey("retry-key-1"));
    assert.equal(leadSearchKey({ idempotency_key: "retry-key-1" }), key);
    assert.notEqual(leadSearchKey({ idempotency_key: "retry-key-2" }), key);
    assert.notEqual(leadSearchKey({}), leadSearchKey({}));
  });

  it("charges 25 credits once and returns the stored search for a repeated key", async () => {
    const fake = leadDeps(100);
    const first = await replySearch("account", { ...query, chave: leadSearchKey({ idempotency_key: "retry-key-1" }) }, fake.deps);
    const second = await replySearch("account", { ...query, chave: leadSearchKey({ idempotency_key: "retry-key-1" }) }, fake.deps);
    assert.ok(first.ok && second.ok);
    assert.equal(first.custo, 25);
    assert.equal(first.repetido, false);
    assert.equal(second.custo, 0);
    assert.equal(second.repetido, true);
    assert.equal(second.searchId, first.searchId);
    assert.deepEqual(second.items, first.items);
    assert.equal(fake.balance(), 75);
    assert.equal(fake.debits.length, 1);
    assert.equal(fake.providerCalls(), 1);
  });

  it("charges twice when the caller sends no key, which is why the key exists", async () => {
    const fake = leadDeps(100);
    await replySearch("account", { ...query, chave: leadSearchKey({}) }, fake.deps);
    await replySearch("account", { ...query, chave: leadSearchKey({}) }, fake.deps);
    assert.equal(fake.balance(), 50);
  });
});
