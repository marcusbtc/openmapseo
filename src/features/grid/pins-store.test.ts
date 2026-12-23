import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import type { PinOffset } from "./lattice";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "grid-pins-"));
process.env.DATABASE_URL = `file:${path.join(directory, "pins.db")}`;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });

const { db } = await import("@/platform/db/db");
const { readGridState, readingShapeKey, rowView, storeDeps } = await import("./store");
const { runGrid } = await import("./scan");
const { gridCost } = await import("./model");
const { gridHistory } = await import("@/features/tracking/store");
const { shiftCenter } = await import("./grid-center");

const CENTER = { latitude: -16.6769539, longitude: -49.2754011 };
const PINS: PinOffset[] = [
  [-2, 0],
  [-1, -1],
  [0, -2],
  [0, 0],
  [0, 2],
  [1, 1],
  [2, 0],
];
const INFO = {
  status_code: 20000,
  tasks: [{ status_code: 20000, result: [{ items: [{ type: "google_business_info", title: "Padaria Teste", place_id: "PLX", cid: "999", latitude: CENTER.latitude, longitude: CENTER.longitude }] }] }],
};
const answer = (rank: number) => ({ status_code: 20000, tasks: [{ id: "t", status_code: 20000, result: [{ items: [{ type: "maps_search", rank_group: rank, title: "Padaria Teste", cid: "999" }] }] }] });

let serial = 0;

async function account(balance: number) {
  serial += 1;
  const created = await db.account.create({ data: { name: `Pins ${serial}` } });
  const profile = await db.googleProfile.create({ data: { accountId: created.id, name: "Padaria Teste", city: "Goiânia", placeId: "PLX", cid: "999", source: "manual" } });
  await db.creditBalance.create({ data: { accountId: created.id, balance } });
  return { accountId: created.id, profile: { id: profile.id, name: profile.name, city: profile.city, placeId: profile.placeId, cid: profile.cid } };
}

async function balanceOf(accountId: string) {
  return (await db.creditBalance.findUniqueOrThrow({ where: { accountId } })).balance;
}

function deps(accountId: string) {
  const queued: number[] = [];
  return {
    queued,
    deps: {
      ...storeDeps(accountId),
      credentials: () => true,
      chamar: async () => ({ ok: true, corpo: INFO, costMicroUsd: 0, erro: null }),
      queue: async (tasks: unknown[]) => {
        queued.push(tasks.length);
        return tasks.map((_, i) => ({ ok: true, corpo: answer((i % 4) + 1), costMicroUsd: 0, erro: null }));
      },
    },
  };
}

after(async () => {
  await db.$disconnect();
  rmSync(directory, { recursive: true, force: true });
});

