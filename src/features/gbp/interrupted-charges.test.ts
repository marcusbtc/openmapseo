import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import type { ChargeReference, StoredKind } from "@/features/gbp/charge-kinds";
import { balanceOf, db, movementsOf, payingAccount, whileTableRefuses } from "@/platform/credits/test-ledger";

const { bookCharge, refundCharge } = await import("./record");
const { quote } = await import("./prices");
const { runsOpenedBefore } = await import("./open-runs");
const { INTERRUPTED_AFTER_MS, LOOK_BACK_MS, refundInterruptedCharges } = await import("./interrupted-charges");
const { TASK_TIMEOUT_MS } = await import("@/features/engines/flow");
const { replaceJobReporter } = await import("@/platform/observability/jobs");

const NOW = new Date("2027-01-10T12:00:00Z");
const START = 100;
const PRICE = quote("saude");
const NOTHING = { charges: 0, credits: 0 };
const agoFrom = (ms: number) => new Date(NOW.getTime() - ms);

const account = async () => (await payingAccount(START)).accountId;

async function charge(accountId: string, reference: ChargeReference, ageMs = INTERRUPTED_AFTER_MS + 60_000) {
  const spent = await bookCharge(accountId, "saude", PRICE, reference, { source: "real" });
  assert.ok(spent.ok && spent.charged > 0, reference);
  await db.creditMovement.updateMany({ where: { accountId, reference: { startsWith: reference }, type: "gasto" }, data: { createdAt: agoFrom(ageMs) } });
  await db.apiIdempotency.updateMany({ where: { accountId, key: reference }, data: { createdAt: agoFrom(ageMs) } });
  return spent.charged;
}

const openRuns = async () => (await runsOpenedBefore(new Date("2100-01-01T00:00:00Z"))).map((run) => run.reference);

const domainRow = (accountId: string, parts: { overviewJson?: string; backlinksJson?: string }) =>
  db.domainAnalysis.create({ data: { accountId, reference: "dominio:key-00001", domain: "example.test", country: "BR", ...parts } });

const rankRow = (accountId: string, status: string) =>
  db.organicRank.create({ data: { accountId, profileId: "p1", round: "p1:key-00001", keyword: "dentist", country: "BR", device: "mobile", domain: "example.test", status } });

const aiCheckRow = (accountId: string, status: string) =>
  db.aiOverviewCheck.create({ data: { accountId, profileId: "p1", round: "p1:key-00001", query: "best dentist", engine: "google", country: "BR", status } });

const engineRow = (accountId: string, status: string, taskJson: string | null = null, ageMs = INTERRUPTED_AFTER_MS + 60_000) =>
  db.engineAnalysis.create({ data: { accountId, engine: "avaliacoes", key: "key-00001", status, taskJson, targetKey: "place", targetJson: "{}", credits: PRICE, createdAt: agoFrom(ageMs) } });

const sentimentRow = (accountId: string, status: string) =>
  db.reviewSentiment.create({ data: { accountId, profileId: "p1", subject: "competitor", name: "Rival", reference: "sentiment:key-00001", status, taskId: "task-1", credits: PRICE } });

type Stored = { references: ChargeReference[]; store: (accountId: string) => Promise<unknown> };

