import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { balanceOf, db, movementsOf, payingAccount, START_BALANCE, whileTableRefuses } from "@/features/gbp/test-ledger";

const { chargedWork } = await import("./charged-work");
const { creditCharge, repeatableCharge } = await import("./credit-charge");
const { runsOpenedBefore } = await import("./open-runs");
const { quote } = await import("./prices");

type Paid = import("./charged-work").Paid;
type Work<T> = (paid: Paid) => Promise<T>;

const PRICE = quote("postImage");
const LATER = new Date("2100-01-01T00:00:00Z");

const image = (accountId: string, key: string) => ({ accountId, item: "postImage", reference: `post-image:${key}`, source: "real" }) as const;
const paidImage = <T extends { ok: boolean }>(accountId: string, key: string, work: Work<T>) => chargedWork(creditCharge(image(accountId, key)), (refusal) => refusal, work);
const repeatableImage = <T extends { ok: boolean }>(accountId: string, key: string, work: Work<T>) => chargedWork(repeatableCharge(image(accountId, key)), (refusal) => refusal, work);
const openRuns = async (accountId: string) => (await runsOpenedBefore(LATER)).filter((run) => run.accountId === accountId).map((run) => run.reference);
const referencesOf = async (accountId: string) => (await movementsOf(accountId)).map((movement) => movement.reference);

function gate() {
  let open = () => {};
  const passed = new Promise<void>((resolve) => (open = resolve));
  return { passed, open };
}

describe("work paid with credits", () => {
  it("keeps the charge of delivered work, and answers a repeat of its key without working again", async () => {
    const { accountId } = await payingAccount();
    let works = 0;
    const run = () => paidImage(accountId, "delivered", async ({ charged }) => ({ ok: true as const, charged, turn: ++works }));
    assert.deepEqual(await run(), { ok: true, charged: PRICE, turn: 1 });
    assert.deepEqual(await run(), { ok: false, code: "repeat" });
    assert.deepEqual([works, await balanceOf(accountId)], [1, START_BALANCE - PRICE]);
    assert.deepEqual(await openRuns(accountId), []);
  });

  it("gives the credits back when the work reports a failure, and charges the next try of the key", async () => {
    const { accountId } = await payingAccount();
    assert.deepEqual(await paidImage(accountId, "failed", async () => ({ ok: false as const, code: "blocked" })), { ok: false, code: "blocked" });
    assert.equal(await balanceOf(accountId), START_BALANCE);
    assert.ok((await paidImage(accountId, "failed", async () => ({ ok: true as const }))).ok);
    assert.equal(await balanceOf(accountId), START_BALANCE - PRICE);
    assert.deepEqual(await referencesOf(accountId), ["post-image:failed", "reembolso:post-image:failed", "post-image:failed#2"]);
    assert.deepEqual(await openRuns(accountId), []);
  });

  it("gives the credits back when the work throws, and passes the error on", async () => {
    const { accountId } = await payingAccount();
    const full = () => Promise.reject(new Error("the calendar is full"));
    await assert.rejects(paidImage(accountId, "thrown", full), /the calendar is full/);
    assert.equal(await balanceOf(accountId), START_BALANCE);
    assert.deepEqual(await openRuns(accountId), []);
  });

  it("does not start without enough credits", async () => {
    const { accountId } = await payingAccount(PRICE - 1);
    let works = 0;
    const refused = await paidImage(accountId, "poor", async () => ({ ok: true as const, turn: ++works }));
    assert.deepEqual([refused, works], [{ ok: false, code: "balance", balance: PRICE - 1 }, 0]);
  });

  it("is not charged for sample data", async () => {
    const { accountId } = await payingAccount();
    // @ts-expect-error
    const sample = creditCharge({ ...image(accountId, "sample"), source: "exemplo" });
    await assert.rejects(chargedWork(sample, (refusal) => refusal, async () => ({ ok: true as const })), TypeError);
    assert.deepEqual([await balanceOf(accountId), await movementsOf(accountId)], [START_BALANCE, []]);
  });

  it("keeps an open run from the charge to the end of the work", async () => {
    const { accountId } = await payingAccount();
    const during = await paidImage(accountId, "watched", async () => ({ ok: true as const, runs: await openRuns(accountId) }));
    assert.deepEqual(during, { ok: true, runs: ["post-image:watched"] });
    assert.deepEqual(await openRuns(accountId), []);
  });
});

