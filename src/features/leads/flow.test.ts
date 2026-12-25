import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { paraCsv } from "./csv";
import { replySearch, type SavedSearch, type SearchDeps, type SearchRequest } from "./flow";
import { checkQuery, businessesFromBody, mapsRequest } from "./maps";

const REQUEST: SearchRequest = { term: "padaria", city: "Curitiba", country: "BR", limite: 2, chave: "3f0c1a52-9d4e-4b7a-8c21-5e6f7a8b9c0d" };
const COST = 25;

function item(n: number, extra: Record<string, unknown> = {}) {
  return {
    type: "maps_search",
    title: `Padaria ${n}`,
    category: "Bakery",
    address: `Rua ${n}, Curitiba`,
    phone: "+55 41 3333-0000",
    url: `https://padaria${n}.com.br/`,
    rating: { value: 4.5, votes_count: 10 * n },
    is_claimed: n % 2 === 0,
    place_id: `ChIJplace${n}`,
    cid: `${1000 + n}`,
    ...extra,
  };
}

function mapsBody(items: unknown[]) {
  return { status_code: 20000, tasks: [{ status_code: 20000, result: [{ items }] }] };
}

function fakeDeps(initialBalance: number, options: { body?: unknown; apiOk?: boolean; credentials?: boolean } = {}) {
  const calls: unknown[] = [];
  const debits: string[] = [];
  const storedItems = new Map<string, SavedSearch>();
  let balance = initialBalance;
  const deps: SearchDeps = {
    custo: COST,
    credentials: () => options.credentials ?? true,
    async saldo() {
      return balance;
    },
    async saved(_account, key) {
      return storedItems.get(key) ?? null;
    },
    async chamar(_endpoint, body) {
      calls.push(body);
      return { ok: options.apiOk ?? true, corpo: options.body ?? mapsBody([item(1), item(2), item(3)]) };
    },
    async debitar(_account, key, finding) {
      assert.equal(finding.source, "real");
      if (debits.includes(key)) return { ok: true, saldo: balance, charged: 0 };
      if (balance < COST) return { ok: false, saldo: balance };
      debits.push(key);
      balance -= COST;
      return { ok: true, saldo: balance, charged: COST };
    },
    async gravar(_account, request, finding) {
      const id = `busca-${storedItems.size + 1}`;
      storedItems.set(request.chave, { id, found: finding.found, refunded: finding.items.length, items: finding.items });
      return { id };
    },
    async apagar(_account, id) {
      for (const [key, b] of storedItems) if (b.id === id) storedItems.delete(key);
    },
  };
  return { deps, calls, debits, storedItems, balance: () => balance, spend: (n: number) => (balance -= n) };
}

describe("Maps request", () => {
  it("puts the city in the term and the country in the location", () => {
    assert.deepEqual(mapsRequest(REQUEST).body, [{ keyword: "padaria Curitiba", location_code: 2076, language_code: "pt", depth: 2 }]);
    assert.equal(mapsRequest({ ...REQUEST, country: "PY" }).body[0] && (mapsRequest({ ...REQUEST, country: "PY" }).body[0] as { language_code: string }).language_code, "es");
  });

  it("searches inside the city when its location code is known", () => {
    assert.deepEqual(mapsRequest(REQUEST, 1001773).body, [{ keyword: "padaria Curitiba", location_code: 1001773, language_code: "pt", depth: 2 }]);
    assert.deepEqual(mapsRequest(REQUEST, 1001773, { latitude: -25.4295963, longitude: -49.2712724 }).body, [
      { keyword: "padaria", location_coordinate: "-25.4295963,-49.2712724,12z", language_code: "pt", depth: 2 },
    ]);
  });

  it("rejects a query without a term, without a city, with an unknown country or a limit outside 1 to 200", () => {
    assert.equal(checkQuery({ ...REQUEST, term: "  " }), "termo_vazio");
    assert.equal(checkQuery({ ...REQUEST, city: "" }), "cidade_vazia");
    assert.equal(checkQuery({ ...REQUEST, country: "XX" }), "pais_invalido");
    assert.equal(checkQuery({ ...REQUEST, limite: 0 }), "limite_invalido");
    assert.equal(checkQuery({ ...REQUEST, limite: 201 }), "limite_invalido");
    assert.equal(checkQuery({ ...REQUEST, limite: 1.5 }), "limite_invalido");
    assert.equal(checkQuery(REQUEST), null);
  });
});

describe("reading the Maps response", () => {
  it("reads the fields, drops duplicates and items without an id and cuts at the limit", () => {
    const body = mapsBody([
      item(1),
      item(1),
      { type: "maps_paid_item", title: "Anúncio", place_id: "ChIJad" },
      { type: "maps_search", title: "Sem id" },
      item(2, { url: "https://www.google.com/maps/place/x", rating: { value: 0, votes_count: 0 }, is_claimed: undefined }),
      item(3, { place_id: undefined }),
    ]);
    const r = businessesFromBody(body, 2);
    assert.equal(r.found, 3);
    assert.equal(r.truncated, true);
    assert.deepEqual(r.items[0], {
      id: "ChIJplace1",
      name: "Padaria 1",
      category: "Bakery",
      address: "Rua 1, Curitiba",
      phone: "+55 41 3333-0000",
      site: "https://padaria1.com.br/",
      rating: 4.5,
      reviewCount: 10,
      claimed: false,
      placeId: "ChIJplace1",
      mapsLink: "https://www.google.com/maps/search/?api=1&query=Padaria%201&query_place_id=ChIJplace1",
    });
    assert.equal(r.items[1]?.site, "", "a Google link is not a website");
    assert.equal(r.items[1]?.rating, null);
    assert.equal(r.items[1]?.claimed, null);
    const withoutPlace = businessesFromBody(body, 5).items[2];
    assert.equal(withoutPlace?.id, "cid:1003");
    assert.equal(withoutPlace?.placeId, null);
    assert.equal(withoutPlace?.mapsLink, "https://www.google.com/maps?cid=1003");
  });

  it("an empty or broken response becomes an empty list", () => {
    assert.deepEqual(businessesFromBody(null, 10), { items: [], found: 0, truncated: false });
    assert.deepEqual(businessesFromBody({ tasks: [{ result: null }] }, 10), { items: [], found: 0, truncated: false });
  });
});

