import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { decideSpend, decideTopUp } from "./ledger";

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
