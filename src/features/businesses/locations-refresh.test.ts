import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "google-accounts-"));
process.env.DATABASE_URL = `file:${path.join(directory, "accounts.db")}`;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });

const { db } = await import("@/platform/db/db");
const { ConnectionError, withStatus } = await import("@/platform/google-connection/types");
const { refreshList, refreshIfStale } = await import("./locations-refresh");
const { readAccountStatus } = await import("@/platform/google-business/account-status-store");
const { readList, saveSelection } = await import("./locations-store");
const { collectBusinesses } = await import("@/platform/google-business/locations-api");

import type { AccountRead, BusinessList } from "@/platform/google-business/locations-api";

const HOUR = 60 * 60_000;
const NOW = Date.UTC(2026, 11, 23, 12);

const location = (account: string, n: number) => ({
  id: `${account}/locations/${n}`,
  account: account,
  location: `locations/${n}`,
  title: `Business ${n}`,
  address: null,
  city: null,
  phone: null,
  site: null,
  category: null as string | null,
  additionalCategories: [] as string[],
  placeId: null,
  mapsLink: null,
  verified: true,
  closed: false,
});

const account = (id: string, name: string, type: AccountRead["type"], extra: Partial<AccountRead> = {}): AccountRead => ({ id, name, type, locations: [], error: null, count: 0, shared: 0, sharedLocations: [], ...extra });

function fullList(): BusinessList {
  return {
    accounts: [
      account("accounts/1", "Ana Personal", "PERSONAL"),
      account("accounts/2", "Shops Group", "LOCATION_GROUP", { locations: [location("accounts/2", 1), location("accounts/2", 2)], count: 2 }),
      account("accounts/3", "Team", "USER_GROUP", { locations: [location("accounts/3", 3)], count: 2, shared: 1 }),
      account("accounts/4", "Holding", "ORGANIZATION", { error: { code: "forbidden", status: 403 } }),
    ],
    total: 3,
    calls: 7,
    invitations: [{ name: "accounts/1/invitations/a", googleAccount: "accounts/1", targetType: "LOCATION", targetName: "Lakeside Dental", address: "1 Lake Rd", role: "MANAGER" }],
    invitationsReadFor: ["accounts/1"],
  };
}

let serial = 0;
async function connected(times: { listedHoursAgo?: number | null; email?: string | null } = {}) {
  serial += 1;
  const created = await db.account.create({ data: { name: `Agency ${serial}` } });
  const listed = times.listedHoursAgo === undefined || times.listedHoursAgo === null ? null : new Date(NOW - times.listedHoursAgo * HOUR);
  await db.connectedAccount.create({
    data: { accountId: created.id, network: "GOOGLE_BUSINESS", encryptedToken: "unused", externalAccountId: "accounts/2/locations/1", displayName: "Business 1", validatedAt: new Date(NOW - 48 * HOUR), locationsListedAt: listed, googleEmail: times.email ?? null },
  });
  return created.id;
}

const reader = (list: BusinessList, email: string | null = null) => {
  const calls: string[] = [];
  return { calls, read: async (accountId: string) => (calls.push(accountId), { list, email }) };
};
const failing = (error: unknown) => {
  const calls: string[] = [];
  return { calls, read: async (accountId: string): Promise<never> => (calls.push(accountId), Promise.reject(error)) };
};

const GROUP_AND_TEAM = [
  { name: "accounts/2", accountName: "Shops Group", type: "LOCATION_GROUP" },
  { name: "accounts/3", accountName: "Team", type: "USER_GROUP" },
];

const groupAndTeam = (groupFails: boolean) => async () => {
  const ask = async (url: string) => {
    const path = new URL(url).pathname;
    if (path.endsWith("/v1/accounts")) return { accounts: GROUP_AND_TEAM };
    if (path.endsWith("/invitations")) return {};
    if (groupFails && path.includes("accounts/2/")) throw withStatus(new ConnectionError("GOOGLE_BUSINESS", "unavailable", "googleInstavel"), 500);
    return { locations: [{ name: "locations/1", title: "Business 1" }] };
  };
  return { list: await collectBusinesses(ask), email: null };
};

