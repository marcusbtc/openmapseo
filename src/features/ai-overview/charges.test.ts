import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { chargedGroups, type Debit } from "./charges";
import { priceGroups } from "./price-groups";

const GROUPS = priceGroups(2, ["google", "claude", "perplexity"]);
const REFERENCE = "visao-ia:p1:key-00001";

function money(third: Awaited<ReturnType<Debit>> | Error) {
  const refunds: Array<[string, number]> = [];
  const booked: string[] = [];
  const debit: Debit = async (_account, _item, quantity, reference) => {
    booked.push(reference);
    if (booked.length < 3) return { ok: true, charged: quantity };
    if (third instanceof Error) throw third;
    return third;
  };
  const refund = async (_account: string, credits: number, reference: string) => void refunds.push([reference, credits]);
  return { refunds, booked, deps: { debitar: debit, refund } };
}

const run = (deps: ReturnType<typeof money>["deps"], deliver = async () => ({ ok: true })) => chargedGroups({ accountId: "a1", groups: GROUPS, reference: REFERENCE }, deps, (balance) => ({ ok: false, balance }), deliver);

describe("charges of a check with several prices", () => {
  it("books one charge per price and keeps them when the work is delivered", async () => {
    const { deps, booked, refunds } = money({ ok: true, charged: 2 });
    assert.deepEqual(await run(deps), { ok: true });
    assert.deepEqual(booked, [REFERENCE, `${REFERENCE}:aiAnswerClaude`, `${REFERENCE}:aiAnswerPerplexity`]);
    assert.deepEqual(refunds, []);
  });

  it("gives the earlier charges back, and does no work, when the balance ends at a later one", async () => {
    const { deps, refunds } = money({ ok: false, balance: 1 });
    assert.deepEqual(await run(deps, async () => assert.fail("no work without all the charges")), { ok: false, balance: 1 });
    assert.deepEqual(refunds, [
      [`reembolso-saldo:${REFERENCE}`, 2],
      [`reembolso-saldo:${REFERENCE}:aiAnswerClaude`, 2],
    ]);
  });

  it("gives the earlier charges back when a later one cannot be booked", async () => {
    const { deps, refunds } = money(new Error("the database is busy"));
    await assert.rejects(run(deps), /the database is busy/);
    assert.deepEqual(refunds.map(([, credits]) => credits), [2, 2]);
  });
});
