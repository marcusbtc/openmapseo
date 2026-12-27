import assert from "node:assert/strict";
import { describe, it } from "node:test";

import * as fc from "fast-check";

import { balanceOf, db, movementsOf, payingAccount } from "@/platform/credits/test-ledger";

const { chargedWork } = await import("./charged-work");
const { creditCharge } = await import("./credit-charge");
const { INTERRUPTED_AFTER_MS, refundInterruptedCharges } = await import("./interrupted-charges");
const { quote } = await import("./prices");

const PRICE = quote("saude");
const REFERENCES = ["saude:p1:key-00001", "saude:p1:key-00002"] as const;
const OUTCOMES = ["stored", "stored after giving a part back", "failed", "failed after giving a part back", "threw", "died"] as const;

type Reference = (typeof REFERENCES)[number];
type Outcome = (typeof OUTCOMES)[number];
type Step = { ask: Reference; outcome: Outcome } | { sweep: true };

const step: fc.Arbitrary<Step> = fc.oneof(
  { arbitrary: fc.record({ ask: fc.constantFrom(...REFERENCES), outcome: fc.constantFrom(...OUTCOMES) }), weight: 4 },
  { arbitrary: fc.constant<Step>({ sweep: true }), weight: 1 },
);

const refused = () => ({ ok: false as const });

async function ask(accountId: string, reference: Reference, outcome: Outcome): Promise<void> {
  const charge = creditCharge({ accountId, item: "saude", reference, source: "real" });
  if (outcome === "died") {
    await charge.book();
    return;
  }
  const work = chargedWork(charge, refused, async (paid) => {
    if (outcome.endsWith("part back")) await paid.giveBack(1);
    if (outcome === "threw") throw new Error("the provider hung up");
    if (outcome.startsWith("failed")) return { ok: false };
    await db.healthReading.create({ data: { accountId, profileId: "p1", reference, score: 80, missing: 1, partial: 0, profileJson: "{}" } });
    return { ok: true };
  });
  await work.catch((error: Error) => assert.equal(error.message, "the provider hung up"));
}

async function sweepLater(accountId: string): Promise<void> {
  const longAgo = new Date(Date.now() - INTERRUPTED_AFTER_MS - 60_000);
  await db.creditMovement.updateMany({ where: { accountId, type: "gasto" }, data: { createdAt: longAgo } });
  await db.apiIdempotency.updateMany({ where: { accountId }, data: { createdAt: longAgo } });
  await refundInterruptedCharges();
}

type Kept = { credits: number; stored: boolean };

function afterAsk(kept: Map<Reference, Kept>, balance: number, reference: Reference, outcome: Outcome): void {
  if (kept.has(reference) || balance < PRICE || outcome.startsWith("failed") || outcome === "threw") return;
  kept.set(reference, { credits: outcome === "stored after giving a part back" ? PRICE - 1 : PRICE, stored: outcome !== "died" });
}

const LOST_RUN: Step[] = [{ ask: REFERENCES[0], outcome: "died" }, { sweep: true }];
const PAID_AGAIN: Step[] = [{ ask: REFERENCES[0], outcome: "failed" }, { ask: REFERENCES[0], outcome: "stored" }];
const THREW: Step[] = [{ ask: REFERENCES[0], outcome: "threw" }];

describe("credits of paid work, whatever happens to it and however often it is asked for", () => {
  it("are kept for stored results only, once for each, and every other credit is back", () =>
    fc.assert(
      fc.property(fc.integer({ min: 0, max: PRICE * 3 }), fc.array(step, { minLength: 1, maxLength: 8 }), async (start, steps) => {
        const { accountId } = await payingAccount(start);
        const kept = new Map<Reference, Kept>();
        const expected = () => start - [...kept.values()].reduce((sum, { credits }) => sum + credits, 0);
        for (const next of steps) {
          if ("sweep" in next) {
            await sweepLater(accountId);
            for (const [reference, { stored }] of kept) if (!stored) kept.delete(reference);
          } else {
            await ask(accountId, next.ask, next.outcome);
            afterAsk(kept, expected(), next.ask, next.outcome);
          }
          const balance = await balanceOf(accountId);
          assert.equal(balance, expected());
          assert.equal((await movementsOf(accountId)).reduce((sum, { credits }) => sum + credits, start), balance);
        }
        await db.account.delete({ where: { id: accountId } });
      }),
      { examples: [[PRICE * 2, LOST_RUN], [PRICE * 2, PAID_AGAIN], [PRICE * 2, THREW]] },
    ));
});
