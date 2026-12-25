import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ACCOUNTS_URL, collectBusinesses, INFO_URL, readAccount, readLocation, MAX_PAGES, ACCOUNTS_PAGE, LOCATIONS_PAGE } from "./locations-api";

const loc = (account: string, n: number, extra: Record<string, unknown> = {}) => ({
  name: `locations/${n}`,
  title: `Empresa ${account}-${n}`,
  storefrontAddress: { addressLines: [`Rua ${n}`], locality: "Foz do Iguaçu", administrativeArea: "PR" },
  metadata: { placeId: `place-${n}`, mapsUri: `https://maps.google.com/?cid=${n}`, hasVoiceOfMerchant: true },
  ...extra,
});

const googleError = (failure: string, status: number) => Object.assign(new Error(`google ${status}`), { failure, status });

function fakeGoogle(accounts: Array<{ name: string; accountName: string; type: string }>, locations: Record<string, unknown[]>, options: { accountsPage?: number; failedAt?: string } = {}) {
  const urls: string[] = [];
  const ask = async (url: string) => {
    urls.push(url);
    const u = new URL(url);
    const token = u.searchParams.get("pageToken");
    const start = token ? Number(token) : 0;
    if (u.pathname.endsWith("/invitations")) return { invitations: [] };
    if (url.startsWith(ACCOUNTS_URL)) {
      const size = Math.min(Number(u.searchParams.get("pageSize")), options.accountsPage ?? ACCOUNTS_PAGE);
      const slice = accounts.slice(start, start + size);
      return { accounts: slice, ...(start + size < accounts.length ? { nextPageToken: String(start + size) } : {}) };
    }
    const account = u.pathname.match(/accounts\/[\w-]+/)![0];
    if (account === options.failedAt) throw googleError("forbidden", 403);
    const all = locations[account] ?? [];
    const size = Number(u.searchParams.get("pageSize"));
    const slice = all.slice(start, start + size);
    return { locations: slice, ...(start + size < all.length ? { nextPageToken: String(start + size) } : {}) };
  };
  return { ask: ask, urls };
}

