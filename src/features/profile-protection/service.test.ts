import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const requestStub = new URL("../account-api/request-stub.ts", import.meta.url).href;

registerHooks({
  resolve: (specifier, context, nextResolve) => {
    if (specifier === "next/headers") return nextResolve(requestStub, context);
    return nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context);
  },
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "protection-"));
const BASE = "http://127.0.0.1:3999/v1";
process.env.DATABASE_URL = `file:${path.join(directory, "protection.db")}`;
process.env.GOOGLE_BUSINESS_INFO_API_URL = BASE;
process.env.APP_SECRET = "s".repeat(40);
delete process.env.BILLING;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });

type Json = Record<string, unknown>;
type Call = { method: string; path: string; body: unknown };

const LOCATION: Json = {
  name: "locations/222",
  title: "Padaria Bella",
  phoneNumbers: { primaryPhone: "(11) 4000-1000" },
  websiteUri: "https://bella.example",
  storefrontAddress: { regionCode: "BR", addressLines: ["Rua A, 10"], locality: "São Paulo", administrativeArea: "SP" },
  categories: { primaryCategory: { name: "categories/gcid:bakery", displayName: "Bakery" } },
  regularHours: { periods: [{ openDay: "MONDAY", openTime: { hours: 8 }, closeDay: "MONDAY", closeTime: { hours: 18 } }] },
  profile: { description: "Fresh bread every day." },
  openInfo: { status: "OPEN" },
};

const ROOTS: Record<string, string> = { "profile.description": "profile", "openInfo.status": "openInfo" };

function fakeGoogle() {
  const state = {
    location: structuredClone(LOCATION),
    attributes: [{ name: "attributes/has_wifi", valueType: "BOOL", values: [true] }] as Json[],
    googleUpdated: null as null | { patch: Json; diffMask: string },
    fail: null as null | { status: number; body: unknown },
    delayMs: 0,
    calls: [] as Call[],
  };
  const respond = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
  async function handler(url: string, init: RequestInit = {}): Promise<Response> {
    const method = init.method ?? "GET";
    const parsed = new URL(url);
    const where = parsed.pathname.replace(/^\/v1/, "");
    const body = init.body ? (JSON.parse(String(init.body)) as Json) : null;
    state.calls.push({ method, path: `${where}${parsed.search}`, body });
    if (state.delayMs) await new Promise((resolve) => setTimeout(resolve, state.delayMs));
    if (method === "PATCH" && state.fail) return respond(state.fail.status, state.fail.body);
    if (method === "GET" && where === "/locations/222") return respond(200, { ...state.location, metadata: { hasGoogleUpdated: Boolean(state.googleUpdated) } });
    if (method === "GET" && where === "/locations/222/attributes") return respond(200, { name: "locations/222/attributes", attributes: state.attributes });
    if (method === "GET" && where === "/locations/222:getGoogleUpdated") {
      return respond(200, { location: { ...state.location, ...(state.googleUpdated?.patch ?? {}) }, diffMask: state.googleUpdated?.diffMask ?? "", pendingMask: "" });
    }
    if (method === "PATCH" && where === "/locations/222") {
      for (const mask of (parsed.searchParams.get("updateMask") ?? "").split(",")) {
        const key = ROOTS[mask] ?? mask;
        if (body && key in body) state.location[key] = body[key];
        else delete state.location[key];
      }
      state.googleUpdated = null;
      return respond(200, state.location);
    }
    if (method === "PATCH" && where === "/locations/222/attributes") {
      const names = (parsed.searchParams.get("attributeMask") ?? "").split(",");
      const sent = (body?.attributes as Json[]) ?? [];
      state.attributes = [...state.attributes.filter((a) => !names.includes(String(a.name))), ...sent];
      return respond(200, { attributes: state.attributes });
    }
    return respond(404, { error: { message: "not found" } });
  }
  const patches = () => state.calls.filter((c) => c.method === "PATCH");
  return { state, handler, patches };
}

let google = fakeGoogle();
globalThis.fetch = ((url: string | URL | Request, init?: RequestInit) => {
  const address = String(url instanceof Request ? url.url : url);
  if (address.startsWith(BASE)) return google.handler(address, init);
  return Promise.reject(new Error("The network is off in tests."));
}) as typeof fetch;

