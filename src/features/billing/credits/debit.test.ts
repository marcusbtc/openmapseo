import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { leadsSearchCost, INITIAL_BALANCE, debitSearch } from "./debit";

describe("leads search debit", () => {
  it("charges 25 starting from 350", () => {
    assert.equal(leadsSearchCost(), 25);
    assert.equal(INITIAL_BALANCE, 350);
    assert.deepEqual(debitSearch(350, false), { ok: true, saldo: 325, custo: 25, repetido: false });
    assert.deepEqual(debitSearch(25, false), { ok: true, saldo: 0, custo: 25, repetido: false });
  });

  it("does not touch the balance when credit is short or the key was already charged", () => {
    assert.deepEqual(debitSearch(24, false), { ok: false, erro: "saldo_insuficiente", saldo: 24, custo: 25 });
    assert.deepEqual(debitSearch(0, true), { ok: true, saldo: 0, custo: 0, repetido: true });
    assert.deepEqual(debitSearch(40, true), { ok: true, saldo: 40, custo: 0, repetido: true });
  });
});