const STORED: Record<StoredKind, Stored> = {
  grade: {
    references: ["grade:p1:key-00001"],
    store: (accountId) => db.gridReading.create({ data: { accountId, profileId: "p1", reference: "grade:p1:key-00001", keyword: "dentist", size: 3, source: "real", pointsJson: "[]", average: 1, nearAverage: 1, inTop3: 9, inTop20: 9, total: 9 } }),
  },
  saude: {
    references: ["saude:p1:key-00001"],
    store: (accountId) => db.healthReading.create({ data: { accountId, profileId: "p1", reference: "saude:p1:key-00001", score: 80, missing: 1, partial: 0, profileJson: "{}" } }),
  },
  citacoes: {
    references: ["citacoes:p1:key-00001"],
    store: (accountId) => db.citationCheck.create({ data: { accountId, profileId: "p1", reference: "citacoes:p1:key-00001", found: 3, mismatched: 0, resultJson: "{}" } }),
  },
  dominio: {
    references: ["dominio:key-00001:visao", "dominio:key-00001:backlinks"],
    store: (accountId) => domainRow(accountId, { overviewJson: "{}", backlinksJson: "{}" }),
  },
  questions: {
    references: ["questions:key-00001"],
    store: (accountId) => db.questionSearch.create({ data: { accountId, reference: "questions:key-00001", subject: "bread", subjectKey: "bread", country: "US", readingJson: "{}" } }),
  },
  posicao: {
    references: ["posicao:p1:key-00001"],
    store: (accountId) => rankRow(accountId, "ok"),
  },
  "visao-ia": {
    references: ["visao-ia:p1:key-00001", "visao-ia:p1:key-00001:aiAnswerClaude"],
    store: (accountId) => aiCheckRow(accountId, "ok"),
  },
  "ai-grid": {
    references: ["ai-grid:p1:key-00001", "ai-grid:p1:key-00001:aiAnswerClaude"],
    store: (accountId) =>
      db.aiGridRun.create({ data: { accountId, profileId: "p1", reference: "ai-grid:p1:key-00001", prompt: "best dentist", enginesJson: "[]", country: "BR", size: 3, spacingMeters: 500, centerLatitude: 0, centerLongitude: 0, cellsJson: "[]", answers: 9, failed: 0, mentioned: 1, saiv: 11 } }),
  },
  concorrentes: {
    references: ["concorrentes:key-00001"],
    store: (accountId) => db.competitorReading.create({ data: { accountId, profileId: "p1", reference: "concorrentes:key-00001", term: "dentist", city: "Curitiba", dataJson: "{}" } }),
  },
  lacuna: {
    references: ["lacuna:key-00001"],
    store: (accountId) => db.keywordGapReading.create({ data: { accountId, profileId: "p1", reference: "lacuna:key-00001", competitorDomain: "rival.test", dataJson: "{}" } }),
  },
  motor: { references: ["motor:avaliacoes:key-00001"], store: (accountId) => engineRow(accountId, "pronta") },
  sentiment: { references: ["sentiment:key-00001"], store: (accountId) => sentimentRow(accountId, "ready") },
};

afterEach(() => db.account.deleteMany());

