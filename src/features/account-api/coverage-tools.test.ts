import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const requestStub = new URL("./request-stub.ts", import.meta.url).href;

registerHooks({
  resolve: (specifier, context, nextResolve) => {
    if (specifier === "next/headers") return nextResolve(requestStub, context);
    return nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context);
  },
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "account-api-coverage-"));
process.env.DATABASE_URL = `file:${path.join(directory, "app.db")}`;
for (const name of ["MONID_API_KEY", "DATAFORSEO_LOGIN", "DATAFORSEO_PASSWORD", "STRIPE_SECRET_KEY", "OPENMAPSEO_ADMINS"]) delete process.env[name];
globalThis.fetch = () => Promise.reject(new Error("The network is off in tests."));
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { actionByName, AccountApiError, parseInput } = await import("./tools");
const { runAccountAction } = await import("./run");
const { handleMcpMessages } = await import("./mcp");
const { generateAccountKey } = await import("./keys");
const { memoryReplayStore } = await import("./idempotency");

type Json = Record<string, unknown>;
type Key = Awaited<ReturnType<typeof db.accountApiKey.create>>;

let accountId = "";
let mainId = "";
let ownerId = "";
let managerId = "";
let analystId = "";
const keys: Record<string, Key> = {};
const replay = memoryReplayStore();

async function makeKey(name: string, createdById: string | null, scopes = ["read", "write", "run", "billing"]): Promise<Key> {
  const generated = generateAccountKey();
  keys[name] = await db.accountApiKey.create({ data: { accountId, name, prefix: generated.prefix, hash: generated.hash, scopes, createdById } });
  return keys[name]!;
}

async function call(name: string, args: Json = {}, key = keys.owner!): Promise<Json> {
  const action = actionByName(name);
  assert.ok(action, name);
  return (await runAccountAction({ accountId: key.accountId, key: { ...key, id: `${key.id}:${name}:${Math.random()}` }, locked: false }, action, args, replay)) as Json;
}

async function failure(run: Promise<unknown>): Promise<[number, string]> {
  try {
    await run;
  } catch (error) {
    if (error instanceof AccountApiError) return [error.status, error.code];
    throw error;
  }
  return [200, "ok"];
}

async function seedAgent(userId: string, name: string): Promise<string> {
  const clientId = `omsc_${name.toLowerCase()}`;
  const now = new Date();
  await db.authOAuthClient.create({ data: { clientId, name, redirectUris: JSON.stringify([`https://${name.toLowerCase()}.example.com/callback`]), createdAt: now, updatedAt: now } });
  await db.authOAuthRefreshToken.create({ data: { token: `rt-${name}`, clientId, userId, scopes: "read", expiresAt: new Date(Date.now() + 86_400_000), createdAt: now } });
  await db.authOAuthAccessToken.create({ data: { token: `at-${name}`, clientId, userId, scopes: "read", expiresAt: new Date(Date.now() + 3_600_000), createdAt: now } });
  const consent = await db.authOAuthConsent.create({ data: { clientId, userId, scopes: JSON.stringify(["read", "write"]), createdAt: now, updatedAt: now } });
  return consent.id;
}

before(async () => {
  const account = await db.account.create({ data: { name: "Coverage bakery" } });
  accountId = account.id;
  await db.creditBalance.create({ data: { accountId, balance: 50 } });
  await db.creditMovement.create({ data: { accountId, type: "ajuste", credits: 50, item: "ajuste:test", reference: "ajuste:test", balanceAfter: 50 } });
  mainId = (await db.googleProfile.create({ data: { accountId, name: "Main bakery", city: "Austin", address: "1 Main St, Austin", source: "manual", favorite: true, latitude: 30.2672, longitude: -97.7431, positionSource: "exact", googleLocation: "accounts/1/locations/1" } })).id;
  ownerId = (await db.user.create({ data: { accountId, name: "Olivia Owner", email: "owner@coverage.test", passwordHash: "unused", role: "dono", phone: "+1 512 555 0100" } })).id;
  managerId = (await db.user.create({ data: { accountId, name: "Max Manager", email: "manager@coverage.test", passwordHash: "unused", role: "gerente" } })).id;
  analystId = (await db.user.create({ data: { accountId, name: "Andy Analyst", email: "analyst@coverage.test", passwordHash: "unused", role: "analista" } })).id;
  await makeKey("owner", ownerId);
  await makeKey("manager", managerId);
  await makeKey("analyst", analystId);
  await makeKey("legacy", null);
});

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

