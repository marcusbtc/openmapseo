import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "keyword-volume-"));
process.env.DATABASE_URL = `file:${path.join(directory, "volume.db")}`;
process.env.DATAFORSEO_LOGIN = "login";
process.env.DATAFORSEO_PASSWORD = "password";
delete process.env.BILLING;
delete process.env.CREDIT_DISCOUNT_PERCENT;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });

const { db } = await import("@/platform/db/db");
const { readKeywordVolumes } = await import("./store");
const { cityOf } = await import("./types");

const realFetch = globalThis.fetch;

after(async () => {
  globalThis.fetch = realFetch;
  await db.$disconnect();
  rmSync(directory, { recursive: true, force: true });
});

describe("keyword volume read with one idempotency key", () => {
  it("leaves the key of a read whose provider failed free, so the retry with the same key is charged and refunded again", async () => {
    globalThis.fetch = async () => new Response("down", { status: 500 });
    const account = await db.account.create({ data: { name: "Volume retry" } });
    await db.creditBalance.create({ data: { accountId: account.id, balance: 1000 } });
    const city = cityOf("Austin");
    assert.ok(city);
    const first = await readKeywordVolumes(account.id, city, ["dentist austin"], "volume-retry-key").catch(() => null);
    const retry = await readKeywordVolumes(account.id, city, ["dentist austin"], "volume-retry-key").catch(() => null);
    assert.notDeepEqual(first, { ok: false, code: "repeat" });
    assert.notDeepEqual(retry, { ok: false, code: "repeat" });
    const debits = await db.creditMovement.count({ where: { accountId: account.id, type: "gasto" } });
    assert.equal(debits, 2);
    assert.equal((await db.creditBalance.findUniqueOrThrow({ where: { accountId: account.id } })).balance, 1000);
  });
});
