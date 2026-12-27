import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import { RECOVERY, type ChargeKind } from "@/features/gbp/charge-kinds";
import { balanceOf, db, payingAccount, whileRefundsAreRefused } from "@/platform/credits/test-ledger";

import { serverStopsDuring, whileProvidersAreDown, whileTheFirstAnswerIsLate, type Ask, type PaidFeature } from "./world";

const { refundInterruptedCharges } = await import("@/features/gbp/interrupted-charges");
const { runsOpenedBefore } = await import("@/features/gbp/open-runs");
const { LONG_READINGS, READINGS } = await import("./readings");
const { WRITING } = await import("./writing");

type PaidInTheSameTransaction = "conectar" | "protection";
type PaidByAJobThatRetries = "review-auto";
type Tested = Exclude<ChargeKind, PaidInTheSameTransaction | PaidByAJobThatRetries>;

const LATER = new Date("2100-01-01T00:00:00Z");
const HOUR_MS = 3_600_000;
const FEATURES: Record<Tested, PaidFeature> = { ...READINGS, ...WRITING };

const delivers = (ask: Ask) => ask().catch(() => false);
const theJobRunsIn = (hours: number) => refundInterruptedCharges(new Date(Date.now() + hours * HOUR_MS));
const nobodyCanTell = (name: string) => RECOVERY[name as ChargeKind] === "unknowable";

async function customerOf(feature: PaidFeature, key: string) {
  const business = await payingAccount();
  const ask = await feature.ready(business, key);
  const before = await balanceOf(business.accountId);
  return {
    ask,
    spent: async () => before - (await balanceOf(business.accountId)),
    openRuns: async () => (await runsOpenedBefore(LATER)).filter((run) => run.accountId === business.accountId).map((run) => run.reference),
  };
}

afterEach(() => db.account.deleteMany());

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

    it("stay spent when the hourly job finds them after the delivery", async () => {
      const { ask, spent } = await customerOf(feature, "kept-key-001");
      assert.equal(await delivers(ask), true);
      assert.deepEqual(await theJobRunsIn(5), { charges: 0, credits: 0 });
      assert.equal(await spent(), price);
    });

    it(`${nobodyCanTell(name) ? "stay spent" : "come back"} when the server stops while it waits for the provider`, async () => {
      const { ask, spent, openRuns } = await customerOf(feature, "stop-key-001");
      assert.equal(await serverStopsDuring(() => delivers(ask)), true);
      assert.deepEqual(await theJobRunsIn(0), { charges: 0, credits: 0 });
      await theJobRunsIn(5);
      assert.equal(await spent(), nobodyCanTell(name) ? price : 0);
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

      it(`come back with the hourly job when ${save.name} and the refund are both refused, and the key can be sent again`, async () => {
        const { ask, spent, openRuns } = await customerOf(feature, "disk-key-001");
        assert.equal(await save.refuses(() => whileRefundsAreRefused(() => delivers(ask))), false);
        await theJobRunsIn(5);
        assert.equal(await spent(), 0);
        const delivered = await delivers(ask);
        assert.equal(await spent(), delivered ? price : 0);
        assert.deepEqual(await openRuns(), []);
      });
    }
  });
}
