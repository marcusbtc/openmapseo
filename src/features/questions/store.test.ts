import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import { balanceOf, db, payingAccount, START_BALANCE } from "@/platform/credits/test-ledger";

const { quote } = await import("@/features/gbp/prices");
const { askAccountQuestions, readQuestionsState } = await import("./store");

const PRICE = quote("questionSearch");
const asked: unknown[] = [];

function googleShows(items: unknown[], status = 20000): void {
  globalThis.fetch = async (_, init) => {
    asked.push(JSON.parse(String(init?.body))[0]);
    return Response.json({ status_code: 20000, cost: 0.0043, tasks: [{ id: "1", status_code: status, cost: 0.0043, result: items.length ? [{ items }] : null }] });
  };
}

const related = (...items: string[]) => ({ type: "related_searches", items });
const ask = (owner: { accountId: string; profileId: string }, subject: string, key: string, country = "US") => askAccountQuestions(owner.accountId, owner.profileId, { subject, country, key });

afterEach(async () => {
  asked.length = 0;
  await db.account.deleteMany();
});

describe("questions: one search", () => {
  it("charges once, keeps the result and answers the same key for free", async () => {
    const owner = await payingAccount();
    googleShows([related("sourdough starter")]);
    assert.deepEqual(await ask(owner, " Sourdough  bread ", "first-key-1"), { ok: true, subject: "Sourdough bread", country: "US", questions: 0, charged: PRICE, repeated: false });
    assert.deepEqual(await ask(owner, "Sourdough bread", "first-key-1"), { ok: true, subject: "Sourdough bread", country: "US", questions: 0, charged: 0, repeated: true });
    assert.equal(await balanceOf(owner.accountId), START_BALANCE - PRICE);
    assert.equal(asked.length, 1);
    assert.equal((await db.questionSearch.findFirstOrThrow()).costMicroUsd, 4_300);
  });

  it("charges nothing when Google has nothing to show, fails or refuses the task", async () => {
    const owner = await payingAccount();
    googleShows([{ type: "organic", title: "Bread", domain: "bread.example" }]);
    assert.deepEqual(await ask(owner, "bread", "empty-key-1"), { ok: false, codigo: "vazio" });
    googleShows([], 40102);
    assert.deepEqual(await ask(owner, "bread", "empty-key-2"), { ok: false, codigo: "vazio" });
    googleShows([], 40501);
    assert.deepEqual(await ask(owner, "bread", "broken-key1"), { ok: false, codigo: "api" });
    globalThis.fetch = async () => new Response("down", { status: 500 });
    assert.deepEqual(await ask(owner, "bread", "broken-key2"), { ok: false, codigo: "api" });
    assert.equal(await balanceOf(owner.accountId), START_BALANCE);
    assert.equal(await db.questionSearch.count(), 0);
  });

  it("asks nothing for a short balance, an unknown country or an empty subject", async () => {
    const owner = await payingAccount(1);
    googleShows([related("bread")]);
    assert.deepEqual(await ask(owner, "bread", "short-key-1"), { ok: false, codigo: "saldo", balance: 1, cost: PRICE });
    assert.deepEqual(await ask(owner, "bread", "wrong-key-1", "ZZ"), { ok: false, codigo: "invalido" });
    assert.deepEqual(await ask(owner, "bread", "x"), { ok: false, codigo: "invalido" });
    assert.deepEqual(await ask(owner, "site:", "wrong-key-2"), { ok: false, codigo: "assunto" });
    assert.equal(asked.length, 0);
  });
});

describe("questions: what the screen shows", () => {
  it("opens the subject in the address, whatever its accents and capitals, and the latest one without it", async () => {
    const owner = await payingAccount();
    googleShows([related("x")]);
    await ask(owner, "Pão caseiro", "bread-key-1", "BR");
    await ask(owner, "Bolo vegano", "cake-key-01", "BR");
    const open = (subject: string | null, country: string | null = null) => readQuestionsState(owner.accountId, owner.profileId, { subject, country });
    assert.equal((await open(null)).current?.subject, "Bolo vegano");
    assert.equal((await open("pao CASEIRO")).current?.subject, "Pão caseiro");
    assert.equal((await open("Pão caseiro", "PT")).current, null);
    assert.equal((await open("fresh pasta")).current, null);
    assert.deepEqual((await open(null)).recent.map(({ subject }) => subject), ["Bolo vegano", "Pão caseiro"]);
  });

  it("never shows the search of another business or account", async () => {
    const owner = await payingAccount();
    const other = await payingAccount();
    googleShows([related("x")]);
    await ask(owner, "bread", "owner-key-1");
    for (const [accountId, profileId] of [[other.accountId, other.profileId], [other.accountId, owner.profileId], [owner.accountId, null]] as const) {
      const state = await readQuestionsState(accountId, profileId, { subject: "bread", country: null });
      assert.equal(state.current, null);
      assert.deepEqual(state.recent, []);
    }
  });
});
