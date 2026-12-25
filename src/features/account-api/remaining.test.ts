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
const directory = mkdtempSync(path.join(tmpdir(), "account-api-remaining-"));
process.env.DATABASE_URL = `file:${path.join(directory, "app.db")}`;
for (const name of ["DATAFORSEO_LOGIN", "DATAFORSEO_PASSWORD", "STRIPE_SECRET_KEY", "OPENMAPSEO_ADMINS", "OPENMAPSEO_EXTENSION_PRIVATE_KEY"]) delete process.env[name];
process.env.OAUTH_BASE_URL = "https://app.example.com";
globalThis.fetch = () => Promise.reject(new Error("The network is off in tests."));
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { actionByName, AccountApiError, parseInput } = await import("./tools");
const { runAccountAction } = await import("./run");
const { answerAccountRequest } = await import("./rest");
const { handleMcpMessages } = await import("./mcp");
const { mainBusinessId } = await import("@/features/businesses/main-id");
const { generateAccountKey } = await import("./keys");
const { memoryReplayStore } = await import("./idempotency");
const sharp = (await import("sharp")).default;
const STARTER_PACK = (await import("@/features/gbp/prices")).APPROVED_PACKS[0].id;

type Json = Record<string, unknown>;
type Key = Awaited<ReturnType<typeof db.accountApiKey.create>>;

let accountId = "";
let mainId = "";
let secondId = "";
let ownerId = "";
let analystId = "";
const keys: Record<string, Key> = {};
const bearer: Record<string, string> = {};

async function makeKey(name: string, createdById: string | null, scopes = ["read", "write", "run", "billing"], account = accountId): Promise<Key> {
  const generated = generateAccountKey();
  bearer[name] = generated.key;
  keys[name] = await db.accountApiKey.create({ data: { accountId: account, name, prefix: generated.prefix, hash: generated.hash, scopes, createdById } });
  return keys[name]!;
}

const replay = memoryReplayStore();

