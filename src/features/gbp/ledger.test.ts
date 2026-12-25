import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { chargeState, decideSpend, decideTopUp, refundTarget } from "./ledger";

describe("credits", () => {
  it("allows connecting with a zero balance because the item costs zero", () => {
    const d = decideSpend({ balance: 0, referenceExists: false, credits: 0 });
    assert.equal(d.kind, "lancar");
    if (d.kind === "lancar") assert.equal(d.balanceAfter, 0);
  });

  it("rejects a spend larger than the balance", () => {
    const d = decideSpend({ balance: 4, referenceExists: false, credits: 5 });
    assert.deepEqual(d, { kind: "insuficiente", balance: 4, requested: 5 });
  });

  it("refuses a paid spend while a payment dispute holds the account, but not a free one or a repeat", () => {
    assert.deepEqual(decideSpend({ balance: 100, referenceExists: false, credits: 5, held: true }), { kind: "insuficiente", balance: 100, requested: 5 });
    assert.equal(decideSpend({ balance: 100, referenceExists: false, credits: 0, held: true }).kind, "lancar");
    assert.equal(decideSpend({ balance: 100, referenceExists: true, credits: 5, held: true }).kind, "ja_lancado");
  });

  it("does not deduct again when the reference already exists", () => {
    const d = decideSpend({ balance: 10, referenceExists: true, credits: 5 });
    assert.deepEqual(d, { kind: "ja_lancado", balance: 10 });
  });

  it("confirms the top-up once and the second call does not add again", () => {
    const first = decideTopUp({ exists: true, confirmed: false, balance: 0, credits: 350 });
    assert.deepEqual(first, { kind: "confirmar", balanceAfter: 350, credits: 350 });
    const second = decideTopUp({ exists: true, confirmed: true, balance: 350, credits: 350 });
    assert.deepEqual(second, { kind: "ja_confirmada", balance: 350 });
  });
});

describe("charge attempts", () => {
  const key = "grade:p1:key-0001";
  const debit = (reference: string, credits = 3) => ({ reference, credits: -credits });
  const refund = (reference: string, credits = 3) => ({ reference, credits });

  it("charges a key with no movement under the key itself", () => {
    assert.deepEqual(chargeState(key, []), { open: false, left: 0, latest: key, next: key });
  });

  it("holds a key while its charge has not been refunded in full", () => {
    assert.equal(chargeState(key, [debit(key)]).open, true);
    assert.equal(chargeState(key, [debit(key), refund(`reembolso:${key}`, 1)]).open, true);
  });

  it("knows how much of a charge was not given back", () => {
    assert.equal(chargeState(key, [debit(key)]).left, 3);
    assert.equal(chargeState(key, [debit(key), refund(`reembolso:${key}`, 1)]).left, 2);
    assert.equal(chargeState(key, [debit(key), refund(`reembolso:${key}`, 1), refund(`reembolso-gravar:${key}`, 2)]).left, 0);
    assert.equal(chargeState(key, [debit(key), refund(`reembolso:${key}`), debit(`${key}#2`, 5)]).left, 5);
  });

  it("frees a key once its charge was refunded in full, under any refund reason, and numbers the next attempt", () => {
    assert.deepEqual(chargeState(key, [debit(key), refund(`reembolso:${key}`)]), { open: false, left: 0, latest: key, next: `${key}#2` });
    assert.deepEqual(chargeState(key, [debit(key), refund(`reembolso:${key}`, 1), refund(`reembolso-gravar:${key}`, 2)]).next, `${key}#2`);
    assert.deepEqual(chargeState(key, [debit(key), refund(`reembolso-saldo:${key}`)]).next, `${key}#2`);
  });

  it("follows the latest attempt", () => {
    const second = [debit(key), refund(`reembolso:${key}`), debit(`${key}#2`)];
    assert.deepEqual(chargeState(key, second), { open: true, left: 3, latest: `${key}#2`, next: `${key}#2` });
    assert.deepEqual(chargeState(key, [...second, refund(`reembolso:${key}#2`)]), { open: false, left: 0, latest: `${key}#2`, next: `${key}#3` });
  });

  it("ignores movements of other keys", () => {
    const others = [debit(`${key}x`), debit(`${key}#1`), debit(`${key}#2b`), refund(`ajuste:${key}`), refund(`reembolso:${key}x`)];
    assert.deepEqual(chargeState(key, others), { open: false, left: 0, latest: key, next: key });
  });

  it("reads the charge a refund reference points to, and refuses an unknown reason", () => {
    assert.deepEqual(refundTarget(`reembolso:${key}`), { reason: "reembolso", charge: key });
    assert.deepEqual(refundTarget(`reembolso-gravar:${key}`), { reason: "reembolso-gravar", charge: key });
    assert.deepEqual(refundTarget(`reembolso-saldo:${key}`), { reason: "reembolso-saldo", charge: key });
    assert.throws(() => refundTarget(`${key}:refund`), TypeError);
  });
});
