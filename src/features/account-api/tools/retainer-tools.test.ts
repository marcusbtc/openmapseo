import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const requestStub = new URL("../request-stub.ts", import.meta.url).href;

registerHooks({
  resolve: (specifier, context, nextResolve) => {
    if (specifier === "next/headers") return nextResolve(requestStub, context);
    return nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context);
  },
});

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "account-api-retainer-"));
process.env.DATABASE_URL = `file:${path.join(directory, "app.db")}`;
globalThis.fetch = () => Promise.reject(new Error("The network is off in tests."));
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { actionByName, AccountApiError } = await import("@/features/account-api/tools");
const { runAccountAction } = await import("@/features/account-api/run");
const { generateAccountKey } = await import("@/features/account-api/keys");
const { handleMcpMessages } = await import("@/features/account-api/mcp");

type Json = Record<string, unknown>;
type Key = Awaited<ReturnType<typeof db.accountApiKey.create>>;

let accountId = "";
let shownId = "";
let hiddenId = "";
const keys: Record<string, Key> = {};

async function makeKey(name: string, createdById: string | null, scopes = ["read", "write", "run", "billing"]): Promise<Key> {
  const generated = generateAccountKey();
  keys[name] = await db.accountApiKey.create({ data: { accountId, name, prefix: generated.prefix, hash: generated.hash, scopes, createdById } });
  return keys[name]!;
}

async function call(name: string, args: Json = {}, key = keys.owner!): Promise<Json> {
  const action = actionByName(name);
  assert.ok(action, name);
  return (await runAccountAction({ accountId: key.accountId, key: { ...key, id: `${key.id}:${name}:${JSON.stringify(args)}` }, locked: false }, action, args)) as Json;
}

async function runTool(name: string, key: Key): Promise<Json> {
  const action = actionByName(name);
  assert.ok(action, name);
  return (await action.run({ accountId: key.accountId, key, locked: false }, action.input.parse({}))) as Json;
}

async function failure(run: Promise<unknown>): Promise<[number, string]> {
  try {
    await run;
  } catch (error) {
    if (error instanceof AccountApiError) return [error.status, error.code];
    throw error;
  }
  return [200, "ok"];
}

before(async () => {
  accountId = (await db.account.create({ data: { name: "Agency" } })).id;
  shownId = (await db.googleProfile.create({ data: { accountId, name: "Bakery Bella", source: "google_empresa", googleLocation: "accounts/1/locations/1" } })).id;
  hiddenId = (await db.googleProfile.create({ data: { accountId, name: "Hidden shop", source: "google_empresa", googleLocation: "accounts/1/locations/2" } })).id;
  const owner = await db.user.create({ data: { accountId, email: "owner@retainer.test", name: "Owner", passwordHash: "unused", role: "dono" } });
  const analyst = await db.user.create({ data: { accountId, email: "analyst@retainer.test", name: "Analyst", passwordHash: "unused", role: "analista" } });
  await db.profileAccess.create({ data: { userId: analyst.id, profileId: shownId } });
  const reader = await db.user.create({ data: { accountId, email: "reader@retainer.test", name: "Reader", passwordHash: "unused", role: "leitor" } });
  await makeKey("owner", owner.id);
  await makeKey("analyst", analyst.id);
  await makeKey("reader", reader.id);
  await makeKey("readOnly", owner.id, ["read"]);
  await db.creditBalance.create({ data: { accountId, balance: 70 } });
  const rows: Array<[string, number, string, string, number, string]> = [
    ["recarga", 100, "payg", "recarga:t1", 100, "2027-01-02T12:00:00Z"],
    ["gasto", -20, "gradePonto", `grade:${shownId}:r1:1`, 80, "2027-01-10T12:00:00Z"],
    ["gasto", -10, "saude", `saude:${hiddenId}:k`, 70, "2027-02-03T12:00:00Z"],
  ];
  for (const [type, credits, item, reference, balanceAfter, at] of rows) await db.creditMovement.create({ data: { accountId, type, credits, item, reference, balanceAfter, createdAt: new Date(at) } });
  await db.reviewSync.create({ data: { accountId, location: "accounts/1/locations/2", lastSyncAt: new Date("2027-02-01T10:00:00Z") } });
});

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