async function call(name: string, args: Json = {}, key = keys.owner!, locked = false): Promise<Json> {
  const action = actionByName(name);
  assert.ok(action, name);
  const sameKey = name === "list_api_keys" || name === "revoke_api_key";
  return (await runAccountAction({ accountId: key.accountId, key: { ...key, id: sameKey ? key.id : `${key.id}:${name}` }, locked }, action, args, replay)) as Json;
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

async function png(side: number): Promise<string> {
  const image = await sharp({ create: { width: side, height: side, channels: 3, background: { r: 200, g: 60, b: 40 } } }).png().toBuffer();
  return image.toString("base64");
}

before(async () => {
  const account = await db.account.create({ data: { name: "Remaining actions bakery" } });
  accountId = account.id;
  await db.creditMovement.create({ data: { accountId, type: "ajuste", credits: 50, item: "ajuste:test", reference: "ajuste:test", balanceAfter: 50 } });
  await db.creditBalance.create({ data: { accountId, balance: 50 } });
  mainId = (await db.googleProfile.create({ data: { accountId, name: "Main bakery", city: "Austin", source: "manual", favorite: true } })).id;
  secondId = (await db.googleProfile.create({ data: { accountId, name: "Second bakery", city: "Dallas", source: "manual" } })).id;
  ownerId = (await db.user.create({ data: { accountId, name: "Olivia Owner", email: "owner@remaining.test", passwordHash: "unused", role: "dono" } })).id;
  analystId = (await db.user.create({ data: { accountId, name: "Andy Analyst", email: "analyst@remaining.test", passwordHash: "unused", role: "analista" } })).id;
  await makeKey("owner", ownerId);
  await makeKey("analyst", analystId);
  await makeKey("legacy", null);
  await makeKey("readOnly", ownerId, ["read"]);
});

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

const VALID: Record<string, { input: Json; required: string | null }> = {
  set_main_profile: { input: { id: "p1" }, required: "id" },
  connect_profile: { input: { name: "Bakery", city: "Austin" }, required: null },
  get_extension_code: { input: {}, required: null },
  send_bug_report: { input: { what_happened: "The grid did not load at all.", where: "grid", how_often: "always" }, required: "what_happened" },
  get_checkout: { input: { id: "cs_test_abcdefghijkl" }, required: "id" },
  export_lead_search_csv: { input: { id: "s1" }, required: "id" },
  export_locations_csv: { input: {}, required: null },
  preview_google_listing: { input: { description: "Fresh bread" }, required: null },
  save_google_listing: { input: { description: "Fresh bread", signature: "sig", confirm: true }, required: "confirm" },
  import_google_services: { input: {}, required: null },
  preview_google_services: { input: {}, required: null },
  send_google_services: { input: { services: [{ name: "Bread" }], signature: "sig", confirm: true }, required: "confirm" },
  mark_reviews_seen: { input: {}, required: null },
  upload_post_photo: { input: { photo_base64: "aGVsbG8=" }, required: "photo_base64" },
  get_report_schedule: { input: {}, required: null },
  save_report_schedule: { input: { active: false }, required: "active" },
  send_report: { input: { id: "r1" }, required: "id" },
  build_all_reports: { input: {}, required: null },
  check_alerts: { input: {}, required: null },
  send_test_alert: { input: {}, required: null },
  test_connection: { input: { token: "short" }, required: "token" },
  disconnect_google: { input: { confirm: true }, required: "confirm" },
  list_api_keys: { input: {}, required: null },
  revoke_api_key: { input: { id: "k1" }, required: "id" },
  list_google_businesses: { input: {}, required: null },
  save_google_businesses: { input: { ids: [] }, required: "ids" },
  refresh_google_businesses: { input: {}, required: null },
  invite_team_member: { input: { email: "new@remaining.test", role: "viewer" }, required: "email" },
  revoke_team_invite: { input: { id: "i1" }, required: "id" },
  update_team_member: { input: { id: "u1", role: "viewer" }, required: "role" },
  remove_team_member: { input: { id: "u1" }, required: "id" },
  save_brand: { input: { name: "Agency" }, required: null },
  save_profile_brand: { input: { color: "#1F6E8C" }, required: null },
};

const NEW_ACTIONS = Object.keys(VALID);

describe("the remaining actions: schemas", () => {
  it("each exists and accepts its valid input", () => {
    assert.equal(NEW_ACTIONS.length, 33);
    for (const name of NEW_ACTIONS) assert.doesNotThrow(() => parseInput(actionByName(name)!, VALID[name]!.input), name);
  });

  it("each refuses a missing required field and an unknown field with 400", () => {
    for (const name of NEW_ACTIONS) {
      const action = actionByName(name)!;
      const { input, required } = VALID[name]!;
      if (required) {
        const { [required]: _dropped, ...rest } = input;
        assert.throws(() => parseInput(action, rest), (error: unknown) => error instanceof AccountApiError && error.status === 400, `${name} without ${required}`);
      }
      assert.throws(() => parseInput(action, { ...input, unknown_field: 1 }), (error: unknown) => error instanceof AccountApiError && error.status === 400 && /^unknown_field: Unknown field/.test(error.message), name);
    }
  });

  it("each answers 403 missing_scope to a key without its scope, before running", async () => {
    const none = { ...keys.readOnly!, scopes: [] };
    for (const name of NEW_ACTIONS) {
      const action = actionByName(name)!;
      const key = action.scope === "read" ? none : keys.readOnly!;
      const refused = await failure(runAccountAction({ accountId, key, locked: false }, { ...action, run: () => Promise.reject(new Error("ran")) }, VALID[name]!.input));
      assert.deepEqual(refused, [403, "missing_scope"], name);
    }
  });

  it("each answers 402 payment_required on a locked account, except get_checkout", async () => {
    for (const name of NEW_ACTIONS) {
      const action = actionByName(name)!;
      const answer = await failure(runAccountAction({ accountId, key: keys.owner!, locked: true }, { ...action, run: () => Promise.reject(new AccountApiError(418, "ran", name)) }, VALID[name]!.input));
      assert.deepEqual(answer, name === "get_checkout" ? [418, "ran"] : [402, "payment_required"], name);
    }
  });

  it("actions that change Google need confirm true, and the CSV actions say so", () => {
    for (const name of ["save_google_listing", "send_google_services", "disconnect_google"]) {
      assert.throws(() => parseInput(actionByName(name)!, { ...VALID[name]!.input, confirm: false }), (error: unknown) => error instanceof AccountApiError && error.status === 400, name);
      assert.equal(actionByName(name)!.destructive, true, name);
    }
    for (const name of ["export_lead_search_csv", "export_locations_csv"]) assert.equal(actionByName(name)!.format, "csv", name);
  });
});

describe("profiles: main business and connect", () => {
  it("set_main_profile moves the main profile, and Google actions refuse a profile that is not the connected business or has no Google link", async () => {
    const moved = await call("set_main_profile", { id: secondId });
    assert.deepEqual([moved.id, moved.main, moved.googleLinked], [secondId, true, false]);
    const profiles = (await call("list_profiles")).profiles as Array<{ id: string; main: boolean }>;
    assert.deepEqual(profiles.filter((p) => p.main).map((p) => p.id), [secondId]);
    assert.deepEqual(await failure(call("set_main_profile", { id: "not-here" })), [404, "no_profile"]);
    await db.connectedAccount.create({ data: { accountId, network: "GOOGLE_BUSINESS", externalAccountId: "accounts/1/locations/9", displayName: "Main bakery", encryptedToken: "x" } });
    await db.googleProfile.update({ where: { id: mainId }, data: { googleLocation: "accounts/1/locations/9" } });
    assert.deepEqual(await failure(call("get_google_listing", { profile_id: secondId })), [409, "no_google_link"]);
    assert.deepEqual(await failure(call("publish_google_post", { text: "Hi", confirm: true, profile_id: secondId })), [409, "other_business"]);
    const back = await call("set_main_profile", { id: mainId });
    assert.equal(back.googleLinked, true);
    await db.connectedAccount.deleteMany({ where: { accountId } });
    await db.googleProfile.update({ where: { id: mainId }, data: { googleLocation: null } });
  });

  it("set_main_profile is for the people who may use Make main in the app: owners and managers", async () => {
    await db.profileAccess.create({ data: { userId: analystId, profileId: mainId } });
    for (const id of [mainId, secondId]) assert.deepEqual(await failure(call("set_main_profile", { id }, keys.analyst)), [403, "manager_only"]);
    assert.equal(await mainBusinessId(accountId), mainId);
    await db.user.update({ where: { id: analystId }, data: { role: "gerente" } });
    assert.equal((await call("set_main_profile", { id: secondId }, keys.analyst)).main, true);
    await db.user.update({ where: { id: analystId }, data: { role: "analista" } });
    assert.equal((await call("set_main_profile", { id: mainId })).main, true);
  });

  it("connect_profile adds a profile without the paid lookup, leaves the main one as it was, and a repeated key adds it once", async () => {
    const before = await db.googleProfile.count({ where: { accountId } });
    const input = { name: "Corner bakery", city: "Austin", idempotency_key: "connect-profile-1" };
    const first = await call("connect_profile", input);
    const again = await call("connect_profile", input);
    assert.deepEqual(again, first);
    assert.deepEqual([first.name, first.main, first.lookupFailed, first.creditsCharged], ["Corner bakery", false, false, 0]);
    assert.equal(await mainBusinessId(accountId), mainId);
    assert.equal(await db.googleProfile.count({ where: { accountId } }), before + 1);
    assert.deepEqual(await failure(call("connect_profile", { name: "x" })), [400, "invalid_params"]);
    assert.deepEqual(await failure(call("connect_profile", { maps_link: "https://example.com/not-maps" })), [400, "invalid_params"]);
  });

  it("connect_profile makes the first profile of the account the main one", async () => {
    await db.googleProfile.updateMany({ where: { accountId }, data: { active: false } });
    const only = await call("connect_profile", { name: "Only bakery", city: "Austin", idempotency_key: "connect-profile-2" });
    assert.deepEqual([only.main, await mainBusinessId(accountId)], [true, only.id]);
    await db.googleProfile.update({ where: { id: String(only.id) }, data: { active: false, favorite: false } });
    await db.googleProfile.updateMany({ where: { accountId, id: { not: String(only.id) } }, data: { active: true } });
    await call("set_main_profile", { id: mainId });
  });
});

describe("Google listing and services without a Google connection", () => {
  before(() => db.googleProfile.update({ where: { id: mainId }, data: { googleLocation: "accounts/1/locations/9" } }));
  after(() => db.googleProfile.update({ where: { id: mainId }, data: { googleLocation: null } }));

  it("preview returns the edit and a signature; save checks confirm and signature before Google", async () => {
    const preview = await call("preview_google_listing", { description: " Fresh bread daily ", hours: [{ day: "MONDAY", opens: "08:00", closes: "18:00" }] });
    assert.deepEqual(preview.edit, { description: "Fresh bread daily", hours: [{ day: "MONDAY", opens: "08:00", closes: "18:00" }] });
    assert.equal(typeof preview.signature, "string");
    assert.deepEqual(await failure(call("preview_google_listing", {})), [400, "invalid_params"]);
    assert.deepEqual(await failure(call("preview_google_listing", { hours: [{ day: "MONDAY", opens: "08:00", closes: "12:00" }, { day: "MONDAY", opens: "11:00", closes: "14:00" }] })), [400, "invalid_params"]);
    const input = { description: " Fresh bread daily ", hours: [{ day: "MONDAY", opens: "08:00", closes: "18:00" }] };
    assert.deepEqual(await failure(call("save_google_listing", { ...input, signature: "forged", confirm: true })), [409, "confirmation_failed"]);
    assert.deepEqual(await failure(call("save_google_listing", { ...input, signature: preview.signature, confirm: true })), [503, "google_not_connected"]);
    assert.deepEqual(await failure(call("preview_google_listing", { description: "x" }, keys.legacy)).then((r) => r[0]), 200);
  });

  it("import, preview and send of services need the connection", async () => {
    assert.deepEqual(await failure(call("import_google_services")), [503, "google_not_connected"]);
    assert.deepEqual(await failure(call("preview_google_services")), [503, "google_not_connected"]);
    assert.deepEqual(await failure(call("send_google_services", { services: [{ name: "Bread" }], signature: "forged", confirm: true })), [409, "confirmation_failed"]);
  });
});

describe("reviews and the post calendar", () => {
  before(async () => {
    const { applyAccount } = await import("@/features/reviews/account");
    const { ingest } = await import("@/features/reviews/machine");
    await applyAccount(accountId, (state) =>
      ingest(state, [
        { id: "review-a", autor: "Ann", estrelas: 5, texto: "Great bread", criadaEm: "2026-12-01T10:00:00Z", respostaGoogle: null },
        { id: "review-b", autor: "Bob", estrelas: 4, texto: "Good coffee", criadaEm: "2026-12-02T10:00:00Z", respostaGoogle: null },
      ]).estado,
    );
  });

  it("mark_reviews_seen clears changed=true, for a list of ids or for all", async () => {
    assert.equal((await call("list_reviews", { changed: true })).total, 2);
    assert.equal((await call("mark_reviews_seen", { ids: ["review-b"] })).marked, 1);
    assert.equal((await call("list_reviews", { changed: true })).total, 1);
    assert.equal((await call("mark_reviews_seen")).marked, 1);
    assert.equal((await call("list_reviews", { changed: true })).total, 0);
  });

  it("upload_post_photo stores a JPEG and returns its https address, with the app's limits", async () => {
    const photo = await png(400);
    const first = await call("upload_post_photo", { photo_base64: `data:image/png;base64,${photo}`, idempotency_key: "photo-upload-1" });
    assert.match(String(first.url), /^https:\/\/app\.example\.com\/api\/uploads\/posts\/photo-[\w-]+\.jpg$/);
    assert.deepEqual(await call("upload_post_photo", { photo_base64: photo, idempotency_key: "photo-upload-1" }), first);
    assert.equal(await db.storedFile.count({ where: { path: { startsWith: "posts/" } } }), 1);
    assert.deepEqual(await failure(call("upload_post_photo", { photo_base64: await png(100) })), [400, "invalid_params"]);
    assert.deepEqual(await failure(call("upload_post_photo", { photo_base64: Buffer.from("not an image at all").toString("base64") })), [400, "invalid_params"]);
    assert.deepEqual(await failure(call("upload_post_photo", { photo_base64: "%%%" })), [400, "invalid_params"]);
    const tooBig = "A".repeat(Math.ceil((5.5 * 1024 * 1024) / 3) * 4 + 200);
    assert.throws(() => parseInput(actionByName("upload_post_photo")!, { photo_base64: tooBig }), (error: unknown) => error instanceof AccountApiError && error.status === 400);
  });
});

describe("reports and alerts", () => {
  it("saves and reads the monthly schedule and refuses a bad address", async () => {
    assert.equal((await call("get_report_schedule")).schedule, null);
    const saved = await call("save_report_schedule", { active: true, emails: ["client@example.com"], day: 5, language: "pt-BR" });
    assert.deepEqual({ ...(saved.schedule as Json), nextAt: undefined }, { active: true, emails: ["client@example.com"], day: 5, language: "pt-BR", nextAt: undefined, hideNextSteps: false });
    assert.deepEqual(((await call("get_report_schedule", { profile_id: mainId })) as { schedule: Json }).schedule.emails, ["client@example.com"]);
    const hidden = await call("save_report_schedule", { active: true, emails: ["client@example.com"], day: 5, language: "pt-BR", hide_next_steps: true });
    assert.equal((hidden.schedule as Json).hideNextSteps, true);
    const kept = await call("save_report_schedule", { active: true, emails: ["client@example.com"], day: 6, language: "pt-BR" });
    assert.equal((kept.schedule as Json).hideNextSteps, true);
    assert.deepEqual(await failure(call("save_report_schedule", { active: true, emails: ["not-an-email"] })), [400, "invalid_params"]);
    assert.deepEqual(await failure(call("save_report_schedule", { active: true, emails: [] })), [400, "invalid_params"]);
    assert.deepEqual(await failure(call("save_report_schedule", { active: false, profile_id: "nope" })), [404, "no_profile"]);
  });

  it("builds every report at once, once per idempotency_key, and emails one", async () => {
    const built = await call("build_all_reports", { idempotency_key: "build-all-1" });
    const profiles = await db.googleProfile.count({ where: { accountId, active: true } });
    assert.equal(built.built, profiles);
    assert.deepEqual(await call("build_all_reports", { idempotency_key: "build-all-1" }), built);
    const reportOfSecond = (built.reports as Array<{ id: string; profileId: string }>).find((r) => r.profileId === secondId)!;
    assert.deepEqual(await failure(call("send_report", { id: reportOfSecond.id })), [409, "no_recipients"]);
    const reportOfMain = (built.reports as Array<{ id: string; profileId: string }>).find((r) => r.profileId === mainId)!;
    const sent = await failure(call("send_report", { id: reportOfMain.id }));
    assert.ok(sent[0] === 200 || sent[1] === "email_off" || sent[1] === "email_failed", sent.join(" "));
    assert.deepEqual(await failure(call("send_report", { id: "nope" })), [404, "not_found"]);
  });

  it("checks alerts and sends a test alert, at most once every two minutes, with an owner or manager key only", async () => {
    const checked = await call("check_alerts");
    assert.equal(checked.profiles, 0);
    const tested = await call("send_test_alert");
    assert.ok(Array.isArray(tested.sentBy));
    assert.deepEqual(await failure(call("send_test_alert")), [429, "too_soon"]);
    assert.deepEqual(await failure(call("check_alerts", {}, keys.analyst)), [403, "manager_only"]);
    assert.deepEqual(await failure(call("send_test_alert", {}, keys.legacy)), [403, "manager_only"]);
  });

  it("list_alerts keeps only the email channel of an alert that also went out by the old WhatsApp channel", async () => {
    await db.profileAlert.create({ data: { accountId, type: "avaliacao_negativa", severity: "alto", title: "2 stars from Ann", key: "legacy-whatsapp", sentVia: "email,whatsapp" } });
    await db.profileAlert.create({ data: { accountId, type: "ficha", severity: "alto", title: "Listing edited", key: "legacy-whatsapp-only", sentVia: "whatsapp" } });
    const { alerts } = (await call("list_alerts")) as { alerts: Array<{ title: string; sentVia: string[] }> };
    const sentVia = Object.fromEntries(alerts.map((alert) => [alert.title, alert.sentVia]));
    assert.deepEqual(sentVia["2 stars from Ann"], ["email"]);
    assert.deepEqual(sentVia["Listing edited"], []);
  });
});

describe("connections, keys and Google businesses", () => {
  it("test_connection checks a token without storing it; disconnect needs a connection and confirm", async () => {
    const tested = await call("test_connection", { token: "short" });
    assert.equal(tested.ok, false);
    assert.equal(await db.connectedAccount.count({ where: { accountId } }), 0);
    assert.deepEqual(await failure(call("disconnect_google", { confirm: true })), [503, "google_not_connected"]);
    await db.connectedAccount.create({ data: { accountId, network: "GOOGLE_BUSINESS", externalAccountId: "accounts/1/locations/9", displayName: "Main bakery", encryptedToken: "x" } });
    assert.deepEqual(await failure(call("disconnect_google", { confirm: true }, keys.analyst)), [403, "manager_only"]);
    assert.equal((await call("disconnect_google", { confirm: true })).disconnected, true);
    assert.equal(await db.connectedAccount.count({ where: { accountId } }), 0);
  });

  it("lists keys without secrets, and a key with no recorded person may revoke itself but not another one", async () => {
    const listed = (await call("list_api_keys")).keys as Array<Json>;
    assert.ok(listed.some((k) => k.id === keys.owner!.id && k.current === true));
    const text = JSON.stringify(listed);
    for (const name of Object.keys(bearer)) assert.ok(!text.includes(bearer[name]!), name);
    assert.ok(!text.includes(keys.owner!.hash));
    assert.deepEqual(Object.keys(listed[0]!).sort(), ["createdAt", "current", "id", "lastUsedAt", "name", "prefix", "scopes"]);
    const spare = await makeKey("spare", null);
    for (const key of [spare, keys.analyst!]) assert.deepEqual(await failure(call("revoke_api_key", { id: keys.owner!.id }, key)), [403, "manager_only"], key.name);
    assert.deepEqual(await call("revoke_api_key", { id: spare.id }, spare), { id: spare.id, revoked: true });
    const response = await answerAccountRequest(new Request("http://localhost/api/account/v1/credits", { headers: { authorization: `Bearer ${bearer.spare}` } }), ["credits"]);
    assert.equal(response.status, 401);
    assert.deepEqual(await failure(call("revoke_api_key", { id: "nope" })), [404, "not_found"]);
  });

  it("lists, saves and refreshes the Google businesses", async () => {
    assert.deepEqual(await call("list_google_businesses"), { listedAt: null, inUse: 0, businesses: [] });
    assert.deepEqual(await failure(call("save_google_businesses", { ids: [] })), [503, "google_not_connected"]);
    assert.deepEqual(await failure(call("refresh_google_businesses")), [503, "google_not_connected"]);
    assert.deepEqual(await failure(call("list_google_businesses", {}, keys.legacy)), [403, "manager_only"]);
  });
});

describe("team, owner key only", () => {
  it("invites, refuses a second invite of a member, revokes, changes and removes a member", async () => {
    const invite = await call("invite_team_member", { email: "Newbie@remaining.test", role: "viewer", profile_ids: [mainId], idempotency_key: "invite-1" });
    assert.deepEqual([invite.email, invite.role, invite.emailed], ["newbie@remaining.test", "viewer", false]);
    assert.match(String(invite.link), /\/invite\/[\w-]{20,}$/);
    assert.deepEqual(await call("invite_team_member", { email: "Newbie@remaining.test", role: "viewer", profile_ids: [mainId], idempotency_key: "invite-1" }), invite);
    assert.deepEqual(await failure(call("invite_team_member", { email: "analyst@remaining.test", role: "viewer", profile_ids: [mainId] })), [409, "already_member"]);
    assert.deepEqual(await failure(call("invite_team_member", { email: "x@remaining.test", role: "viewer" })), [400, "invalid_params"]);
    assert.deepEqual(await call("revoke_team_invite", { id: invite.id }), { id: invite.id, revoked: true });
    assert.deepEqual(await failure(call("revoke_team_invite", { id: invite.id })), [404, "not_found"]);
    const changed = await call("update_team_member", { id: analystId, role: "viewer", profile_ids: [secondId] });
    assert.deepEqual([changed.role, changed.profileIds], ["viewer", [secondId]]);
    assert.deepEqual(await failure(call("update_team_member", { id: ownerId, role: "viewer" })), [409, "own_user"]);
    const extra = await db.user.create({ data: { accountId, name: "Temp", email: "temp@remaining.test", passwordHash: "unused", role: "leitor" } });
    assert.deepEqual(await call("remove_team_member", { id: extra.id }), { id: extra.id, removed: true });
    assert.deepEqual(await failure(call("remove_team_member", { id: extra.id })), [404, "not_found"]);
    await db.user.update({ where: { id: analystId }, data: { role: "analista" } });
  });

  it("refuses every team action to a key whose creator is not an owner, or that has no creator", async () => {
    const manager = await db.user.create({ data: { accountId, name: "Mia Manager", email: "manager@remaining.test", passwordHash: "unused", role: "gerente" } });
    const managerKey = await makeKey("manager", manager.id);
    for (const key of [keys.analyst!, keys.legacy!, managerKey]) {
      for (const [name, input] of [["invite_team_member", { email: "z@remaining.test", role: "owner" }], ["revoke_team_invite", { id: "i1" }], ["update_team_member", { id: analystId, role: "owner" }], ["remove_team_member", { id: analystId }]] as const) {
        assert.deepEqual(await failure(call(name, input, key)), [403, "owner_only"], `${key.name} ${name}`);
      }
    }
  });
});

describe("brand, extension, bug report", () => {
  it("save_brand changes only the fields sent and stores a base64 logo with the app's limits", async () => {
    const first = await call("save_brand", { name: "Bakery Agency", color: "#112233", footer: "Made with care" });
    assert.deepEqual([first.name, first.color, first.footer, first.logoUrl], ["Bakery Agency", "#112233", "Made with care", null]);
    const withLogo = await call("save_brand", { logo_base64: await png(300) });
    assert.match(String(withLogo.logoUrl), /\/api\/uploads\/marca\/logo-/);
    assert.deepEqual([withLogo.name, withLogo.color, withLogo.footer], ["Bakery Agency", "#112233", "Made with care"]);
    const linked = await call("save_brand", { logo_url: "https://cdn.example.com/logo.png" });
    assert.equal(linked.logoUrl, "https://cdn.example.com/logo.png");
    assert.equal(await db.storedFile.count({ where: { path: { startsWith: "marca/" } } }), 0);
    assert.equal((await call("save_brand", { remove_logo: true })).logoUrl, null);
    assert.deepEqual(await failure(call("save_brand", { color: "blue" })), [400, "invalid_params"]);
    assert.deepEqual(await failure(call("save_brand", { logo_base64: Buffer.from("plain text, not an image").toString("base64") })), [400, "invalid_params"]);
    assert.deepEqual(await failure(call("save_brand", { logo_url: "http://cdn.example.com/logo.png" })), [400, "invalid_params"]);
    assert.deepEqual(await failure(call("save_brand", { name: "X Y" }, keys.analyst)), [403, "manager_only"]);
  });

  it("save_profile_brand changes only the fields sent, on the profile named", async () => {
    const first = await call("save_profile_brand", { profile_id: secondId, color: "#1f6e8c", image_style: "Natural light", logo_base64: await png(300) });
    assert.deepEqual([first.name, first.color, first.accent, first.imageStyle, first.usedOnReports], ["Second bakery", "#1F6E8C", null, "Natural light", false]);
    const photo = await call("save_profile_brand", { profile_id: secondId, use_on_reports: true, add_reference_base64: await png(300) });
    assert.deepEqual([photo.color, photo.logoUrl, photo.usedOnReports, (photo.referencePhotos as string[]).length], ["#1F6E8C", first.logoUrl, true, 1]);
    assert.deepEqual((await call("get_profile_brand", { profile_id: secondId })).referencePhotos, photo.referencePhotos);
    assert.equal((await call("get_profile_brand", {})).color, null);
    const cleared = await call("save_profile_brand", { profile_id: secondId, color: "", remove_reference: (photo.referencePhotos as string[])[0] });
    assert.deepEqual([cleared.color, cleared.referencePhotos], [null, []]);
    assert.deepEqual(await failure(call("save_profile_brand", { profile_id: secondId, color: "blue" })), [400, "invalid_params"]);
    assert.deepEqual(await failure(call("save_profile_brand", { profile_id: secondId, image_style: "A cup with the Starbucks logo" })), [400, "invalid_params"]);
    assert.deepEqual(await failure(call("save_profile_brand", { profile_id: "missing", color: "#112233" })), [404, "no_profile"]);
    assert.deepEqual(await failure(call("save_profile_brand", { profile_id: secondId, color: "#112233" }, keys.analyst)), [403, "manager_only"]);
  });

  it("get_extension_code follows the app's rule: closed before a purchase, and no code without the server key", async () => {
    assert.deepEqual(await failure(call("get_extension_code")), [403, "forbidden"]);
    await db.creditMovement.create({ data: { accountId, type: "recarga", credits: 350, item: STARTER_PACK, reference: "recarga:test", balanceAfter: 400 } });
    assert.deepEqual(await failure(call("get_extension_code")), [503, "not_configured"]);
  });

  it("send_bug_report validates the report and needs an administrator address", async () => {
    assert.deepEqual(await failure(call("send_bug_report", { what_happened: "short", where: "grid", how_often: "once" })), [400, "invalid_params"]);
    assert.deepEqual(await failure(call("send_bug_report", VALID.send_bug_report!.input)), [503, "not_configured"]);
  });
});

describe("buying from an agent", () => {
  it("get_checkout reports a credited checkout as paid, hides another account's, and needs Stripe for an open one", async () => {
    await db.stripeEvent.create({ data: { eventId: "evt_test_paid_1", sessionId: "cs_test_paidsession0001", accountId, packId: STARTER_PACK, credits: 350 } });
    const paid = await call("get_checkout", { id: "cs_test_paidsession0001" }, keys.owner, true);
    assert.deepEqual([paid.status, paid.creditsAdded, paid.creditsLanded, paid.expiresAt], ["paid", 350, true, null]);
    assert.equal(typeof paid.balance, "number");
    const other = await db.account.create({ data: { name: "Other account" } });
    await db.stripeEvent.create({ data: { eventId: "evt_test_other_1", sessionId: "cs_test_othersession001", accountId: other.id, packId: STARTER_PACK, credits: 350 } });
    assert.deepEqual(await failure(call("get_checkout", { id: "cs_test_othersession001" })), [404, "not_found"]);
    assert.deepEqual(await failure(call("get_checkout", { id: "cs_test_opensession0001" })), [503, "billing_off"]);
    assert.deepEqual(await failure(call("get_checkout", { id: "nope" })), [400, "invalid_params"]);
    assert.throws(() => parseInput(actionByName("get_checkout")!, { id: "cs_test_opensession0001", wait_seconds: 31 }), (error: unknown) => error instanceof AccountApiError && error.status === 400);
  });

  it("create_checkout declares the QR code, fee and expiry, and the QR helper encodes the link", async () => {
    const output = actionByName("create_checkout")!.output as unknown as { shape: Record<string, unknown> };
    for (const field of ["url", "sessionId", "totalUsdCents", "feePercent", "expiresAt", "qrSvg", "qrPngDataUrl"]) assert.ok(field in output.shape, field);
    const { checkoutQr } = await import("@/features/billing/stripe/checkout-qr");
    const qr = await checkoutQr("https://checkout.stripe.com/c/pay/cs_test_example");
    assert.match(qr.svg, /^<svg[\s\S]*<\/svg>\s*$/);
    assert.match(qr.pngDataUrl, /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/);
    const image = actionByName("create_checkout")!.image!({ qrPngDataUrl: qr.pngDataUrl });
    assert.equal(image, qr.pngDataUrl);
  });

  it("a key made while the account is locked reaches only the buying actions, and everything once the first payment lands", async () => {
    const locked = await db.account.create({ data: { name: "Fresh account" } });
    const owner = await db.user.create({ data: { accountId: locked.id, name: "New Owner", email: "fresh@remaining.test", passwordHash: "unused", role: "dono" } });
    const { createAccountKey } = await import("./keys");
    const created = await createAccountKey(locked.id, owner.id, "agent", ["read", "write", "run", "billing"]);
    assert.ok(created.ok);
    const ask = (route: string) => answerAccountRequest(new Request(`http://localhost/api/account/v1${route}`, { headers: { authorization: `Bearer ${created.key}` } }), route.split("/").filter(Boolean));
    const account = (await (await ask("/")).json()) as { locked: boolean; nextSteps: string[]; actions: Array<{ name: string }> };
    assert.equal(account.locked, true);
    assert.deepEqual(account.actions.map((a) => a.name).sort(), ["create_checkout", "get_account", "get_checkout", "get_credits", "list_credit_packs"]);
    assert.ok(account.nextSteps.join(" ").includes("get_checkout"));
    assert.equal((await ask("/profiles")).status, 402);
    assert.equal((await ask("/credit-packs")).status, 200);
    await db.creditMovement.create({ data: { accountId: locked.id, type: "recarga", credits: 350, item: STARTER_PACK, reference: "recarga:fresh", balanceAfter: 350 } });
    assert.equal((await ask("/profiles")).status, 200);
    const reopened = (await (await ask("/")).json()) as { locked: boolean; nextSteps: string[]; actions: unknown[] };
    assert.deepEqual([reopened.locked, reopened.nextSteps.length], [false, 0]);
    assert.ok(reopened.actions.length > 100);
  });
});

describe("CSV exports", () => {
  before(async () => {
    await db.leadSearch.create({
      data: {
        id: "lead-search-csv",
        accountId,
        key: "lead-csv-key",
        term: "bakery",
        city: "Austin",
        country: "US",
        limit: 20,
        found: 1,
        refunded: 1,
        cost: 25,
        result: [{ id: "b1", name: "=Bread, \"Co\"", category: "Bakery", address: "1 Main St", phone: "+1 512 555 0100", site: "https://bread.example", rating: 4.5, reviewCount: 12, claimed: true, placeId: "ChIJ123", mapsLink: "https://maps.google.com/?cid=1" }],
      },
    });
  });

  it("answer text/csv on REST and the CSV text on MCP, with a header row and one row per item", async () => {
    const rest = await answerAccountRequest(new Request("http://localhost/api/account/v1/lead-searches/lead-search-csv/csv", { headers: { authorization: `Bearer ${bearer.owner}` } }), ["lead-searches", "lead-search-csv", "csv"]);
    assert.equal(rest.status, 200);
    assert.match(String(rest.headers.get("content-type")), /^text\/csv/);
    assert.match(String(rest.headers.get("content-disposition")), /attachment; filename="leads-lead-search-csv\.csv"/);
    const text = await rest.text();
    const lines = text.replace(/^\uFEFF/, "").trim().split("\r\n");
    assert.equal(lines.length, 2);
    assert.match(lines[0]!, /^"Name","Category","Address"/);
    assert.match(lines[1]!, /^"'=Bread, ""Co""","Bakery"/);
    const [reply] = await handleMcpMessages({ accountId, key: keys.owner!, locked: false }, [{ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "export_lead_search_csv", arguments: { id: "lead-search-csv" } } }]);
    const result = (reply as { result: { content: Array<{ type: string; text: string }>; structuredContent: { csv: string; filename: string } } }).result;
    assert.equal(result.content[0]!.text, result.structuredContent.csv);
    assert.equal(result.structuredContent.csv.replace(/^\uFEFF/, ""), text.replace(/^\uFEFF/, ""));
    assert.deepEqual(await failure(call("export_lead_search_csv", { id: "nope" })), [404, "not_found"]);
    const locations = await call("export_locations_csv");
    const rows = String(locations.csv).replace(/^\uFEFF/, "").trim().split("\n");
    assert.equal(rows[0], "Location,City,Category,Group,Status,Health,Rating,Reviews,Last reading,Team");
    assert.equal(rows.length, 1 + (await db.googleProfile.count({ where: { accountId, active: true } })));
  });
});
