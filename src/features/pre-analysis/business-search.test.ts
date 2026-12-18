import assert from "node:assert/strict";
import test from "node:test";

import { regularPrice } from "@/features/gbp/prices";

import { BUSINESS_SEARCH_LIMIT, searchBusinesses, type BusinessSearchDeps } from "./business-search";

const envelope = (items: unknown[]) => ({ status_code: 20000, tasks: [{ id: "m-1", status_code: 20000, result: [{ items }] }] });

const ITEMS = [
  { type: "maps_search", title: "Padaria Bella", place_id: "ChIJbella000001", address: "Rua A, 10, São Paulo", category: "Bakery", rating: { value: 4.7, votes_count: 120 } },
  { type: "maps_search", title: "Bella Pães", cid: "15393184993623242602", address: "Rua B, 20, São Paulo", category: "Bakery", rating: { value: 0 } },
  { type: "maps_search", title: "Bella Café", place_id: "ChIJbella000003", address: "Rua C", category: "Cafe" },
  { type: "maps_search", title: "Bella 4", place_id: "ChIJbella000004" },
  { type: "maps_search", title: "Bella 5", place_id: "ChIJbella000005" },
  { type: "maps_search", title: "Bella 6", place_id: "ChIJbella000006" },
];

function build(over: Partial<BusinessSearchDeps> = {}, items: unknown[] = ITEMS) {
  const calls: Array<{ endpoint: string; body: unknown }> = [];
  const spent: string[] = [];
  const deps: BusinessSearchDeps = {
    credentials: () => true,
    balance: async () => 50,
    cityCenter: async () => ({ latitude: -23.55, longitude: -46.63 }),
    call: async (endpoint, body) => {
      calls.push({ endpoint, body: body[0] });
      return { ok: true, body: envelope(items) };
    },
    spend: async (_accountId, reference) => {
      spent.push(reference);
      return { ok: true, charged: 1 };
    },
    ...over,
  };
  return { deps, calls, spent };
}

test("finds up to 5 businesses by name near the city and charges the search once it has matches", async () => {
  const m = build();
  const r = await searchBusinesses("a1", { name: " Bella ", city: "São Paulo", country: "BR" }, "search-0001", m.deps);
  assert.ok(r.ok);
  assert.equal(BUSINESS_SEARCH_LIMIT, 5);
  assert.equal(r.matches.length, 5);
  assert.deepEqual(r.matches[0], { id: "ChIJbella000001", name: "Padaria Bella", address: "Rua A, 10, São Paulo", category: "Bakery", rating: 4.7, reviewCount: 120 });
  assert.equal(r.matches[1]!.id, "15393184993623242602");
  assert.equal(r.matches[1]!.rating, null);
  assert.equal(r.charged, 1);
  assert.deepEqual(m.spent, ["business-search:search-0001"]);
  assert.equal(m.calls.length, 1);
  assert.equal(m.calls[0]!.endpoint, "serp/google/maps/live/advanced");
  assert.deepEqual(m.calls[0]!.body, { keyword: "Bella", location_coordinate: "-23.5500000,-46.6300000,12z", language_code: "pt", depth: 5 });
});

test("does not charge an empty search, and stops before calling without credentials or balance", async () => {
  const empty = build({}, []);
  const none = await searchBusinesses("a1", { name: "Nothing", city: "São Paulo", country: "BR" }, "search-0002", empty.deps);
  assert.deepEqual(none, { ok: true, matches: [], charged: 0 });
  assert.deepEqual(empty.spent, []);
  const off = build({ credentials: () => false });
  assert.deepEqual(await searchBusinesses("a1", { name: "Bella", city: "São Paulo", country: "BR" }, "search-0003", off.deps), { ok: false, code: "no_access" });
  const poor = build({ balance: async () => 0 });
  assert.deepEqual(await searchBusinesses("a1", { name: "Bella", city: "São Paulo", country: "BR" }, "search-0004", poor.deps), { ok: false, code: "balance", balance: 0, price: regularPrice("businessSearch") });
  assert.equal(off.calls.length + poor.calls.length, 0);
});

test("refuses a short name, a missing city, an unknown country and a bad key, and reports a failed call", async () => {
  const m = build();
  for (const [query, key] of [
    [{ name: "B", city: "São Paulo", country: "BR" }, "search-0005"],
    [{ name: "Bella", city: " ", country: "BR" }, "search-0005"],
    [{ name: "Bella", city: "São Paulo", country: "ZZ" }, "search-0005"],
    [{ name: "Bella", city: "São Paulo", country: "BR" }, "x"],
  ] as const) {
    assert.deepEqual(await searchBusinesses("a1", query, key, m.deps), { ok: false, code: "invalid" });
  }
  const broken = build({ call: async () => ({ ok: false, body: null }) });
  assert.deepEqual(await searchBusinesses("a1", { name: "Bella", city: "São Paulo", country: "BR" }, "search-0006", broken.deps), { ok: false, code: "api" });
  const noCenter = build({ cityCenter: async () => null });
  await searchBusinesses("a1", { name: "Bella", city: "Asunción", country: "PY" }, "search-0007", noCenter.deps);
  assert.deepEqual(noCenter.calls[0]!.body, { keyword: "Bella Asunción", location_code: 2600, language_code: "es", depth: 5 });
});