const { db } = await import("@/platform/db/db");
const { encryptSecret } = await import("@/platform/ai/vault");
const { locationFieldsClient } = await import("@/platform/google-business/location-fields-api");
const service = await import("./service");
const checks = await import("./checks");
const { protectionOverview } = await import("./overview");
const { liveDeps } = await import("./deps");
const { AUTO_RESTORE_DAILY_CAP, PERIOD_MS, utcDay } = await import("./model");
const { alertProtection } = await import("@/features/alerts/service");
const { actionByName } = await import("@/features/account-api/tools");
const { runAccountAction } = await import("@/features/account-api/run");
const { AccountApiError } = await import("@/features/account-api/failures");

type Deps = import("./deps").ProtectionDeps;
type Notice = Parameters<Deps["notify"]>[1][number];

after(() => rmSync(directory, { recursive: true, force: true }));

let serial = 0;
let clock = new Date("2026-12-16T12:00:00.000Z");

function deps(notices: Notice[] = [], realAlerts = false, sizes: number[] = []): Deps {
  return {
    now: () => clock,
    google: (_accountId, location, run) => run(locationFieldsClient({ token: "ya29.test", location, fetch: (u, i) => google.handler(String(u), i), base: BASE })),
    async notify(accountId, found) {
      notices.push(...found);
      sizes.push(found.length);
      if (realAlerts) await alertProtection(accountId, found);
    },
  };
}

async function account(balance: number) {
  serial += 1;
  google = fakeGoogle();
  await db.profileProtection.updateMany({ data: { status: "off" } });
  const created = await db.account.create({ data: { name: `Protection ${serial}` } });
  await db.creditBalance.create({ data: { accountId: created.id, balance } });
  await db.connectedAccount.create({
    data: { accountId: created.id, network: "GOOGLE_BUSINESS", encryptedToken: encryptSecret("ya29.protection-test-token-0000000000"), externalAccountId: "accounts/111/locations/222", displayName: "Padaria Bella", validatedAt: new Date() },
  });
  const profile = await db.googleProfile.create({ data: { accountId: created.id, name: "Padaria Bella", source: "google_empresa", googleLocation: "accounts/111/locations/222", favorite: true } });
  const other = await db.googleProfile.create({ data: { accountId: created.id, name: "Typed only", source: "manual" } });
  return { accountId: created.id, profileId: profile.id, otherProfileId: other.id };
}

const balanceOf = async (accountId: string) => (await db.creditBalance.findUnique({ where: { accountId } }))?.balance ?? 0;
const movements = (accountId: string) => db.creditMovement.findMany({ where: { accountId }, orderBy: { createdAt: "asc" } });
const openChanges = (profileId: string) => db.profileChange.findMany({ where: { profileId, status: { in: ["open", "failed"] } }, orderBy: { field: "asc" } });
const protectionRow = (accountId: string, profileId: string) => db.profileProtection.findUniqueOrThrow({ where: { accountId_profileId: { accountId, profileId } } });

function editPhoneAndHours() {
  google.state.location.phoneNumbers = { primaryPhone: "(11) 9999-0000" };
  google.state.location.regularHours = { periods: [{ openDay: "MONDAY", openTime: { hours: 10 }, closeDay: "MONDAY", closeTime: { hours: 14 } }] };
}

