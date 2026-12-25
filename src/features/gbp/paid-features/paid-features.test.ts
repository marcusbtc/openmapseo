import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { ChargeKind } from "@/features/gbp/charge-kinds";
import { balanceOf, payingAccount } from "@/features/gbp/test-ledger";

import { whileProvidersAreDown, whileTheFirstAnswerIsLate, type Ask, type PaidFeature } from "./world";

const { runsOpenedBefore } = await import("@/features/gbp/open-runs");
const { LONG_READINGS, READINGS } = await import("./readings");
const { WRITING } = await import("./writing");

type PaidInTheSameTransaction = "conectar" | "protection";
type PaidByAJobThatRetries = "review-auto";
type Tested = Exclude<ChargeKind, PaidInTheSameTransaction | PaidByAJobThatRetries>;

const LATER = new Date("2100-01-01T00:00:00Z");
const FEATURES: Record<Tested, PaidFeature> = { ...READINGS, ...WRITING };

const delivers = (ask: Ask) => ask().catch(() => false);

async function customerOf(feature: PaidFeature, key: string) {
  const business = await payingAccount();
  const ask = await feature.ready(business, key);
  const before = await balanceOf(business.accountId);
  return {
    ask,
    spent: async () => before - (await balanceOf(business.accountId)),
    openRuns: async () => (await runsOpenedBefore(LATER)).filter((run) => run.accountId === business.accountId).map((run) => run.key),
  };
}

for (const [name, feature] of Object.entries<PaidFeature>({ ...FEATURES, ...LONG_READINGS })) {
  const { price, saves } = feature;

  describe(`the credits of ${name}`, () => {
    it("are spent once for one key, also when it comes back while the provider is down", async () => {
      const { ask, spent, openRuns } = await customerOf(feature, "one-key-0001");
      assert.ok(price > 0);
      assert.equal(await delivers(ask), true);
      assert.equal(await spent(), price);
      await whileProvidersAreDown(() => delivers(ask));
      assert.equal(await spent(), price);
      await delivers(ask);
      assert.equal(await spent(), price);
      assert.deepEqual(await openRuns(), []);
    });

    it("are spent once when the same key comes twice at once", async () => {
      const { ask, spent, openRuns } = await customerOf(feature, "twice-key-01");
      const answers = await whileTheFirstAnswerIsLate(() => Promise.all([delivers(ask), delivers(ask)]));
      assert.ok(answers.includes(true));
      assert.equal(await spent(), price);
      assert.deepEqual(await openRuns(), []);
    });

    it("come back when the provider is down, and the key can be sent again", async () => {
      const { ask, spent, openRuns } = await customerOf(feature, "down-key-001");
      assert.equal(await whileProvidersAreDown(() => delivers(ask)), false);
      assert.equal(await spent(), 0);
      const delivered = await delivers(ask);
      assert.equal(await spent(), delivered ? price : 0);
      assert.deepEqual(await openRuns(), []);
    });

    for (const save of saves) {
      it(`come back when ${save.name} refuses the result, and the key can be sent again`, async () => {
        const { ask, spent, openRuns } = await customerOf(feature, "save-key-001");
        assert.equal(await save.refuses(() => delivers(ask)), false);
        assert.equal(await spent(), 0);
        const delivered = await delivers(ask);
        assert.equal(await spent(), delivered ? price : 0);
        assert.deepEqual(await openRuns(), []);
      });
    }
  });
}