describe("credits of a read that the server never finished", () => {
  it("returns them once for every kind of read that stores its result", async () => {
    const accountId = await account();
    const references = Object.values(STORED).flatMap((kind) => kind.references);
    let spent = 0;
    for (const reference of references) spent += await charge(accountId, reference);
    assert.equal(await balanceOf(accountId), START - spent);
    assert.deepEqual(await refundInterruptedCharges(NOW), { charges: references.length, credits: spent });
    assert.equal(await balanceOf(accountId), START);
    assert.deepEqual(await refundInterruptedCharges(NOW), NOTHING);
    assert.equal(await balanceOf(accountId), START);
  });

  for (const [kind, { references, store }] of Object.entries(STORED)) {
    it(`keeps the charge of a ${kind} read that stored its result`, async () => {
      const accountId = await account();
      for (const reference of references) await charge(accountId, reference);
      await store(accountId);
      assert.deepEqual(await refundInterruptedCharges(NOW), NOTHING);
      assert.equal(await balanceOf(accountId), START - references.length * PRICE);
    });
  }

  it("does not take the result of another account for its own", async () => {
    const [stored, interrupted] = [await account(), await account()];
    await charge(stored, "concorrentes:key-00001");
    await STORED.concorrentes.store(stored);
    await charge(interrupted, "concorrentes:key-00001");
    assert.deepEqual(await refundInterruptedCharges(NOW), { charges: 1, credits: PRICE });
    assert.deepEqual([await balanceOf(stored), await balanceOf(interrupted)], [START - PRICE, START]);
  });

  it("leaves a read that may still be running and a charge older than the look-back alone", async () => {
    const accountId = await account();
    await charge(accountId, "grade:p1:key-running", INTERRUPTED_AFTER_MS - 60_000);
    await charge(accountId, "grade:p1:key-ancient", LOOK_BACK_MS + 60_000);
    assert.deepEqual(await refundInterruptedCharges(NOW), NOTHING);
  });

  it("does not return credits twice when the read already gave them back", async () => {
    const accountId = await account();
    for (const reason of ["reembolso", "reembolso-gravar"]) {
      const reference = `grade:p1:${reason}` as const;
      await refundCharge(accountId, "saude", await charge(accountId, reference), `${reason}:${reference}`);
    }
    assert.deepEqual(await refundInterruptedCharges(NOW), NOTHING);
    assert.equal(await balanceOf(accountId), START);
  });

  it("returns only the interrupted retry of a key, and waits when that retry is recent", async () => {
    const accountId = await account();
    const reference = "grade:p1:key-retried";
    const spent = await charge(accountId, reference);
    await refundCharge(accountId, "saude", spent, `reembolso:${reference}`);
    const retried = await bookCharge(accountId, "saude", PRICE, reference, { source: "real" });
    assert.ok(retried.ok && retried.charged === spent);
    await db.creditMovement.updateMany({ where: { accountId, reference: `${reference}#2` }, data: { createdAt: agoFrom(60_000) } });
    assert.deepEqual(await refundInterruptedCharges(NOW), NOTHING);
    await db.creditMovement.updateMany({ where: { accountId, reference: `${reference}#2` }, data: { createdAt: agoFrom(INTERRUPTED_AFTER_MS + 1) } });
    assert.deepEqual(await refundInterruptedCharges(NOW), { charges: 1, credits: spent });
    assert.equal(await balanceOf(accountId), START);
  });

  it("returns what is left of a charge that the read had given back in part", async () => {
    const accountId = await account();
    for (const [key, reason] of [["key-00001", "reembolso"], ["key-00002", "reembolso-gravar"]] as const) {
      await charge(accountId, `posicao:p1:${key}`);
      await refundCharge(accountId, "saude", 1, `${reason}:posicao:p1:${key}`);
    }
    assert.deepEqual(await refundInterruptedCharges(NOW), { charges: 2, credits: 2 * (PRICE - 1) });
    assert.deepEqual(await refundInterruptedCharges(NOW), NOTHING);
    assert.equal(await balanceOf(accountId), START);
    assert.deepEqual((await movementsOf(accountId)).filter((movement) => movement.credits === PRICE - 1).map((movement) => movement.reference), ["reembolso-gravar:posicao:p1:key-00001", "reembolso:posicao:p1:key-00002"]);
  });

  it("does not touch charges whose delivery nobody can prove, or that their own feature settles", async () => {
    const accountId = await account();
    for (const reference of ["alert-email:alert-1:1", "review-auto:review-1", "leads:key-00001", "business-search:key-00001", "pre-analise:rapida:place:key-00001", "protection:p1:2027-01", "conectar:place:1"] as const) await charge(accountId, reference);
    assert.deepEqual(await refundInterruptedCharges(NOW), NOTHING);
  });
});

describe("a read that stores its row before its result", () => {
  it("returns only the part of a domain analysis that was not stored", async () => {
    const accountId = await account();
    await charge(accountId, "dominio:key-00001:visao");
    await charge(accountId, "dominio:key-00001:backlinks");
    await domainRow(accountId, { overviewJson: "{}" });
    assert.deepEqual(await refundInterruptedCharges(NOW), { charges: 1, credits: PRICE });
    assert.ok((await movementsOf(accountId)).some((movement) => movement.reference === "reembolso:dominio:key-00001:backlinks"));
  });

  it("returns a round of searches that stored only failures", async () => {
    const accountId = await account();
    for (const reference of ["posicao:p1:key-00001", "visao-ia:p1:key-00001"] as const) await charge(accountId, reference);
    await rankRow(accountId, "falhou");
    await aiCheckRow(accountId, "falhou");
    assert.deepEqual(await refundInterruptedCharges(NOW), { charges: 2, credits: 2 * PRICE });
  });

  for (const status of ["rodando", "falhou"]) {
    it(`returns an engine analysis that ended as ${status} without a task`, async () => {
      const accountId = await account();
      await charge(accountId, "motor:avaliacoes:key-00001");
      await engineRow(accountId, status);
      assert.deepEqual(await refundInterruptedCharges(NOW), { charges: 1, credits: PRICE });
    });
  }

  it("waits for the task of an engine analysis for as long as the analysis does, and returns the credits after that", async () => {
    const accountId = await account();
    await charge(accountId, "motor:avaliacoes:key-00001", TASK_TIMEOUT_MS);
    const row = await engineRow(accountId, "rodando", '{"endpoint":"get/","id":"task-1"}', TASK_TIMEOUT_MS);
    assert.deepEqual(await refundInterruptedCharges(NOW), NOTHING);
    await db.engineAnalysis.update({ where: { id: row.id }, data: { createdAt: agoFrom(TASK_TIMEOUT_MS + INTERRUPTED_AFTER_MS + 1) } });
    assert.deepEqual(await refundInterruptedCharges(NOW), { charges: 1, credits: PRICE });
  });

  for (const status of ["running", "reading", "failed"]) {
    it(`returns a theme analysis that was left as ${status}`, async () => {
      const accountId = await account();
      await charge(accountId, "sentiment:key-00001");
      await sentimentRow(accountId, status);
      assert.deepEqual(await refundInterruptedCharges(NOW), { charges: 1, credits: PRICE });
    });
  }
});