describe("a custom pin set through the real store and ledger", () => {
  it("charges the quote for the active pins, ignores a client cost, and stores the pins and the spacing", async () => {
    const saved = { billing: process.env.BILLING, percent: process.env.CREDIT_DISCOUNT_PERCENT };
    delete process.env.BILLING;
    delete process.env.CREDIT_DISCOUNT_PERCENT;
    try {
      const { accountId, profile } = await account(100);
      const run = deps(accountId);
      const input = { accountId, alvo: profile, palavra: "padaria", tamanho: 15, chave: "pins-key-0001", idioma: "pt", level: "premium", pins: PINS, spacingKm: 0.5, cost: 0, creditos: 0 };
      const result = await runGrid(input, run.deps);
      assert.ok(result.ok);
      assert.equal(result.charged, gridCost("premium", 7));
      assert.equal(result.charged, 14);
      assert.deepEqual(run.queued, [7]);
      assert.equal((await db.creditBalance.findUnique({ where: { accountId } }))?.balance, 86);
      const movement = await db.creditMovement.findFirst({ where: { accountId, type: "gasto" } });
      assert.equal(movement?.credits, -14);

      const row = await db.gridReading.findUniqueOrThrow({ where: { id: result.id } });
      assert.deepEqual([row.size, row.spacingMeters, JSON.parse(row.pinsJson ?? "null"), row.total], [5, 500, PINS, 7]);
      const view = rowView(row)!;
      assert.deepEqual([view.pins, view.spacing, view.pontos.length], [PINS, 500, 7]);
      assert.deepEqual(
        view.pontos.map((p) => [p.row - 2, p.column - 2]),
        PINS.map(([r, c]) => [r, c]),
      );
      const state = await readGridState(accountId, null, profile.id);
      assert.equal(state.leitura?.id, result.id);
      assert.deepEqual(state.leitura?.pins, PINS);
      assert.deepEqual([state.previous[0]?.custom, state.previous[0]?.spacing, state.previous[0]?.total], [true, 500, 7]);
      assert.equal(row.inTop3, 6);
    } finally {
      if (saved.billing === undefined) delete process.env.BILLING;
      else process.env.BILLING = saved.billing;
      if (saved.percent !== undefined) process.env.CREDIT_DISCOUNT_PERCENT = saved.percent;
    }
  });

  it("stores a request without pins as before, and reads an old row as the full square at 1 km", async () => {
    const { accountId, profile } = await account(100);
    const run = deps(accountId);
    const result = await runGrid({ accountId, alvo: profile, palavra: "padaria", tamanho: 3, chave: "pins-key-0002", idioma: "pt" }, run.deps);
    assert.ok(result.ok);
    const row = await db.gridReading.findUniqueOrThrow({ where: { id: result.id } });
    assert.deepEqual([row.size, row.pinsJson, row.spacingMeters, row.total], [3, null, 1000, 9]);
    const old = await db.gridReading.create({
      data: { ...row, id: undefined, reference: "old-row", pinsJson: null, spacingMeters: null, shareToken: null },
    });
    const view = rowView(old)!;
    assert.deepEqual([view.pins, view.spacing, view.pontos.length], [null, 1000, 9]);
    assert.equal(readingShapeKey(old), readingShapeKey(row));
    const broken = rowView({ ...old, pinsJson: "[[0,1]]" });
    assert.equal(broken, null);
    const history = await gridHistory(accountId, profile.id, "padaria");
    assert.equal(history.length, 2);
    assert.equal(history[0]!.shape, history[1]!.shape);
  });

  it("leaves the key of a grid whose provider failed free, so the retry with the same key runs and is charged once", async () => {
    const { accountId, profile } = await account(100);
    const run = deps(accountId);
    const input = { accountId, alvo: profile, palavra: "padaria", tamanho: 3, chave: "retry-key-0001", idioma: "pt" };
    const providerDown = { ...run.deps, chamar: async () => ({ ok: false, corpo: null, costMicroUsd: 0, erro: "http 500" }) };

    assert.deepEqual(await runGrid(input, providerDown), { ok: false, codigo: "api" });
    assert.equal(await balanceOf(accountId), 100);

    const retried = await runGrid(input, run.deps);
    assert.ok(retried.ok, JSON.stringify(retried));
    assert.equal(retried.repetida, false);
    assert.equal(retried.charged, gridCost("standard", 9));
    assert.equal(await balanceOf(accountId), 100 - retried.charged);

    assert.deepEqual(await runGrid(input, run.deps), { ok: true, id: retried.id, charged: 0, repetida: true });
    assert.equal(await balanceOf(accountId), 100 - retried.charged);
  });

  it("answers in progress, charging nothing, while a grid with the same key is still running", async () => {
    const { accountId, profile } = await account(100);
    const run = deps(accountId);
    const input = { accountId, alvo: profile, palavra: "padaria", tamanho: 3, chave: "busy-key-0001", idioma: "pt" };
    let enterQueue!: () => void;
    let leaveQueue!: () => void;
    const inQueue = new Promise<void>((resolve) => (enterQueue = resolve));
    const released = new Promise<void>((resolve) => (leaveQueue = resolve));
    const slow = {
      ...run.deps,
      queue: async (tasks: unknown[]) => {
        enterQueue();
        await released;
        return run.deps.queue(tasks);
      },
    };

    const first = runGrid(input, slow);
    await inQueue;
    assert.deepEqual(await runGrid(input, run.deps), { ok: false, codigo: "em_andamento" });
    leaveQueue();
    const done = await first;
    assert.ok(done.ok);
    assert.equal(await balanceOf(accountId), 100 - done.charged);
  });

  it("stores a moved centre apart from the business position and the next grid still starts from the business", async () => {
    const { accountId, profile } = await account(100);
    const run = deps(accountId);
    const moved = shiftCenter(CENTER, 3_000, -2_000);
    const first = await runGrid({ accountId, alvo: profile, palavra: "padaria", tamanho: 3, chave: "pins-key-0003", idioma: "pt", center: moved }, run.deps);
    assert.ok(first.ok);
    const row = await db.gridReading.findUniqueOrThrow({ where: { id: first.id } });
    assert.deepEqual([row.latitude, row.longitude], [CENTER.latitude, CENTER.longitude]);
    assert.deepEqual([row.centerLatitude, row.centerLongitude], [moved.latitude, moved.longitude]);
    const view = rowView(row)!;
    assert.deepEqual(view.center, CENTER);
    assert.deepEqual(view.gridCenter, moved);
    assert.deepEqual([view.pontos[4]!.latitude, view.pontos[4]!.longitude], [moved.latitude, moved.longitude]);

    const second = await runGrid({ accountId, alvo: profile, palavra: "padaria", tamanho: 3, chave: "pins-key-0004", idioma: "pt" }, run.deps);
    assert.ok(second.ok);
    const plain = rowView(await db.gridReading.findUniqueOrThrow({ where: { id: second.id } }))!;
    assert.equal(plain.gridCenter, null);
    assert.deepEqual([plain.pontos[4]!.latitude, plain.pontos[4]!.longitude], [CENTER.latitude, CENTER.longitude]);
  });
});