describe("personal profile of the key's creator", () => {
  it("get_my_profile reads the person who created the key", async () => {
    const me = await call("get_my_profile");
    assert.deepEqual(me, { name: "Olivia Owner", email: "owner@coverage.test", phone: "+1 512 555 0100", emailNotifications: true, role: "owner" });
  });

  it("update_my_profile changes name, phone and email alerts, and only those sent", async () => {
    const changed = await call("update_my_profile", { name: "Olivia O.", email_notifications: false });
    assert.equal(changed.name, "Olivia O.");
    assert.equal(changed.phone, "+1 512 555 0100");
    assert.equal(changed.emailNotifications, false);
    const back = await call("update_my_profile", { name: "Olivia Owner", phone: "", email_notifications: true });
    assert.equal(back.phone, null);
    const row = await db.user.findUniqueOrThrow({ where: { id: ownerId } });
    assert.equal(row.name, "Olivia Owner");
    assert.equal(row.emailNotifications, true);
  });

  it("update_my_profile refuses a short name, a phone with too few digits, and an empty call", async () => {
    assert.deepEqual(await failure(call("update_my_profile", { name: "O" })), [400, "invalid_params"]);
    assert.deepEqual(await failure(call("update_my_profile", { phone: "12345" })), [400, "invalid_params"]);
    assert.deepEqual(await failure(call("update_my_profile", {})), [400, "invalid_params"]);
  });

  it("a key that no person created has no personal profile", async () => {
    assert.deepEqual(await failure(call("get_my_profile", {}, keys.legacy)), [403, "no_person"]);
    assert.deepEqual(await failure(call("update_my_profile", { name: "Nobody" }, keys.legacy)), [403, "no_person"]);
  });
});

describe("connected agents", () => {
  let ownerGrant = "";
  let managerGrant = "";

  before(async () => {
    ownerGrant = await seedAgent(ownerId, "Claude");
    managerGrant = await seedAgent(managerId, "Cursor");
  });

  it("list_connected_agents lists the agents with access, never a token", async () => {
    const listed = (await call("list_connected_agents")) as { agents: Array<Json> };
    assert.deepEqual(listed.agents.map((agent) => agent.name).sort(), ["Claude", "Cursor"]);
    const claude = listed.agents.find((agent) => agent.id === ownerGrant)!;
    assert.deepEqual(claude.scopes, ["read", "write"]);
    assert.deepEqual(claude.hosts, ["claude.example.com"]);
    assert.equal(claude.person, "Olivia Owner");
    assert.doesNotMatch(JSON.stringify(listed), /rt-|at-/);
  });

  it("an analyst key may not list or revoke agents", async () => {
    assert.deepEqual(await failure(call("list_connected_agents", {}, keys.analyst)), [403, "manager_only"]);
    assert.deepEqual(await failure(call("revoke_connected_agent", { id: managerGrant, confirm: true }, keys.analyst)), [403, "manager_only"]);
  });

  it("a manager may revoke only the agents they connected", async () => {
    assert.deepEqual(await failure(call("revoke_connected_agent", { id: ownerGrant, confirm: true }, keys.manager)), [403, "owner_only"]);
  });

  it("revoke_connected_agent needs confirm true, ends the agent's tokens and answers 404 after", async () => {
    assert.throws(() => parseInput(actionByName("revoke_connected_agent")!, { id: managerGrant }), (error: unknown) => error instanceof AccountApiError && error.status === 400);
    assert.equal(actionByName("revoke_connected_agent")!.destructive, true);
    const done = await call("revoke_connected_agent", { id: managerGrant, confirm: true }, keys.manager);
    assert.deepEqual(done, { id: managerGrant, revoked: true });
    assert.equal(await db.authOAuthConsent.count({ where: { id: managerGrant } }), 0);
    assert.equal(await db.authOAuthRefreshToken.count({ where: { clientId: "omsc_cursor", revoked: null } }), 0);
    assert.equal(await db.authOAuthAccessToken.count({ where: { clientId: "omsc_cursor", revoked: null } }), 0);
    assert.deepEqual(await failure(call("revoke_connected_agent", { id: managerGrant, confirm: true })), [404, "not_found"]);
  });
});

describe("review reply drafts of the all-profiles queue", () => {
  before(async () => {
    const base = { accountId, location: "accounts/1/locations/1", author: "Ana", stars: 5, text: "Great bread", reviewedAt: new Date(), syncedAt: new Date() };
    await db.profileReview.create({ data: { ...base, reviewName: "accounts/1/locations/1/reviews/a", state: "awaiting", draft: "Thank you, Ana!" } });
    await db.profileReview.create({ data: { ...base, reviewName: "accounts/1/locations/1/reviews/b", state: "published", googleReply: "Thanks", draft: "Thanks" } });
    await db.profileReview.create({ data: { ...base, reviewName: "accounts/9/locations/9/reviews/c", location: "accounts/9/locations/9", state: "awaiting", draft: "Other account" } });
  });

  it("discard_review_replies_bulk drops waiting drafts and leaves published replies and other businesses alone", async () => {
    const done = await call("discard_review_replies_bulk", { ids: ["accounts/1/locations/1/reviews/a", "accounts/1/locations/1/reviews/b", "accounts/9/locations/9/reviews/c"] });
    assert.deepEqual(done, { discarded: 1 });
    const rows = await db.profileReview.findMany({ where: { accountId }, orderBy: { reviewName: "asc" }, select: { state: true, draft: true } });
    assert.deepEqual(rows, [
      { state: "none", draft: null },
      { state: "published", draft: "Thanks" },
      { state: "awaiting", draft: "Other account" },
    ]);
  });

  it("a key whose creator may not write is refused", async () => {
    const viewer = (await db.user.create({ data: { accountId, name: "Vic Viewer", email: "viewer@coverage.test", passwordHash: "unused", role: "leitor" } })).id;
    const key = await makeKey("viewer", viewer);
    assert.deepEqual(await failure(call("discard_review_replies_bulk", { ids: ["accounts/1/locations/1/reviews/a"] }, key)), [403, "forbidden"]);
  });
});