describe("credits of work that stores no result", () => {
  it("come back once when its run is still open after an hour, however old it is", async () => {
    const accountId = await account();
    await charge(accountId, "post-image:key-00001");
    await charge(accountId, "recommendations:key-00001", LOOK_BACK_MS * 2);
    await charge(accountId, "post-draft:key-running", INTERRUPTED_AFTER_MS - 60_000);
    assert.deepEqual(await refundInterruptedCharges(NOW), { charges: 2, credits: 2 * PRICE });
    assert.deepEqual(await refundInterruptedCharges(NOW), NOTHING);
    assert.equal(await balanceOf(accountId), START - PRICE);
    assert.deepEqual(await openRuns(), ["post-draft:key-running"]);
  });

  it("come back without the part that the run had returned", async () => {
    const accountId = await account();
    await charge(accountId, "post-month:key-00001");
    await refundCharge(accountId, "saude", 1, "reembolso:post-month:key-00001");
    assert.deepEqual(await refundInterruptedCharges(NOW), { charges: 1, credits: PRICE - 1 });
    assert.deepEqual([await balanceOf(accountId), await openRuns()], [START, []]);
  });

  it("stay spent when they were charged before runs were kept", async () => {
    const accountId = await account();
    await charge(accountId, "post-image:key-00001");
    await db.apiIdempotency.deleteMany({ where: { accountId } });
    assert.deepEqual(await refundInterruptedCharges(NOW), NOTHING);
  });

  it("leave no open run behind when there is nothing to return", async () => {
    const accountId = await account();
    await charge(accountId, "post-image:key-00001");
    await db.creditMovement.deleteMany({ where: { accountId } });
    assert.deepEqual(await refundInterruptedCharges(NOW), NOTHING);
    assert.deepEqual(await openRuns(), []);
  });
});

describe("an account whose credits cannot be returned", () => {
  it("is reported, and the others still get theirs", async () => {
    const [stuck, stuckRun, fine] = [await account(), await account(), await account()];
    await charge(stuck, "grade:p1:key-00001");
    await charge(stuckRun, "post-image:key-00001");
    await charge(fine, "grade:p1:key-00001");
    await charge(fine, "post-image:key-00001");
    const reported: Array<string | undefined> = [];
    const restore = replaceJobReporter(async (_error, context) => void reported.push(context.tags?.account_id));
    try {
      const refused = await whileTableRefuses("movimentos_credito", () => refundInterruptedCharges(NOW), { on: ["INSERT"], when: `NEW.account_id IN ('${stuck}', '${stuckRun}')` });
      assert.deepEqual(refused, { charges: 2, credits: 2 * PRICE });
    } finally {
      restore();
    }
    assert.deepEqual([reported, await balanceOf(fine)], [[stuck, stuckRun], START]);
    assert.deepEqual(await refundInterruptedCharges(NOW), { charges: 2, credits: 2 * PRICE });
  });
});
