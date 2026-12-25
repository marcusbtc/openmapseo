import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

import { balanceOf, db, movementsOf, payingAccount, START_BALANCE, whileTableRefuses } from "@/platform/credits/test-ledger";

const { quote } = await import("@/features/gbp/prices");
const { searchAccountCompetitors } = await import("./store");
const { searchAccountGap } = await import("./gap-store");

const SEARCH = quote("concorrentes");
const GAP = quote("lacunaPalavras");
const RIVAL = "ChIJ-rival-bakery";

const finished = (items: unknown[]) => ({ status_code: 20000, tasks: [{ id: "task", status_code: 20000, result: [{ total_count: items.length, items }] }] });
const MAPS = finished([{ type: "maps_search", title: "Rival Bakery", place_id: RIVAL, url: "https://rival.example", category: "Bakery", rating: { value: 4.6, votes_count: 90 } }]);
const LABS = finished([{ keyword_data: { keyword: "bakery near me", keyword_info: { search_volume: 900 } }, first_domain_serp_element: { rank_group: 3 } }]);

let online = true;

beforeEach(() => {
  online = true;
  globalThis.fetch = async (address) => {
    if (!online) return new Response("down", { status: 500 });
    return Response.json(String(address).includes("domain_intersection") ? LABS : MAPS);
  };
});

describe("credits of a competitor search", () => {
  it("come back when the result cannot be saved, and the same key can be tried again", async () => {
    const { accountId, profileId } = await payingAccount();
    await assert.rejects(whileTableRefuses("leituras_concorrentes", () => searchAccountCompetitors(accountId, "search-key-1", profileId)));
    assert.equal(await balanceOf(accountId), START_BALANCE);
    const again = await searchAccountCompetitors(accountId, "search-key-1", profileId);
    assert.equal(again.ok && again.charged, SEARCH);
    assert.equal(await balanceOf(accountId), START_BALANCE - SEARCH);
    assert.deepEqual((await movementsOf(accountId)).map((m) => m.reference), ["concorrentes:search-key-1", "reembolso:concorrentes:search-key-1", "concorrentes:search-key-1#2"]);
  });

  it("are not spent when the provider fails, and are spent once for one key", async () => {
    const { accountId, profileId } = await payingAccount();
    online = false;
    assert.deepEqual(await searchAccountCompetitors(accountId, "search-key-2", profileId), { ok: false, codigo: "busca" });
    assert.equal(await balanceOf(accountId), START_BALANCE);
    online = true;
    const [first, second] = await Promise.all([searchAccountCompetitors(accountId, "search-key-2", profileId), searchAccountCompetitors(accountId, "search-key-2", profileId)]);
    assert.ok(first.ok && second.ok);
    const later = await searchAccountCompetitors(accountId, "search-key-2", profileId);
    assert.equal(later.ok && later.charged, 0);
    assert.equal(await balanceOf(accountId), START_BALANCE - SEARCH);
    assert.equal(await db.competitorReading.count({ where: { accountId } }), 1);
  });
});

describe("credits of a keyword gap", () => {
  async function withRival() {
    const ids = await payingAccount();
    assert.ok((await searchAccountCompetitors(ids.accountId, "search-key-3", ids.profileId)).ok);
    return { ...ids, before: await balanceOf(ids.accountId) };
  }

  it("come back when the result cannot be saved, and the same key can be tried again", async () => {
    const { accountId, profileId, before } = await withRival();
    await assert.rejects(whileTableRefuses("leituras_lacuna", () => searchAccountGap(accountId, RIVAL, "gap-key-1", profileId)));
    assert.equal(await balanceOf(accountId), before);
    const again = await searchAccountGap(accountId, RIVAL, "gap-key-1", profileId);
    assert.equal(again.ok && again.charged, GAP);
    assert.equal(await balanceOf(accountId), before - GAP);
  });

  it("are not spent when the provider fails, and are spent once for one key", async () => {
    const { accountId, profileId, before } = await withRival();
    online = false;
    assert.deepEqual(await searchAccountGap(accountId, RIVAL, "gap-key-2", profileId), { ok: false, codigo: "busca" });
    assert.equal(await balanceOf(accountId), before);
    online = true;
    assert.ok((await searchAccountGap(accountId, RIVAL, "gap-key-2", profileId)).ok);
    const later = await searchAccountGap(accountId, RIVAL, "gap-key-2", profileId);
    assert.equal(later.ok && later.charged, 0);
    assert.equal(await balanceOf(accountId), before - GAP);
  });
});