describe("Google Business business list", () => {
  it("reads every account (personal, group, organization) and every locations page", async () => {
    const accounts = [
      { name: "accounts/1", accountName: "Marcus Exemplo", type: "PERSONAL" },
      { name: "accounts/2", accountName: "Grupo Foz", type: "LOCATION_GROUP" },
      { name: "accounts/3", accountName: "Rede Exemplo", type: "ORGANIZATION" },
    ];
    const g = fakeGoogle(accounts, { "accounts/1": [loc("a", 1)], "accounts/2": Array.from({ length: 250 }, (_, i) => loc("b", 100 + i)), "accounts/3": [loc("c", 900), loc("c", 901)] }, { accountsPage: 2 });
    const r = await collectBusinesses(g.ask);
    assert.equal(r.accounts.length, 3);
    assert.deepEqual(r.accounts.map((c) => c.locations.length), [1, 250, 2]);
    assert.equal(r.total, 253);
    assert.equal(r.calls, 2 + 1 + 3 + 1 + 3);
    assert.equal(g.urls.length, r.calls);
  });

  it("asks for 100 locations per page and 20 accounts, with the right readMask, only in read GETs", async () => {
    const g = fakeGoogle([{ name: "accounts/1", accountName: "A", type: "PERSONAL" }], { "accounts/1": [loc("a", 1)] });
    await collectBusinesses(g.ask);
    assert.ok(g.urls[0].startsWith(`${ACCOUNTS_URL}?pageSize=${ACCOUNTS_PAGE}`));
    const doLocal = new URL(g.urls[1]);
    assert.equal(doLocal.origin + doLocal.pathname, `${INFO_URL}/accounts/1/locations`);
    assert.equal(doLocal.searchParams.get("pageSize"), String(LOCATIONS_PAGE));
    assert.equal(LOCATIONS_PAGE, 100);
    const mask = doLocal.searchParams.get("readMask") ?? "";
    for (const c of ["name", "title", "storefrontAddress", "metadata", "openInfo"]) assert.ok(mask.split(",").includes(c), c);
    assert.ok(g.urls.every((u) => u.startsWith("https://mybusiness")));
    assert.equal(g.urls[2], `${ACCOUNTS_URL}/1/invitations`);
  });

  it("asks for the additional categories and reads them in Google's order, without repeats", async () => {
    const categories = {
      primaryCategory: { name: "categories/gcid:bakery", displayName: "Bakery" },
      additionalCategories: [
        { name: "categories/gcid:cafe", displayName: " Cafe " },
        { name: "categories/gcid:cake_shop", displayName: "Cake shop" },
        { name: "categories/gcid:cafe", displayName: "Cafe" },
        { name: "categories/gcid:unnamed" },
      ],
    };
    const g = fakeGoogle([{ name: "accounts/1", accountName: "A", type: "PERSONAL" }], { "accounts/1": [loc("a", 1, { categories }), loc("a", 2)] });
    const r = await collectBusinesses(g.ask);
    const mask = new URL(g.urls[1]).searchParams.get("readMask") ?? "";
    assert.ok(mask.split(",").includes("categories"));
    assert.deepEqual(r.accounts[0].locations.map((l) => [l.category, l.additionalCategories]), [["Bakery", ["Cafe", "Cake shop"]], [null, []]]);
  });

  it("one failing account does not break the others and keeps its code", async () => {
    const accounts = [
      { name: "accounts/1", accountName: "Pessoal", type: "PERSONAL" },
      { name: "accounts/3", accountName: "Grupo", type: "LOCATION_GROUP" },
    ];
    const g = fakeGoogle(accounts, { "accounts/1": [loc("a", 1)], "accounts/3": [loc("c", 3)] }, { failedAt: "accounts/1" });
    const r = await collectBusinesses(g.ask);
    assert.equal(r.accounts.length, 2);
    assert.deepEqual(r.accounts[0].error, { code: "forbidden", status: 403 });
    assert.equal(r.accounts[1].locations.length, 1);
  });

  it("does not repeat an account or location that Google returns twice", async () => {
    const account = { name: "accounts/1", accountName: "A", type: "PERSONAL" };
    const g = fakeGoogle([account, account], { "accounts/1": [loc("a", 1), loc("a", 1), loc("a", 2)] });
    const r = await collectBusinesses(g.ask);
    assert.equal(r.accounts.length, 1);
    assert.equal(r.total, 2);
  });

  it("stops after MAX_PAGES even if Google never ends", async () => {
    let n = 0;
    const r = await collectBusinesses(async (url) => {
      n += 1;
      return url.startsWith(ACCOUNTS_URL) ? { accounts: [], nextPageToken: "x" } : {};
    });
    assert.equal(r.total, 0);
    assert.equal(n, MAX_PAGES);
  });

  it("an error in the account list is raised (the screen shows the reason, e.g. a 1 per minute limit)", async () => {
    await assert.rejects(() => collectBusinesses(async () => { throw new Error("limite"); }), /limite/);
  });

  it("reads address, city, phone, category, verification and closed", () => {
    const l = readLocation(
      {
        name: "accounts/1/locations/77",
        title: "Pet Shop Exemplo",
        storefrontAddress: { addressLines: ["Av. Brasil 100", "Sala 2"], sublocality: "Centro", locality: "Foz do Iguaçu", administrativeArea: "PR" },
        phoneNumbers: { primaryPhone: "+55 45 3000-0000" },
        websiteUri: "https://petshop.example",
        categories: { primaryCategory: { displayName: "Pet store" } },
        metadata: { placeId: "ChIJexemplo", hasVoiceOfMerchant: false },
        openInfo: { status: "CLOSED_PERMANENTLY" },
      },
      "accounts/1",
    );
    assert.ok(l);
    assert.equal(l.id, "accounts/1/locations/77");
    assert.equal(l.address, "Av. Brasil 100, Sala 2, Centro, Foz do Iguaçu, PR");
    assert.equal(l.city, "Foz do Iguaçu");
    assert.equal(l.phone, "+55 45 3000-0000");
    assert.equal(l.category, "Pet store");
    assert.equal(l.placeId, "ChIJexemplo");
    assert.equal(l.verified, false);
    assert.equal(l.closed, true);
    assert.equal(readLocation({ title: "sem nome do recurso" }, "accounts/1"), null);
    const without = readLocation({ name: "locations/5", title: "Encanador" }, "accounts/1");
    assert.equal(without?.address, null);
    assert.equal(without?.verified, null);
  });

  it("reads the account kind and falls back to OUTRO for what it does not know", () => {
    assert.equal(readAccount({ name: "accounts/9", accountName: "G", type: "ORGANIZATION" })?.type, "ORGANIZATION");
    assert.equal(readAccount({ name: "accounts/9", accountName: "G", type: "ACCOUNT_TYPE_UNSPECIFIED" })?.type, "OUTRO");
    assert.equal(readAccount({ name: "pessoas/9" }), null);
  });
});