describe("two requests with the same reference at once", () => {
  it("charge once, and the one that was not charged gives nothing back when it fails", async () => {
    const { accountId } = await payingAccount();
    const second = gate();
    const charged = gate();
    const first = repeatableImage(accountId, "twins", async (paid) => {
      charged.open();
      await second.passed;
      return { ok: true as const, charged: paid.charged };
    });
    await charged.passed;
    assert.deepEqual(await repeatableImage(accountId, "twins", async (paid) => ({ ok: false as const, charged: paid.charged })), { ok: false, charged: 0 });
    assert.equal(await balanceOf(accountId), START_BALANCE - PRICE);
    assert.deepEqual(await openRuns(accountId), ["post-image:twins"]);
    second.open();
    assert.deepEqual(await first, { ok: true, charged: PRICE });
    assert.equal(await balanceOf(accountId), START_BALANCE - PRICE);
    assert.deepEqual(await openRuns(accountId), []);
  });

  it("charge once when all start together", async () => {
    const { accountId } = await payingAccount();
    const answers = await Promise.all(Array.from({ length: 5 }, () => paidImage(accountId, "crowd", async () => ({ ok: true as const }))));
    assert.equal(answers.filter((answer) => answer.ok).length, 1);
    assert.equal(await balanceOf(accountId), START_BALANCE - PRICE);
  });

  it("close the run of a request that never ended when a free repeat of its key delivers", async () => {
    const { accountId } = await payingAccount();
    assert.deepEqual(await repeatableCharge(image(accountId, "crashed")).book(), { ok: true, charged: PRICE });
    assert.deepEqual(await openRuns(accountId), ["post-image:crashed"]);
    assert.deepEqual(await repeatableImage(accountId, "crashed", async ({ charged }) => ({ ok: true as const, charged })), { ok: true, charged: 0 });
    assert.deepEqual([await openRuns(accountId), await balanceOf(accountId)], [[], START_BALANCE - PRICE]);
  });
});

describe("a charge that is only partly delivered", () => {
  it("gives back the part that failed, then the rest when the work fails later, and never more than it took", async () => {
    const { accountId } = await payingAccount();
    const outcome = await paidImage(accountId, "partial", async ({ charged, giveBack }) => {
      await giveBack(4);
      return { ok: false as const, charged };
    });
    assert.deepEqual(outcome, { ok: false, charged: PRICE });
    assert.deepEqual(await movementsOf(accountId), [
      { reference: "post-image:partial", credits: -PRICE },
      { reference: "reembolso:post-image:partial", credits: 4 },
      { reference: "reembolso-gravar:post-image:partial", credits: PRICE - 4 },
    ]);
    await paidImage(accountId, "greedy", async ({ charged, giveBack }) => (await giveBack(charged * 3), { ok: true as const }));
    assert.equal(await balanceOf(accountId), START_BALANCE);
  });

  it("keeps what was settled, even when a later step fails", async () => {
    const { accountId } = await payingAccount();
    const run = paidImage(accountId, "settled", async ({ settle }) => {
      await settle();
      assert.deepEqual(await openRuns(accountId), []);
      throw new Error("a later step");
    });
    await assert.rejects(run, /a later step/);
    assert.equal(await balanceOf(accountId), START_BALANCE - PRICE);
  });

  it("uses the reason the caller asks for", async () => {
    const { accountId } = await payingAccount();
    await paidImage(accountId, "reason", async ({ charged, giveBack }) => (await giveBack(charged, "reembolso-saldo"), { ok: false as const }));
    assert.deepEqual(await referencesOf(accountId), ["post-image:reason", "reembolso-saldo:post-image:reason"]);
  });
});

describe("a database that stops answering", () => {
  it("leaves the run open when the refund cannot be written, and still tells the caller what happened", async () => {
    const { accountId } = await payingAccount();
    const failure = await paidImage(accountId, "no-refund", async () => {
      await db.$executeRawUnsafe("CREATE TRIGGER no_refund BEFORE INSERT ON movimentos_credito WHEN NEW.tipo = 'reembolso' BEGIN SELECT RAISE(ABORT, 'the disk is full'); END");
      return { ok: false as const, code: "blocked" };
    }).finally(() => db.$executeRawUnsafe("DROP TRIGGER no_refund"));
    assert.deepEqual(failure, { ok: false, code: "blocked" });
    assert.deepEqual([await balanceOf(accountId), await openRuns(accountId)], [START_BALANCE - PRICE, ["post-image:no-refund"]]);
  });

  it("charges nothing when the run cannot be opened", async () => {
    const { accountId } = await payingAccount();
    await assert.rejects(whileTableRefuses("api_idempotency", () => paidImage(accountId, "no-run", async () => ({ ok: true as const }))));
    assert.equal(await balanceOf(accountId), START_BALANCE);
  });
});
