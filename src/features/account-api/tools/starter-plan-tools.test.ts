import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "starter-plan-"));
process.env.DATABASE_URL = `file:${path.join(directory, "app.db")}`;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { actionByName, AccountApiError } = await import("@/features/account-api/tools");
const { runAccountAction } = await import("@/features/account-api/run");
const { generateAccountKey } = await import("@/features/account-api/keys");
const { memoryReplayStore } = await import("@/features/account-api/idempotency");

type Json = Record<string, unknown>;
type Key = Awaited<ReturnType<typeof db.accountApiKey.create>>;
type Plan = { completed: boolean; hidden: boolean; answers: Json; steps: { step: string; title: string; path: string; done: boolean }[] };

let accountId = "";
const keys: Record<string, Key> = {};

async function makeKey(name: string, role: string, scopes: string[]): Promise<void> {
  const user = await db.user.create({ data: { accountId, name, email: `${name}@plan.test`, passwordHash: "unused", role } });
  const generated = generateAccountKey();
  keys[name] = await db.accountApiKey.create({ data: { accountId, name, prefix: generated.prefix, hash: generated.hash, scopes, createdById: user.id } });
}

async function call(name: string, args: Json = {}, key = keys.owner!): Promise<Plan> {
  return (await runAccountAction({ accountId, key, locked: false }, actionByName(name)!, args, memoryReplayStore())) as Plan;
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
  accountId = (await db.account.create({ data: { name: "Plan agency" } })).id;
  await makeKey("owner", "dono", ["read", "write"]);
  await makeKey("reader", "dono", ["read"]);
  await makeKey("analyst", "analista", ["read", "write"]);
  await makeKey("viewer", "leitor", ["read", "write"]);
});

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

describe("the starter plan over the account API", () => {
  it("is empty before any answer", async () => {
    const plan = await call("get_starter_plan");
    assert.deepEqual([plan.completed, plan.hidden, plan.steps], [false, false, []]);
  });

  it("refuses an empty call and answers that do not fit the audience", async () => {
    assert.deepEqual(await failure(call("save_starter_plan")), [400, "invalid_params"]);
    assert.deepEqual(await failure(call("save_starter_plan", { audience: "own", business_type: "fashion" })), [400, "invalid_params"]);
    assert.deepEqual(await failure(call("save_starter_plan", { done_step: "nope" })), [400, "invalid_params"]);
    assert.equal((await call("get_starter_plan")).completed, false);
  });

  it("is built from the answers, with the searches filled in", async () => {
    const plan = await call("save_starter_plan", { audience: "agency", goal: "lead", business_type: "dent", city: "Austin" });
    assert.equal(plan.completed, true);
    assert.deepEqual(plan.steps.map((step) => step.step), ["leads", "preAnalysis", "rivalSite"]);
    assert.match(plan.steps[0]!.path, /^\/app\/leads\?term=.+&city=Austin$/);
    assert.ok(plan.steps.every((step) => step.title.length > 5 && !step.title.includes("plan.")));
  });

  it("checks steps off and hides", async () => {
    const plan = await call("save_starter_plan", { done_step: "leads", hide: true });
    assert.deepEqual([plan.hidden, plan.steps.map((step) => step.done)], [true, [true, false, false]]);
  });

  it("changes only with a key that may write, from a person who sees every client", async () => {
    assert.deepEqual(await failure(call("save_starter_plan", { audience: "own" }, keys.reader)), [403, "missing_scope"]);
    for (const key of [keys.viewer, keys.analyst]) {
      assert.deepEqual(await failure(call("save_starter_plan", { audience: "own" }, key)), [403, "manager_only"]);
      assert.deepEqual(await failure(call("get_starter_plan", {}, key)), [403, "manager_only"]);
    }
  });
});
