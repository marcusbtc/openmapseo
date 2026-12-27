import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ACCOUNTS_URL, collectBusinesses, readInvitation } from "./locations-api";

const loc = (n: number) => ({ name: `locations/${n}`, title: `Business ${n}` });
const googleError = (failure: string, status: number) => Object.assign(new Error(`google ${status}`), { failure, status });

const ACCOUNTS = [
  { name: "accounts/1", accountName: "Ana Personal", type: "PERSONAL" },
  { name: "accounts/2", accountName: "Shops Group", type: "LOCATION_GROUP" },
  { name: "accounts/3", accountName: "Team", type: "USER_GROUP" },
  { name: "accounts/4", accountName: "Holding", type: "ORGANIZATION" },
  { name: "accounts/5", accountName: "Busy Group", type: "LOCATION_GROUP" },
  { name: "accounts/6", accountName: "Broken Group", type: "LOCATION_GROUP" },
];

const LOCATIONS: Record<string, Array<{ name: string; title: string }>> = {
  "accounts/1": [],
  "accounts/2": Array.from({ length: 150 }, (_, i) => loc(100 + i)),
  "accounts/3": [loc(100), loc(101), loc(9000)],
};

const FAILURES: Record<string, [string, number]> = {
  "accounts/4": ["forbidden", 403],
  "accounts/5": ["rateLimited", 429],
  "accounts/6": ["unavailable", 500],
};

const INVITATIONS = [
  { name: "accounts/1/invitations/a", role: "MANAGER", targetType: "LOCATIONS_ONLY", targetLocation: { locationName: "Lakeside Dental", address: "1 Lake Rd" } },
  { name: "accounts/1/invitations/b", role: "OWNER", targetType: "ACCOUNTS_ONLY", targetAccount: { name: "accounts/77", accountName: "Second Login Businesses" } },
];

function fakeGoogle(options: { expiredAt?: string } = {}) {
  const urls: string[] = [];
  const ask = async (url: string) => {
    urls.push(url);
    const u = new URL(url);
    const start = Number(u.searchParams.get("pageToken") ?? 0);
    if (u.pathname === new URL(ACCOUNTS_URL).pathname) {
      const page = ACCOUNTS.slice(start, start + 4);
      return { accounts: page, ...(start + 4 < ACCOUNTS.length ? { nextPageToken: String(start + 4) } : {}) };
    }
    const account = u.pathname.match(/accounts\/[\w-]+/)![0];
    if (account === options.expiredAt) throw googleError("expiredToken", 401);
    if (u.pathname.endsWith("/invitations")) {
      if (account !== "accounts/1") throw googleError("forbidden", 403);
      return start === 0 ? { invitations: [INVITATIONS[0]], nextPageToken: "1" } : { invitations: [INVITATIONS[1]] };
    }
    const failure = FAILURES[account];
    if (failure) throw googleError(...failure);
    const all = LOCATIONS[account] ?? [];
    const size = Number(u.searchParams.get("pageSize"));
    return { locations: all.slice(start, start + size), ...(start + size < all.length ? { nextPageToken: String(start + size) } : {}) };
  };
  return { ask, urls };
}

describe("every Google account behind the login", () => {
  it("lists all accounts, including empty ones and user groups, with a count or an error each", async () => {
    const g = fakeGoogle();
    const r = await collectBusinesses(g.ask);
    const byId = new Map(r.accounts.map((c) => [c.id, c]));
    assert.equal(r.accounts.length, 6);
    assert.deepEqual(byId.get("accounts/1")?.error, null);
    assert.equal(byId.get("accounts/1")?.count, 0);
    assert.equal(byId.get("accounts/2")?.count, 150);
    assert.deepEqual(byId.get("accounts/4")?.error, { code: "forbidden", status: 403 });
    assert.deepEqual(byId.get("accounts/5")?.error, { code: "rateLimited", status: 429 });
    assert.deepEqual(byId.get("accounts/6")?.error, { code: "unavailable", status: 500 });
  });

  it("reads user groups without repeating businesses already listed in another account", async () => {
    const r = await collectBusinesses(fakeGoogle().ask);
    const team = r.accounts.find((c) => c.id === "accounts/3");
    assert.ok(team);
    assert.equal(team.count, 3);
    assert.equal(team.shared, 2);
    assert.deepEqual(team.locations.map((l) => l.location), ["locations/9000"]);
    assert.equal(r.total, 151);
  });

  it("reads every page of accounts, locations and invitations", async () => {
    const g = fakeGoogle();
    const r = await collectBusinesses(g.ask);
    assert.equal(g.urls.filter((u) => u.startsWith(`${ACCOUNTS_URL}?`)).length, 2);
    assert.equal(g.urls.filter((u) => u.includes("accounts/2/locations")).length, 2);
    assert.equal(g.urls.filter((u) => u.includes("accounts/1/invitations")).length, 2);
    assert.deepEqual(r.invitations.map((i) => i.targetName), ["Lakeside Dental", "Second Login Businesses"]);
  });

  it("lists pending invitations and ignores a refusal quietly", async () => {
    const r = await collectBusinesses(fakeGoogle().ask);
    assert.deepEqual(r.invitationsReadFor, ["accounts/1"]);
    assert.deepEqual(r.invitations[0], { name: "accounts/1/invitations/a", googleAccount: "accounts/1", targetType: "LOCATION", targetName: "Lakeside Dental", address: "1 Lake Rd", role: "MANAGER" });
    assert.equal(r.invitations[1].targetType, "ACCOUNT");
    assert.equal(readInvitation({ name: "people/1" }, "accounts/1"), null);
  });

  it("an expired token stops the whole read instead of marking one account", async () => {
    await assert.rejects(() => collectBusinesses(fakeGoogle({ expiredAt: "accounts/2" }).ask), (e: unknown) => (e as { failure?: string }).failure === "expiredToken");
  });
});