describe("profile protection: turning it on and the monthly charge", () => {
  it("charges the monthly price once, even when two turn-ons race, and saves the approved version", async () => {
    clock = new Date("2026-12-16T12:00:00.000Z");
    const { accountId, profileId } = await account(100);
    const [a, b] = await Promise.all([service.enableProtection(accountId, profileId, { autoRestore: false }, deps()), service.enableProtection(accountId, profileId, { autoRestore: false }, deps())]);
    assert.ok(a.ok && b.ok);
    assert.equal((a.ok ? a.charged : 0) + (b.ok ? b.charged : 0), 10);
    assert.equal(await balanceOf(accountId), 90);
    const ledger = await movements(accountId);
    assert.equal(ledger.length, 1);
    assert.equal(ledger[0]!.item, "monitorMes");
    assert.equal(ledger[0]!.credits, -10);
    const row = await protectionRow(accountId, profileId);
    assert.equal(row.status, "on");
    assert.equal(row.paidThrough?.getTime(), clock.getTime() + PERIOD_MS);
    const approved = JSON.parse(row.approvedJson) as Json;
    assert.deepEqual(approved.phone, { primaryPhone: "(11) 4000-1000", additionalPhones: [] });
    assert.deepEqual(approved.attributes, [{ name: "attributes/has_wifi", values: [true] }]);
    assert.equal(google.patches().length, 0);
  });

  it("uses the automatic restore price when it is on, and charges only the difference when it is turned on mid-period", async () => {
    const { accountId, profileId } = await account(100);
    const on = await service.enableProtection(accountId, profileId, { autoRestore: true }, deps());
    assert.ok(on.ok && on.charged === 12);
    const second = await account(100);
    await service.enableProtection(second.accountId, second.profileId, { autoRestore: false }, deps());
    const [x, y] = await Promise.all([service.setAutoRestore(second.accountId, second.profileId, true, deps()), service.setAutoRestore(second.accountId, second.profileId, true, deps())]);
    assert.ok(x.ok && y.ok);
    assert.equal(await balanceOf(second.accountId), 88);
    assert.deepEqual((await movements(second.accountId)).map((m) => [m.item, m.credits]), [["monitorMes", -10], ["protecaoMes", -2]]);
  });

  it("refuses to turn on without balance, and charges nothing to turn it on again inside a paid period", async () => {
    const poor = await account(5);
    const refused = await service.enableProtection(poor.accountId, poor.profileId, { autoRestore: false }, deps());
    assert.deepEqual(refused, { ok: false, code: "balance", balance: 5, needed: 10 });
    assert.equal(await db.profileProtection.count({ where: { accountId: poor.accountId } }), 0);
    const { accountId, profileId } = await account(100);
    await service.enableProtection(accountId, profileId, { autoRestore: false }, deps());
    await service.disableProtection(accountId, profileId);
    const again = await service.enableProtection(accountId, profileId, { autoRestore: false }, deps());
    assert.ok(again.ok && again.charged === 0);
    assert.equal(await balanceOf(accountId), 90);
  });

  it("does not renew while the Google connection is down", async () => {
    clock = new Date("2026-12-16T12:00:00.000Z");
    const { accountId, profileId } = await account(100);
    await service.enableProtection(accountId, profileId, { autoRestore: false }, deps());
    await db.connectedAccount.updateMany({ where: { accountId }, data: { validatedAt: null } });
    clock = new Date(clock.getTime() + PERIOD_MS + 60_000);
    const run = await checks.runProtectionChecks(deps());
    assert.equal(run.charged, 0);
    assert.equal(await balanceOf(accountId), 90);
    assert.equal((await protectionRow(accountId, profileId)).checkError, "no_google");
    clock = new Date("2026-12-16T12:00:00.000Z");
  });

  it("only protects profiles the Google connection manages", async () => {
    const { accountId, otherProfileId } = await account(100);
    assert.deepEqual(await service.enableProtection(accountId, otherProfileId, { autoRestore: false }, deps()), { ok: false, code: "no_profile" });
    const overview = await protectionOverview(accountId);
    assert.deepEqual(overview.profiles.map((p) => p.name), ["Padaria Bella"]);
  });

  it("renews every 30 days once per period, and pauses with an alert when the balance is short", async () => {
    clock = new Date("2026-12-16T12:00:00.000Z");
    const { accountId, profileId } = await account(25);
    await service.enableProtection(accountId, profileId, { autoRestore: false }, deps());
    const paidThrough = (await protectionRow(accountId, profileId)).paidThrough!;
    clock = new Date(paidThrough.getTime() + 60_000);
    const notices: Notice[] = [];
    const [r1, r2] = await Promise.all([checks.runProtectionChecks(deps(notices)), checks.runProtectionChecks(deps(notices))]);
    assert.equal(r1.charged + r2.charged, 10);
    const ledger = await movements(accountId);
    assert.deepEqual(ledger.map((m) => m.reference), [`protection:${profileId}:2026-12-16T12:00:00.000Z`, `protection:${profileId}:${paidThrough.toISOString()}`]);
    const renewed = await protectionRow(accountId, profileId);
    assert.equal(renewed.paidThrough?.getTime(), paidThrough.getTime() + PERIOD_MS);
    clock = new Date(renewed.paidThrough!.getTime() + 60_000);
    const third = await checks.runProtectionChecks(deps(notices));
    assert.equal(third.paused, 1);
    assert.equal(await balanceOf(accountId), 5);
    assert.equal((await protectionRow(accountId, profileId)).status, "paused");
    assert.deepEqual(notices.filter((n) => n.kind === "paused").map((n) => n.values), [{ name: "Padaria Bella", needed: 10, balance: 5 }]);
    assert.equal((await checks.runProtectionChecks(deps(notices))).due, 0);
    clock = new Date("2026-12-16T12:00:00.000Z");
  });
});