describe("Google accounts behind the login", () => {
  after(async () => {
    await db.$disconnect();
    rmSync(directory, { recursive: true, force: true });
  });

  it("keeps every account with its count, error and read time, and the pending invitations", async () => {
    const accountId = await connected();
    const r = await refreshList(accountId, NOW, reader(fullList(), "ana@example.com").read);
    assert.equal(r.ok, true);
    const view = await readAccountStatus(accountId);
    assert.equal(view.email, "ana@example.com");
    assert.equal(view.listError, null);
    assert.equal(view.listedAt?.getTime(), NOW);
    const byId = new Map(view.accounts.map((a) => [a.id, a]));
    assert.equal(view.accounts.length, 4);
    assert.deepEqual([byId.get("accounts/1")?.count, byId.get("accounts/1")?.error], [0, null]);
    assert.equal(byId.get("accounts/2")?.count, 2);
    assert.deepEqual([byId.get("accounts/3")?.type, byId.get("accounts/3")?.shared], ["USER_GROUP", 1]);
    assert.deepEqual(byId.get("accounts/4")?.error, { code: "forbidden", status: 403 });
    assert.equal(byId.get("accounts/4")?.readAt, null);
    assert.equal(byId.get("accounts/2")?.readAt?.getTime(), NOW);
    assert.deepEqual(view.invitations, [{ name: "accounts/1/invitations/a", targetType: "LOCATION", targetName: "Lakeside Dental", address: "1 Lake Rd" }]);
    assert.equal((await readList(accountId)).locations.length, 3);
  });

  it("counts the businesses in use and not in use for each account and in total", async () => {
    const accountId = await connected();
    await refreshList(accountId, NOW, reader(fullList()).read);
    const chosen = (await readList(accountId)).locations.find((l) => l.googleAccount === "accounts/2");
    await saveSelection(accountId, [chosen?.id ?? ""]);
    const view = await readAccountStatus(accountId, NOW);
    const byId = new Map(view.accounts.map((a) => [a.id, [a.listed, a.inUse]]));
    assert.deepEqual(Object.fromEntries(byId), { "accounts/1": [0, 0], "accounts/2": [2, 1], "accounts/3": [1, 0], "accounts/4": [0, 0] });
    assert.deepEqual(view.totals, { listed: 3, inUse: 1 });
  });

  it("an old connection with businesses but no account rows still counts them", async () => {
    const accountId = await connected();
    await db.googleLocation.createMany({
      data: [1, 2, 3].map((n) => ({ accountId, googleAccount: "accounts/9", accountName: "Old", accountType: "LOCATION_GROUP", location: `locations/${n}`, title: `Old ${n}`, selected: n === 1 })),
    });
    const view = await readAccountStatus(accountId, NOW);
    assert.equal(view.accounts.length, 0);
    assert.deepEqual(view.totals, { listed: 3, inUse: 1 });
  });

  it("an account that fails later keeps its last count and read time, and its businesses", async () => {
    const accountId = await connected();
    await refreshList(accountId, NOW, reader(fullList()).read);
    const later = fullList();
    later.accounts[1] = account("accounts/2", "Shops Group", "LOCATION_GROUP", { error: { code: "unavailable", status: 500 } });
    later.total = 1;
    const r = await refreshList(accountId, NOW + HOUR, reader(later).read);
    assert.deepEqual(r, { ok: true, total: 1, accounts: 4, withError: 2 });
    const shops = (await readAccountStatus(accountId)).accounts.find((a) => a.id === "accounts/2");
    assert.deepEqual([shops?.count, shops?.readAt?.getTime(), shops?.error], [2, NOW, { code: "unavailable", status: 500 }]);
    assert.equal((await readList(accountId)).locations.length, 3);
  });

  it("an expired access says so and is kept as the list error", async () => {
    const accountId = await connected();
    const expired = withStatus(new ConnectionError("GOOGLE_BUSINESS", "expiredToken", "oauthVenceuTroque"), 401);
    const r = await refreshList(accountId, NOW, failing(expired).read);
    assert.equal(r.ok, false);
    assert.equal(!r.ok && r.reason, "expired");
    const view = await readAccountStatus(accountId);
    assert.deepEqual(view.listError, { code: "expiredToken", status: 401 });
    assert.equal(view.triedAt?.getTime(), NOW);
  });

  it("reads the list again when it is more than 24 hours old, once, without a loop on failure", async () => {
    const accountId = await connected({ listedHoursAgo: 25 });
    const broken = failing(withStatus(new ConnectionError("GOOGLE_BUSINESS", "unavailable", "googleInstavel"), 500));
    assert.equal((await readAccountStatus(accountId, NOW)).stale, true);
    const first = await refreshIfStale(accountId, NOW, broken.read);
    assert.equal(!first.ok && first.reason, "failed");
    const second = await refreshIfStale(accountId, NOW + 1000, broken.read);
    assert.equal(!second.ok && second.reason, "fresh");
    assert.equal(broken.calls.length, 1);
    assert.equal((await readAccountStatus(accountId, NOW + 1000)).stale, false);
    const tomorrow = reader(fullList());
    assert.equal((await refreshIfStale(accountId, NOW + 25 * HOUR, tomorrow.read)).ok, true);
    assert.equal(tomorrow.calls.length, 1);
  });

  it("two reads at the same time read Google once and keep no error", async () => {
    const accountId = await connected({ listedHoursAgo: 25 });
    const google = reader(fullList());
    const slow = async (id: string) => (await new Promise((done) => setTimeout(done, 20)), google.read(id));
    const results = await Promise.all([refreshIfStale(accountId, NOW, slow), refreshList(accountId, NOW + 5, slow)]);
    assert.equal(google.calls.length, 1);
    assert.equal(results.filter((r) => r.ok).length, 1);
    assert.equal((await readAccountStatus(accountId, NOW + 10)).listError, null);
  });

  it("does not read a list that is less than 24 hours old", async () => {
    const accountId = await connected({ listedHoursAgo: 2 });
    const fresh = reader(fullList());
    const r = await refreshIfStale(accountId, NOW, fresh.read);
    assert.equal(!r.ok && r.reason, "fresh");
    assert.equal(fresh.calls.length, 0);
    assert.equal((await readAccountStatus(accountId, NOW)).stale, false);
  });

  it("a business in use under a user group stays in use when another account lists it again", async () => {
    const accountId = await connected();
    await refreshList(accountId, NOW, groupAndTeam(true));
    const team = (await readList(accountId)).locations.find((l) => l.googleAccount === "accounts/3");
    await saveSelection(accountId, [team?.id ?? ""]);
    await refreshList(accountId, NOW + HOUR, groupAndTeam(false));
    const active = await db.googleProfile.findMany({ where: { accountId, active: true }, select: { googleLocation: true } });
    assert.deepEqual(active.map((p) => p.googleLocation), ["accounts/3/locations/1"]);
    assert.equal((await readList(accountId)).usedItems, 1);
  });

  it("a copy under a user group that is not in use goes away when the other account answers again", async () => {
    const accountId = await connected();
    await refreshList(accountId, NOW, groupAndTeam(false));
    const shop = (await readList(accountId)).locations.find((l) => l.googleAccount === "accounts/2");
    await saveSelection(accountId, [shop?.id ?? ""]);
    await refreshList(accountId, NOW + HOUR, groupAndTeam(true));
    await refreshList(accountId, NOW + 2 * HOUR, groupAndTeam(false));
    assert.deepEqual((await readList(accountId)).locations.map((l) => [l.googleAccount, l.selected]), [["accounts/2", true]]);
  });

  const withCategories = (category: string, additionalCategories: string[]): BusinessList => ({
    ...fullList(),
    accounts: [account("accounts/2", "Shops Group", "LOCATION_GROUP", { locations: [{ ...location("accounts/2", 1), category, additionalCategories }], count: 1 })],
    total: 1,
  });
  const savedCategories = (accountId: string) => db.googleProfile.findFirstOrThrow({ where: { accountId, active: true }, select: { id: true, category: true, categoriesJson: true, updatedAt: true } });

  it("a business put in use starts with the additional categories Google listed", async () => {
    const accountId = await connected();
    await refreshList(accountId, NOW, reader(withCategories("Bakery", ["Cafe", "Cake shop"])).read);
    await saveSelection(accountId, (await readList(accountId)).locations.map((l) => l.id));
    const saved = await savedCategories(accountId);
    assert.deepEqual([saved.category, saved.categoriesJson], ["Bakery", '["Cafe","Cake shop"]']);
  });

  it("a business already in use gets the categories of each new list and keeps its own update time", async () => {
    const accountId = await connected();
    await refreshList(accountId, NOW, reader(withCategories("Bakery", [])).read);
    await saveSelection(accountId, (await readList(accountId)).locations.map((l) => l.id));
    const old = new Date(NOW - 72 * HOUR);
    await db.googleProfile.updateMany({ where: { accountId }, data: { updatedAt: old } });
    await refreshList(accountId, NOW + HOUR, reader(withCategories("Cafe", ["Bakery"])).read);
    const saved = await savedCategories(accountId);
    assert.deepEqual([saved.category, saved.categoriesJson, saved.updatedAt.getTime()], ["Cafe", '["Bakery"]', old.getTime()]);
  });

  it("a business listed before Google's additional categories were read keeps the ones it has", async () => {
    const accountId = await connected();
    await db.googleLocation.create({ data: { accountId, googleAccount: "accounts/2", accountName: "Shops Group", accountType: "LOCATION_GROUP", location: "locations/1", title: "Business 1", category: "Bakery" } });
    await db.googleProfile.create({ data: { accountId, name: "Business 1", source: "google_empresa", googleLocation: "accounts/2/locations/1", active: false, category: "Bakery", categoriesJson: '["Cafe"]' } });
    await saveSelection(accountId, (await readList(accountId)).locations.map((l) => l.id));
    assert.equal((await savedCategories(accountId)).categoriesJson, '["Cafe"]');
  });

  it("an old connection without an email keeps it unknown", async () => {
    const accountId = await connected();
    await refreshList(accountId, NOW, reader(fullList(), null).read);
    assert.equal((await readAccountStatus(accountId)).email, null);
  });
});