describe("review auto-sync over the API", () => {
  it("reads the default every 6 hours, and an owner key sets daily or off", async () => {
    const first = await call("get_review_auto_sync");
    assert.equal(first.frequency, "every_6_hours");
    assert.equal(first.lastSyncedAt, "2027-02-01T10:00:00.000Z");
    const daily = await call("set_review_auto_sync", { frequency: "daily" });
    assert.equal(daily.frequency, "daily");
    assert.equal((await call("get_review_auto_sync")).frequency, "daily");
    assert.equal((await call("set_review_auto_sync", { frequency: "off" })).nextRunAt, null);
  });

  it("refuses an unknown frequency, a read-only key and the key of a reader", async () => {
    assert.deepEqual(await failure(call("set_review_auto_sync", { frequency: "hourly" })), [400, "invalid_params"]);
    assert.deepEqual(await failure(call("set_review_auto_sync", { frequency: "daily" }, keys.readOnly)), [403, "missing_scope"]);
    assert.deepEqual(await failure(call("set_review_auto_sync", { frequency: "daily" }, keys.reader)), [403, "manager_only"]);
  });

  it("refuses the key of an analyst, and itself gives the last fetch of that person's profiles only", async () => {
    assert.deepEqual(await failure(call("get_review_auto_sync", {}, keys.analyst)), [403, "manager_only"]);
    assert.equal((await runTool("get_review_auto_sync", keys.analyst!)).lastSyncedAt, null);
  });
});

describe("credit movements over the API", () => {
  it("lists the movements newest first with the balance, the item names of get_credits and the profile", async () => {
    const all = await call("list_credit_movements");
    assert.equal(all.total, 3);
    assert.equal(all.balance, 70);
    const movements = all.movements as Json[];
    assert.deepEqual(
      movements.map((m) => [m.type, m.item, m.credits, m.balanceAfter, (m.profile as Json | null)?.name ?? null]),
      [
        ["spend", "health", -10, 70, "Hidden shop"],
        ["spend", "gridPoint", -20, 80, "Bakery Bella"],
        ["top_up", "payg", 100, 100, null],
      ],
    );
  });

  it("filters by type and month, reads the month in the given time zone, and pages", async () => {
    assert.equal((await call("list_credit_movements", { type: "top_up" })).total, 1);
    assert.equal((await call("list_credit_movements", { month: "2027-01" })).total, 2);
    assert.equal((await call("list_credit_movements", { month: "2027-02", time_zone: "Pacific/Kiritimati" })).total, 1);
    const page = await call("list_credit_movements", { limit: 1, offset: 1 });
    assert.equal((page.movements as Json[]).length, 1);
    assert.equal((page.movements as Json[])[0]!.credits, -20);
  });

  it("refuses an unknown time zone or a bad month", async () => {
    assert.deepEqual(await failure(call("list_credit_movements", { time_zone: "Mars/Base" })), [400, "invalid_params"]);
    assert.deepEqual(await failure(call("list_credit_movements", { month: "2027-13" })), [400, "invalid_params"]);
  });

  it("refuses the key of an analyst, and itself hides the profile that person cannot see", async () => {
    assert.deepEqual(await failure(call("list_credit_movements", {}, keys.analyst)), [403, "manager_only"]);
    const movements = (await runTool("list_credit_movements", keys.analyst!)).movements as Json[];
    assert.deepEqual(movements.map((m) => (m.profile as Json | null)?.name ?? null), [null, "Bakery Bella", null]);
  });

  it("is a tool over MCP", async () => {
    const [answer] = (await handleMcpMessages({ accountId, key: keys.owner!, locked: false }, [{ jsonrpc: "2.0", id: 1, method: "tools/list" }])) as Json[];
    const names = (((answer!.result as Json).tools as Json[]) ?? []).map((tool) => tool.name);
    for (const name of ["list_credit_movements", "get_review_auto_sync", "set_review_auto_sync"]) assert.ok(names.includes(name), name);
  });
});