describe("profile protection: a renewal that meets another change of the same protection", () => {
  async function duringRenewal(change: (accountId: string, profileId: string) => Promise<unknown>, balance = 100) {
    clock = new Date("2026-12-16T12:00:00.000Z");
    const { accountId, profileId } = await account(balance);
    await service.enableProtection(accountId, profileId, { autoRestore: false }, deps());
    clock = new Date(clock.getTime() + PERIOD_MS + 60_000);
    const row = await protectionRow(accountId, profileId);
    const summary = await meanwhile(() => change(accountId, profileId), () => checks.checkProtection(row.id, deps()));
    return { accountId, profileId, summary };
  }

  async function meanwhile<T>(change: () => Promise<unknown>, run: () => Promise<T>): Promise<T> {
    const accounts = db.connectedAccount;
    const read = accounts.findUnique;
    let pending = true;
    Object.defineProperty(accounts, "findUnique", {
      configurable: true,
      value: async (...args: Parameters<typeof read>) => {
        const found = await read.apply(accounts, args);
        if (pending) {
          pending = false;
          await change();
        }
        return found;
      },
    });
    try {
      return await run();
    } finally {
      Object.defineProperty(accounts, "findUnique", { configurable: true, value: read });
      assert.equal(pending, false);
    }
  }

  it("charges nothing when the owner turns it off first", async () => {
    const { accountId, profileId, summary } = await duringRenewal((a, p) => service.disableProtection(a, p));
    assert.equal(summary.charged, 0);
    assert.equal(await balanceOf(accountId), 90);
    assert.equal((await protectionRow(accountId, profileId)).status, "off");
  });

  it("charges one month when the owner turns it off and on again first", async () => {
    const { accountId } = await duringRenewal(async (a, p) => {
      await service.disableProtection(a, p);
      await service.enableProtection(a, p, { autoRestore: false }, deps());
    });
    assert.deepEqual((await movements(accountId)).map((m) => m.credits), [-10, -10]);
    assert.equal(await balanceOf(accountId), 80);
  });

  it("charges the automatic restore price when the owner turns it on first", async () => {
    const { accountId, profileId } = await duringRenewal((a, p) => service.setAutoRestore(a, p, true, deps()));
    assert.deepEqual((await movements(accountId)).map((m) => [m.item, m.credits]), [["monitorMes", -10], ["protecaoMes", -12]]);
    assert.equal((await protectionRow(accountId, profileId)).periodItem, "protecaoMes");
  });

  it("leaves it off, not paused, when the owner turns it off and the balance is short", async () => {
    const { accountId, profileId } = await duringRenewal((a, p) => service.disableProtection(a, p), 15);
    assert.equal((await protectionRow(accountId, profileId)).status, "off");
    assert.equal(await balanceOf(accountId), 5);
  });
});

