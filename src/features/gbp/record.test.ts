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
const directory = mkdtempSync(path.join(tmpdir(), "credit-ledger-"));
process.env.DATABASE_URL = `file:${path.join(directory, "ledger.db")}`;
delete process.env.BILLING;
delete process.env.CREDIT_DISCOUNT_PERCENT;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });

const { db } = await import("@/platform/db/db");
const { refundCharge, spendCredits } = await import("./record");
const { quote } = await import("./prices");

const REAL = { source: "real" } as const;
const PRICE = quote("saude");
let serial = 0;

async function account(balance: number) {
  serial += 1;
  const created = await db.account.create({ data: { name: `Ledger ${serial}` } });
  await db.creditBalance.create({ data: { accountId: created.id, balance } });
  return created.id;
}

async function balanceOf(accountId: string) {
  return (await db.creditBalance.findUniqueOrThrow({ where: { accountId } })).balance;
}

async function charged(accountId: string, reference: string) {
  const spent = await spendCredits(accountId, "saude", 1, reference, REAL);
  assert.ok(spent.ok);
  return spent.charged;
}

after(async () => {
  await db.$disconnect();
  rmSync(directory, { recursive: true, force: true });
});

describe("one idempotency key through the ledger", () => {
  it("charges a repeat of a charge that was not refunded nothing", async () => {
    const accountId = await account(10);
    assert.equal(await charged(accountId, "saude:p1:same-key"), PRICE);
    assert.equal(await charged(accountId, "saude:p1:same-key"), 0);
    assert.equal(await balanceOf(accountId), 10 - PRICE);
  });

  it("charges the retry of a refunded charge again, and refunds that retry when it fails too", async () => {
    const accountId = await account(10);
    const key = "saude:p1:retry-key";
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      assert.equal(await charged(accountId, key), PRICE, `attempt ${attempt}`);
      assert.equal(await balanceOf(accountId), 10 - PRICE);
      await refundCharge(accountId, "saude", PRICE, `reembolso:${key}`);
      assert.equal(await balanceOf(accountId), 10);
    }
    assert.equal(await charged(accountId, key), PRICE);
    assert.equal(await charged(accountId, key), 0);
    assert.equal(await balanceOf(accountId), 10 - PRICE);
    const movements = await db.creditMovement.findMany({ where: { accountId }, select: { credits: true } });
    assert.equal(movements.length, 7);
    assert.equal(10 + movements.reduce((sum, m) => sum + m.credits, 0), await balanceOf(accountId));
  });

  it("books the same refund once, even when it is asked for again", async () => {
    const accountId = await account(10);
    await charged(accountId, "saude:p1:twice");
    await refundCharge(accountId, "saude", PRICE, "reembolso:saude:p1:twice");
    await refundCharge(accountId, "saude", PRICE, "reembolso:saude:p1:twice");
    assert.equal(await balanceOf(accountId), 10);
  });

  it("follows the retries of a key that holds a backslash, a percent sign or an underscore", async () => {
    for (const key of ["saude:p1:back\\slash", "saude:p1:per%cent", "saude:p1:under_score"]) {
      const accountId = await account(10);
      assert.equal(await charged(accountId, key), PRICE, key);
      await refundCharge(accountId, "saude", PRICE, `reembolso:${key}`);
      assert.equal(await charged(accountId, key), PRICE, key);
      assert.equal(await charged(accountId, key), 0, key);
      await refundCharge(accountId, "saude", PRICE, `reembolso:${key}`);
      assert.equal(await balanceOf(accountId), 10, key);
    }
  });

  it("keeps the key of a charge that was refunded only in part, and frees it once the rest comes back", async () => {
    const accountId = await account(10);
    const key = "posicao:partial-key";
    const spent = await spendCredits(accountId, "saude", 3, key, REAL);
    assert.ok(spent.ok);
    await refundCharge(accountId, "saude", 1, `reembolso:${key}`);
    assert.deepEqual(await spendCredits(accountId, "saude", 3, key, REAL), { ok: true, balance: 10 - spent.charged + 1, charged: 0 });
    await refundCharge(accountId, "saude", spent.charged - 1, `reembolso-gravar:${key}`);
    assert.equal(await balanceOf(accountId), 10);
    const retried = await spendCredits(accountId, "saude", 3, key, REAL);
    assert.ok(retried.ok);
    assert.equal(retried.charged, spent.charged);
  });
});
