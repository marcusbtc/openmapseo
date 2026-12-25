import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import type { ChargeReference } from "@/features/gbp/charge-kinds";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "interrupted-charges-"));
process.env.DATABASE_URL = `file:${path.join(directory, "ledger.db")}`;
delete process.env.BILLING;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });

const { db } = await import("@/platform/db/db");
const { bookCharge, refundCharge } = await import("./record");
const { quote } = await import("./prices");
const { INTERRUPTED_AFTER_MS, LOOK_BACK_MS, refundInterruptedCharges } = await import("./interrupted-charges");

const NOW = new Date("2027-01-10T12:00:00Z");
const START = 100;
const PRICE = quote("saude");
let serial = 0;

async function account() {
  serial += 1;
  const created = await db.account.create({ data: { name: `Interrupted ${serial}` } });
  await db.creditBalance.create({ data: { accountId: created.id, balance: START } });
  return created.id;
}

const balanceOf = async (accountId: string) => (await db.creditBalance.findUniqueOrThrow({ where: { accountId } })).balance;

async function charge(accountId: string, reference: ChargeReference, ageMs = INTERRUPTED_AFTER_MS + 60_000) {
  const spent = await bookCharge(accountId, "saude", PRICE, reference);
  assert.ok(spent.ok && spent.charged > 0, reference);
  await db.creditMovement.updateMany({ where: { accountId, reference: { startsWith: reference }, type: "gasto" }, data: { createdAt: new Date(NOW.getTime() - ageMs) } });
  return spent.charged;
}

beforeEach(() => db.account.deleteMany());

after(async () => {
  await db.$disconnect();
  rmSync(directory, { recursive: true, force: true });
});

describe("credits of a read that the server never finished", () => {
  it("returns them once for every kind of read that is charged before the lookup", async () => {
    const accountId = await account();
    const references = ["grade:p1:key-00001", "saude:p1:key-00001", "citacoes:p1:key-00001", "dominio:key-00001:visao", "dominio:key-00001:backlinks", "posicao:p1:key-00001", "visao-ia:p1:key-00001", "visao-ia:p1:key-00001:visaoIaChatGpt"] as const;
    let spent = 0;
    for (const reference of references) spent += await charge(accountId, reference);
    assert.equal(await balanceOf(accountId), START - spent);
    assert.deepEqual(await refundInterruptedCharges(NOW), { charges: references.length, credits: spent });
    assert.equal(await balanceOf(accountId), START);
    assert.deepEqual(await refundInterruptedCharges(NOW), { charges: 0, credits: 0 });
    assert.equal(await balanceOf(accountId), START);
  });

  it("keeps the charge of a read that stored its result", async () => {
    const accountId = await account();
    const spent = await charge(accountId, "posicao:p1:key-00001") + await charge(accountId, "dominio:key-00001:visao") + await charge(accountId, "saude:p1:key-00001");
    await db.organicRank.create({ data: { accountId, profileId: "p1", round: "p1:key-00001", keyword: "dentist", country: "BR", device: "mobile", domain: "example.test", status: "ok" } });
    await db.domainAnalysis.create({ data: { accountId, reference: "dominio:key-00001", domain: "example.test", country: "BR" } });
    await db.healthReading.create({ data: { accountId, profileId: "p1", reference: "saude:p1:key-00001", score: 80, missing: 1, partial: 0, profileJson: "{}" } });
    assert.deepEqual(await refundInterruptedCharges(NOW), { charges: 0, credits: 0 });
    assert.equal(await balanceOf(accountId), START - spent);
  });

  it("leaves a read that may still be running and a charge older than the look-back alone", async () => {
    const accountId = await account();
    await charge(accountId, "grade:p1:key-running", INTERRUPTED_AFTER_MS - 60_000);
    await charge(accountId, "grade:p1:key-ancient", LOOK_BACK_MS + 60_000);
    assert.deepEqual(await refundInterruptedCharges(NOW), { charges: 0, credits: 0 });
  });

  it("does not return credits twice when the read already gave them back", async () => {
    const accountId = await account();
    for (const reason of ["reembolso", "reembolso-gravar"]) {
      const reference = `grade:p1:${reason}` as const;
      await refundCharge(accountId, "saude", await charge(accountId, reference), `${reason}:${reference}`);
    }
    assert.deepEqual(await refundInterruptedCharges(NOW), { charges: 0, credits: 0 });
    assert.equal(await balanceOf(accountId), START);
  });

  it("returns only the interrupted retry of a key, and waits when that retry is recent", async () => {
    const accountId = await account();
    const reference = "grade:p1:key-retried";
    const spent = await charge(accountId, reference);
    await refundCharge(accountId, "saude", spent, `reembolso:${reference}`);
    const retried = await bookCharge(accountId, "saude", PRICE, reference);
    assert.ok(retried.ok && retried.charged === spent);
    await db.creditMovement.updateMany({ where: { accountId, reference: `${reference}#2` }, data: { createdAt: new Date(NOW.getTime() - 60_000) } });
    assert.deepEqual(await refundInterruptedCharges(NOW), { charges: 0, credits: 0 });
    await db.creditMovement.updateMany({ where: { accountId, reference: `${reference}#2` }, data: { createdAt: new Date(NOW.getTime() - INTERRUPTED_AFTER_MS - 1) } });
    assert.deepEqual(await refundInterruptedCharges(NOW), { charges: 1, credits: spent });
    assert.equal(await balanceOf(accountId), START);
  });

  it("does not touch charges of features that store no result to compare with", async () => {
    const accountId = await account();
    await charge(accountId, "motor:avaliacoes:key-00001");
    assert.deepEqual(await refundInterruptedCharges(NOW), { charges: 0, credits: 0 });
  });
});