describe("profile protection: watching", () => {
  it("records each changed field with its source and raises one alert in the alerts system", async () => {
    const { accountId, profileId } = await account(100);
    await service.enableProtection(accountId, profileId, { autoRestore: false }, deps());
    editPhoneAndHours();
    google.state.googleUpdated = { patch: { title: "Padaria Bella Vista" }, diffMask: "title" };
    clock = new Date(clock.getTime() + 61 * 60_000);
    const notices: Notice[] = [];
    const run = await checks.runProtectionChecks(deps(notices, true));
    assert.equal(run.changes, 3);
    const changes = await openChanges(profileId);
    assert.deepEqual(changes.map((c) => [c.field, c.source]), [["hours", "manager"], ["phone", "manager"], ["title", "google"]]);
    assert.deepEqual(JSON.parse(changes.find((c) => c.field === "phone")!.beforeJson), { primaryPhone: "(11) 4000-1000", additionalPhones: [] });
    const alerts = await db.profileAlert.findMany({ where: { accountId, type: "protection" } });
    assert.equal(alerts.length, 1);
    assert.match(alerts[0]!.title, /Padaria Bella: .*(Phone|Hours).* changed on Google/);
    clock = new Date(clock.getTime() + 61 * 60_000);
    await checks.runProtectionChecks(deps(notices, true));
    assert.equal(await db.profileAlert.count({ where: { accountId, type: "protection" } }), 1);
    assert.equal((await openChanges(profileId)).length, 3);
  });

  it("closes a difference by itself when the profile goes back to the approved value", async () => {
    const { accountId, profileId } = await account(100);
    await service.enableProtection(accountId, profileId, { autoRestore: false }, deps());
    google.state.location.websiteUri = "https://other.example";
    clock = new Date(clock.getTime() + 61 * 60_000);
    await checks.runProtectionChecks(deps());
    assert.equal((await openChanges(profileId)).length, 1);
    google.state.location.websiteUri = "https://bella.example/";
    clock = new Date(clock.getTime() + 61 * 60_000);
    await checks.runProtectionChecks(deps());
    assert.equal((await openChanges(profileId)).length, 0);
    assert.equal(await db.profileChange.count({ where: { profileId, status: "cleared" } }), 1);
  });
});

describe("profile protection: keep and restore", () => {
  async function withChanges() {
    const ids = await account(100);
    await service.enableProtection(ids.accountId, ids.profileId, { autoRestore: false }, deps());
    editPhoneAndHours();
    clock = new Date(clock.getTime() + 61 * 60_000);
    await checks.runProtectionChecks(deps());
    const changes = await openChanges(ids.profileId);
    return { ...ids, hours: changes.find((c) => c.field === "hours")!, phone: changes.find((c) => c.field === "phone")! };
  }

  it("restores once under a double click: Google receives exactly one patch", async () => {
    const { accountId, phone } = await withChanges();
    google.state.delayMs = 30;
    const [a, b] = await Promise.all([service.restoreChange(accountId, phone.id, "owner", deps()), service.restoreChange(accountId, phone.id, "owner", deps())]);
    google.state.delayMs = 0;
    assert.equal(google.patches().length, 1);
    assert.deepEqual(google.patches()[0]!.body, { phoneNumbers: { primaryPhone: "(11) 4000-1000", additionalPhones: [] } });
    assert.ok(google.patches()[0]!.path.endsWith("updateMask=phoneNumbers"));
    assert.deepEqual([a, b].map((r) => (r.ok ? r.status : r.code)).sort(), ["busy", "restored"]);
    const third = await service.restoreChange(accountId, phone.id, "owner", deps());
    assert.deepEqual(third, { ok: true, status: "restored", patched: false });
    assert.equal(google.patches().length, 1);
    assert.deepEqual(google.state.location.phoneNumbers, { primaryPhone: "(11) 4000-1000", additionalPhones: [] });
  });

  it("does not write when the profile already matches the approved value", async () => {
    const { accountId, phone } = await withChanges();
    google.state.location.phoneNumbers = { primaryPhone: "(11) 4000-1000" };
    assert.deepEqual(await service.restoreChange(accountId, phone.id, "owner", deps()), { ok: true, status: "restored", patched: false });
    assert.equal(google.patches().length, 0);
  });

  it("shows Google's error and lets the owner try again", async () => {
    const { accountId, hours } = await withChanges();
    google.state.fail = { status: 400, body: { error: { code: 400, message: "Request contains an invalid argument.", status: "INVALID_ARGUMENT" } } };
    const failed = await service.restoreChange(accountId, hours.id, "owner", deps());
    assert.deepEqual(failed, { ok: false, code: "recusado", detail: "Request contains an invalid argument." });
    const row = await db.profileChange.findUniqueOrThrow({ where: { id: hours.id } });
    assert.equal(row.status, "failed");
    assert.equal(row.errorText, "Request contains an invalid argument.");
    google.state.fail = { status: 403, body: { error: { message: "The caller does not have permission" } } };
    assert.deepEqual(await service.restoreChange(accountId, hours.id, "owner", deps()), { ok: false, code: "permissao", detail: null });
    google.state.fail = null;
    assert.deepEqual(await service.restoreChange(accountId, hours.id, "owner", deps()), { ok: true, status: "restored", patched: true });
    assert.equal((await db.profileChange.findUniqueOrThrow({ where: { id: hours.id } })).attempts, 3);
  });

  it("keeping a change makes it the approved version, so the next check is quiet", async () => {
    const { accountId, profileId, hours } = await withChanges();
    assert.deepEqual(await service.keepChange(accountId, hours.id, "owner", deps()), { ok: true, status: "kept", patched: false });
    assert.deepEqual(await service.keepChange(accountId, hours.id, "owner", deps()), { ok: true, status: "kept", patched: false });
    const approved = JSON.parse((await protectionRow(accountId, profileId)).approvedJson) as Json;
    assert.deepEqual(approved.hours, google.state.location.regularHours);
    clock = new Date(clock.getTime() + 61 * 60_000);
    const run = await checks.runProtectionChecks(deps());
    assert.equal(run.changes, 0);
    assert.deepEqual((await openChanges(profileId)).map((c) => c.field), ["phone"]);
    assert.equal(google.patches().length, 0);
  });

  it("keeping or restoring a Google suggestion writes the chosen value to the profile", async () => {
    const { accountId, profileId } = await account(100);
    await service.enableProtection(accountId, profileId, { autoRestore: false }, deps());
    google.state.googleUpdated = { patch: { websiteUri: "https://google-guess.example" }, diffMask: "websiteUri" };
    clock = new Date(clock.getTime() + 61 * 60_000);
    await checks.runProtectionChecks(deps());
    const [suggestion] = await openChanges(profileId);
    assert.equal(suggestion?.source, "google");
    assert.deepEqual(await service.restoreChange(accountId, suggestion!.id, "owner", deps()), { ok: true, status: "restored", patched: true });
    assert.deepEqual(google.patches()[0]!.body, { websiteUri: "https://bella.example" });
    google.state.googleUpdated = { patch: { websiteUri: "https://google-guess.example" }, diffMask: "websiteUri" };
    clock = new Date(clock.getTime() + 61 * 60_000);
    await checks.runProtectionChecks(deps());
    const [again] = await openChanges(profileId);
    assert.deepEqual(await service.keepChange(accountId, again!.id, "owner", deps()), { ok: true, status: "kept", patched: true });
    assert.deepEqual(google.patches()[1]!.body, { websiteUri: "https://google-guess.example" });
    assert.equal(google.state.location.websiteUri, "https://google-guess.example");
  });
});