describe("leads search billing", () => {
  it("reads Maps, charges once and stores", async () => {
    const b = fakeDeps(350);
    const r = await replySearch("conta-1", REQUEST, b.deps);
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.equal(r.cost, 25);
    assert.equal(r.balance, 325);
    assert.equal(r.items.length, 2);
    assert.equal(r.found, 3);
    assert.equal(r.truncated, true);
    assert.equal(r.searchId, "busca-1");
    assert.equal(b.calls.length, 1);
  });

  it("the same click again returns the stored search, without calling the API or charging", async () => {
    const b = fakeDeps(350);
    await replySearch("conta-1", REQUEST, b.deps);
    const r = await replySearch("conta-1", REQUEST, b.deps);
    assert.equal(r.ok && r.repeated, true);
    assert.equal(r.ok && r.cost, 0);
    assert.equal(b.calls.length, 1);
    assert.equal(b.balance(), 325);
  });

  it("on a server that charges nothing, a first search is not reported as repeated", async () => {
    const b = fakeDeps(0);
    const free: SearchDeps = { ...b.deps, custo: 0, debitar: async () => ({ ok: true, saldo: 0, charged: 0 }) };
    const first = await replySearch("conta-1", REQUEST, free);
    const second = await replySearch("conta-1", REQUEST, free);
    assert.deepEqual([first.ok && first.repeated, second.ok && second.repeated], [false, true]);
    assert.equal(b.calls.length, 1);
  });

  it("without balance does not call the API", async () => {
    const b = fakeDeps(24);
    const r = await replySearch("conta-1", REQUEST, b.deps);
    assert.deepEqual(r, { ok: false, erro: "saldo_insuficiente", balance: 24 });
    assert.equal(b.calls.length, 0);
  });

  it("without DataForSEO configured neither calls nor charges", async () => {
    const b = fakeDeps(350, { credentials: false });
    assert.deepEqual(await replySearch("conta-1", REQUEST, b.deps), { ok: false, erro: "sem_acesso" });
    assert.equal(b.calls.length, 0);
    assert.equal(b.balance(), 350);
  });

  it("an API failure does not charge", async () => {
    const b = fakeDeps(350, { apiOk: false });
    assert.deepEqual(await replySearch("conta-1", REQUEST, b.deps), { ok: false, erro: "api" });
    assert.equal(b.balance(), 350);
  });

  it("a failed Maps task is an error, not an empty search", async () => {
    const failed = fakeDeps(350, { body: { status_code: 20000, tasks: [{ status_code: 50000, result: null }] } });
    assert.deepEqual(await replySearch("conta-1", REQUEST, failed.deps), { ok: false, erro: "api" });
    assert.equal(failed.balance(), 350);
    const nothing = fakeDeps(350, { body: { status_code: 20000, tasks: [{ status_code: 40102, result: null }] } });
    assert.equal((await replySearch("conta-1", REQUEST, nothing.deps)).ok, true);
  });

  it("no business found neither charges nor stores", async () => {
    const b = fakeDeps(350, { body: mapsBody([]) });
    const r = await replySearch("conta-1", REQUEST, b.deps);
    assert.equal(r.ok && r.cost, 0);
    assert.equal(r.ok && r.searchId, null);
    assert.equal(b.balance(), 350);
  });

  it("a rejected debit (the balance ran out while reading Maps) removes the stored search", async () => {
    const b = fakeDeps(30);
    const call = b.deps.chamar;
    b.deps.chamar = async (endpoint, body) => {
      b.spend(10);
      return call(endpoint, body);
    };
    const r = await replySearch("conta-1", REQUEST, b.deps);
    assert.deepEqual(r, { ok: false, erro: "saldo_insuficiente", balance: 20 });
    assert.equal(b.storedItems.size, 0);
  });

  it("an invalid query stops before anything", async () => {
    const b = fakeDeps(350);
    assert.deepEqual(await replySearch("conta-1", { ...REQUEST, country: "ZZ" }, b.deps), { ok: false, erro: "pais_invalido" });
    assert.equal(b.calls.length, 0);
  });
});

describe("leads CSV", () => {
  it("has a header and quotes and keeps cells from becoming formulas, but keeps the phone with +", () => {
    const [n] = businessesFromBody(mapsBody([item(1, { title: '=HYPERLINK("x") "Padaria"' })]), 1).items;
    const csv = paraCsv(n ? [n] : []);
    assert.match(csv, /,"\+55 41 3333-0000",/);
    assert.ok(csv.startsWith("﻿\"Name\",\"Category\""));
    assert.match(csv, /"'=HYPERLINK\(""x""\) ""Padaria"""/);
    assert.ok(csv.endsWith("\r\n"));
  });
});