describe("profile protection check now", () => {
  it("check_protection with no protected profile checks nothing", async () => {
    assert.deepEqual(await call("check_protection"), { checked: 0, changes: 0, creditsCharged: 0, errors: [] });
  });

  it("check_protection on a profile without protection answers 409 protection_off", async () => {
    await db.profileProtection.create({ data: { accountId, profileId: mainId, status: "off", approvedJson: "{}", approvedAt: new Date() } });
    assert.deepEqual(await failure(call("check_protection", { profile_id: mainId })), [409, "protection_off"]);
  });

  it("an analyst key is refused", async () => {
    assert.deepEqual(await failure(call("check_protection", {}, keys.analyst)), [403, "manager_only"]);
  });
});

describe("grid centre", () => {
  it("find_grid_center without address returns where the profile's grid centres", async () => {
    assert.deepEqual(await call("find_grid_center"), { profile: { id: mainId, name: "Main bakery" }, center: { latitude: 30.2672, longitude: -97.7431 }, source: "exact", address: "1 Main St, Austin", distanceKm: 0, withinReach: true });
  });

  it("find_grid_center with an address answers 502 when the address search fails", async () => {
    assert.deepEqual(await failure(call("find_grid_center", { address: "200 Congress Ave, Austin" })), [502, "lookup_failed"]);
  });
});

describe("billing portal link", () => {
  it("get_billing_portal_link answers 503 billing_off on a server that does not sell", async () => {
    assert.deepEqual(await failure(call("get_billing_portal_link")), [503, "billing_off"]);
  });

  it("billing actions refuse a key whose creator may not manage the account", async () => {
    for (const [name, args] of [["get_billing_portal_link", {}], ["create_checkout", { amount_usd: 10 }], ["cancel_subscription", {}]] as const) {
      assert.deepEqual(await failure(call(name, args, keys.analyst)), [403, "manager_only"], name);
    }
  });
});

describe("credit history CSV", () => {
  it("export_credit_movements_csv returns the app's file", async () => {
    const out = await call("export_credit_movements_csv");
    assert.match(String(out.filename), /^credits-\d{4}-\d{2}-\d{2}\.csv$/);
    const lines = String(out.csv).replace(/^\uFEFF/, "").trim().split(/\r?\n/);
    assert.equal(lines.length, 2);
    assert.match(lines[0]!, /^Date,Type,What,Profile,Credits,Balance after,Type code$/i);
    assert.match(lines[1]!, /,50,50,[a-z_]+$/);
  });

  it("the month filter and the manager rule apply", async () => {
    const out = await call("export_credit_movements_csv", { month: "2001-01" });
    assert.equal(out.filename, "credits-2001-01.csv");
    assert.equal(String(out.csv).replace(/^\uFEFF/, "").trim().split(/\r?\n/).length, 1);
    assert.deepEqual(await failure(call("export_credit_movements_csv", {}, keys.analyst)), [403, "manager_only"]);
  });

  it("MCP returns the CSV as text", async () => {
    const [reply] = (await handleMcpMessages({ accountId, key: keys.owner!, locked: false }, [{ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "export_credit_movements_csv", arguments: {} } }])) as Array<{ result: { content: Array<{ text: string }>; isError: boolean } }>;
    assert.equal(reply!.result.isError, false);
    assert.match(reply!.result.content[0]!.text, /Balance after/i);
  });
});

describe("Google connection with a pasted token", () => {
  it("needs confirm true and an owner or manager key", async () => {
    assert.throws(() => parseInput(actionByName("connect_google_with_token")!, { token: "x".repeat(40) }), (error: unknown) => error instanceof AccountApiError && error.status === 400);
    assert.equal(actionByName("connect_google_with_token")!.destructive, true);
    assert.deepEqual(await failure(call("connect_google_with_token", { token: "x".repeat(40), confirm: true }, keys.analyst)), [403, "manager_only"]);
  });

  it("a token that does not work stores nothing", async () => {
    const out = await call("connect_google_with_token", { token: "short", confirm: true });
    assert.equal(out.connected, false);
    assert.equal(typeof out.message, "string");
    assert.equal(await db.connectedAccount.count({ where: { accountId } }), 0);
  });
});