describe("profile protection: automatic restore", () => {
  it("leaves the edit alone that Google already showed when it was turned on, and restores a later one", async () => {
    const { accountId, profileId } = await account(200);
    google.state.googleUpdated = { patch: { websiteUri: "https://seen-by-google.example" }, diffMask: "websiteUri" };
    await service.enableProtection(accountId, profileId, { autoRestore: true }, deps());
    const { id } = await protectionRow(accountId, profileId);
    const quiet = await checks.checkProtection(id, deps());
    assert.deepEqual([quiet.checked, quiet.changes, google.patches().length], [true, 0, 0]);
    google.state.googleUpdated = { patch: { websiteUri: "https://other.example" }, diffMask: "websiteUri" };
    const later = await checks.checkProtection(id, deps());
    assert.deepEqual([later.changes, later.restored], [1, 1]);
    assert.equal(google.state.location.websiteUri, "https://seen-by-google.example");
  });

  it("restores in the next run, tells everything of a check at once, and stops at the daily cap", async () => {
    const { accountId, profileId } = await account(100);
    await service.enableProtection(accountId, profileId, { autoRestore: true }, deps());
    editPhoneAndHours();
    const notices: Notice[] = [];
    clock = new Date(clock.getTime() + 61 * 60_000);
    const sizes: number[] = [];
    const run = await checks.runProtectionChecks(deps(notices, false, sizes));
    assert.deepEqual(sizes, [3]);
    assert.equal(run.restored, 2);
    assert.equal(google.patches().length, 2);
    assert.equal((await openChanges(profileId)).length, 0);
    assert.deepEqual(notices.map((n) => n.kind), ["changed", "restored", "restored"]);
    await db.profileProtection.update({ where: { accountId_profileId: { accountId, profileId } }, data: { autoDay: utcDay(clock), autoCount: AUTO_RESTORE_DAILY_CAP } });
    google.state.location.title = "Someone else's name";
    clock = new Date(clock.getTime() + 61 * 60_000);
    const capped = await checks.runProtectionChecks(deps(notices));
    assert.equal(capped.restored, 0);
    assert.equal(google.patches().length, 2);
    assert.deepEqual((await openChanges(profileId)).map((c) => c.field), ["title"]);
    assert.equal(notices.filter((n) => n.kind === "cap").length, 1);
    clock = new Date(clock.getTime() + 61 * 60_000);
    await checks.runProtectionChecks(deps(notices));
    assert.equal(notices.filter((n) => n.kind === "cap").length, 2);
    assert.equal(new Set(notices.filter((n) => n.kind === "cap").map((n) => n.key)).size, 1);
  });

  it("reports a refused automatic restore with Google's text and retries it at most 3 times", async () => {
    const { accountId, profileId } = await account(100);
    await service.enableProtection(accountId, profileId, { autoRestore: true }, deps());
    google.state.location.title = "Wrong";
    google.state.fail = { status: 400, body: { error: { message: "Title is not allowed." } } };
    const notices: Notice[] = [];
    for (let i = 0; i < 5; i++) {
      clock = new Date(clock.getTime() + 61 * 60_000);
      await checks.runProtectionChecks(deps(notices));
    }
    google.state.fail = null;
    assert.equal(google.patches().length, 3);
    const failed = notices.filter((n) => n.kind === "restoreFailed");
    assert.equal(failed.length, 3);
    assert.deepEqual(failed[0]!.reason, { code: "recusado", detail: "Title is not allowed." });
  });
});

describe("profile protection: account API and roles", () => {
  async function keyFor(accountId: string, role: string | null, profiles: string[] = [], label = role) {
    const user = role ? await db.user.create({ data: { accountId, name: role, email: `${label}-${accountId}@example.com`, passwordHash: "x", role, emailNotifications: false } }) : null;
    for (const profileId of profiles) await db.profileAccess.create({ data: { userId: user!.id, profileId } });
    return db.accountApiKey.create({ data: { accountId, name: `key-${role}`, prefix: "omk_test", hash: `hash-${accountId}-${label}`, scopes: ["read", "write", "run", "billing"], createdById: user?.id ?? null } });
  }

  async function call(accountId: string, key: Awaited<ReturnType<typeof keyFor>>, name: string, args: Json = {}) {
    const action = actionByName(name);
    assert.ok(action, name);
    const data = await runAccountAction({ accountId, key, locked: false }, action, args);
    const parsed = action.output.safeParse(data);
    assert.ok(parsed.success, `${name} output: ${parsed.success ? "" : JSON.stringify(parsed.error.issues[0])}`);
    return data as Json;
  }

  async function failure(run: Promise<unknown>): Promise<string> {
    try {
      await run;
    } catch (e) {
      if (e instanceof AccountApiError) return `${e.status} ${e.code}`;
      throw e;
    }
    return "ok";
  }

  async function runTool(accountId: string, key: Awaited<ReturnType<typeof keyFor>>, name: string, args: Json = {}) {
    const action = actionByName(name)!;
    return (await action.run({ accountId, key, locked: false }, action.input.parse(args))) as Json;
  }

  it("lists, turns on, finds differences, restores and keeps through the API", async () => {
    clock = new Date();
    const { accountId, profileId } = await account(100);
    const owner = await keyFor(accountId, "dono");
    const listed = await call(accountId, owner, "list_protection");
    assert.equal(listed.connected, true);
    assert.deepEqual(listed.prices, { perMonth: 10, perMonthWithAutoRestore: 12, periodDays: 30, autoRestoresPerDay: AUTO_RESTORE_DAILY_CAP });
    const on = await call(accountId, owner, "enable_protection", { profile_id: profileId, idempotency_key: "enable-0001" });
    assert.equal(on.charged, 10);
    const replay = await call(accountId, owner, "enable_protection", { profile_id: profileId, idempotency_key: "enable-0001" });
    assert.equal(replay.charged, 10);
    assert.equal(await balanceOf(accountId), 90);
    editPhoneAndHours();
    await db.profileProtection.updateMany({ where: { accountId }, data: { checkedAt: new Date(Date.now() - 2 * 3_600_000) } });
    await checks.runProtectionChecks({ ...liveDeps(), notify: async () => {} });
    const changes = (await call(accountId, owner, "list_profile_changes", { profile_id: profileId })).changes as Json[];
    assert.deepEqual(changes.map((c) => c.field).sort(), ["hours", "phone"]);
    const phone = changes.find((c) => c.field === "phone")!;
    assert.deepEqual(phone.approved, ["(11) 4000-1000"]);
    assert.deepEqual(phone.current, ["(11) 9999-0000"]);
    const hours = changes.find((c) => c.field === "hours")!;
    const restored = await Promise.all([call(accountId, owner, "restore_profile_change", { change_id: phone.id }).catch((e) => e), call(accountId, owner, "restore_profile_change", { change_id: phone.id }).catch((e) => e)]);
    assert.equal(google.patches().length, 1);
    assert.ok(restored.some((r) => (r as Json).status === "restored"));
    assert.deepEqual(await call(accountId, owner, "keep_profile_change", { change_id: hours.id }), { status: "kept", googleUpdated: false });
    assert.deepEqual((await call(accountId, owner, "list_profile_changes", {})).changes, []);
    const all = (await call(accountId, owner, "list_profile_changes", { status: "all" })).changes as Json[];
    assert.deepEqual(all.map((c) => [c.field, c.status, c.resolvedBy]).sort(), [["hours", "kept", "api"], ["phone", "restored", "api"]]);
    const off = await call(accountId, owner, "disable_protection", { profile_id: profileId });
    assert.equal((off.protection as Json).status, "off");
  });

  it("works with the key of an owner or manager, and each tool keeps to what its person may see and change", async () => {
    clock = new Date();
    const { accountId, profileId } = await account(100);
    const analyst = await keyFor(accountId, "analista", [profileId]);
    const reader = await keyFor(accountId, "leitor", [profileId]);
    const outsider = await keyFor(accountId, "analista", [], "outsider");
    const manager = await keyFor(accountId, "gerente");
    assert.equal(await failure(call(accountId, analyst, "enable_protection", { profile_id: profileId })), "403 manager_only");
    assert.equal(await failure(call(accountId, reader, "disable_protection", { profile_id: profileId })), "403 manager_only");
    for (const name of ["enable_protection", "disable_protection", "check_protection"]) assert.equal(await failure(runTool(accountId, outsider, name, { profile_id: profileId })), "403 forbidden", name);
    await call(accountId, manager, "enable_protection", { profile_id: profileId });
    google.state.location.title = "Changed";
    await db.profileProtection.updateMany({ where: { accountId }, data: { checkedAt: new Date(Date.now() - 2 * 3_600_000) } });
    await checks.runProtectionChecks({ ...liveDeps(), notify: async () => {} });
    const [change] = (await runTool(accountId, reader, "list_profile_changes")).changes as Json[];
    assert.equal(await failure(call(accountId, analyst, "restore_profile_change", { change_id: change!.id })), "403 manager_only");
    assert.equal(await failure(runTool(accountId, reader, "restore_profile_change", { change_id: change!.id })), "403 forbidden");
    assert.equal(await failure(runTool(accountId, reader, "keep_profile_change", { change_id: change!.id })), "403 forbidden");
    assert.equal((await runTool(accountId, analyst, "restore_profile_change", { change_id: change!.id })).status, "restored");
    assert.equal(await failure(call(accountId, manager, "restore_profile_change", { change_id: "nope" })), "404 not_found");
    assert.deepEqual((await runTool(accountId, outsider, "list_protection")).profiles, []);
    assert.equal(await failure(runTool(accountId, outsider, "list_profile_changes", { profile_id: profileId })), "403 forbidden");
    const poor = await account(3);
    const poorOwner = await keyFor(poor.accountId, "dono");
    assert.equal(await failure(call(poor.accountId, poorOwner, "enable_protection", { profile_id: poor.profileId })), "402 insufficient_credits");
    assert.equal(await failure(call(poor.accountId, poorOwner, "enable_protection", { profile_id: poor.otherProfileId })), "404 no_profile");
  });
});
