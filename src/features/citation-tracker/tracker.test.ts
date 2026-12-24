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
const directory = mkdtempSync(path.join(tmpdir(), "citation-tracker-"));
process.env.DATABASE_URL = `file:${path.join(directory, "tracker.db")}`;
process.env.APP_SECRET = "s".repeat(40);
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
globalThis.fetch = (() => Promise.reject(new Error("The network is off in tests."))) as typeof fetch;

const { db } = await import("@/platform/db/db");
const store = await import("./store");
const model = await import("./model");
const { actionByName } = await import("@/features/account-api/tools");
const { runAccountAction } = await import("@/features/account-api/run");
const { AccountApiError } = await import("@/features/account-api/failures");

after(() => rmSync(directory, { recursive: true, force: true }));

let serial = 0;
const noGoogle = { google: async () => null };

async function account() {
  serial += 1;
  const created = await db.account.create({ data: { name: `Tracker ${serial}` } });
  const profile = await db.googleProfile.create({
    data: { accountId: created.id, name: "Padaria Bella", source: "manual", site: "https://bella.example", phone: "+55 11 4000-1000", address: "Rua Augusta, 100 - São Paulo - SP, 01000-000, Brasil", city: "São Paulo", category: "Padaria", categoriesJson: JSON.stringify(["Confeitaria"]), favorite: true },
  });
  return { accountId: created.id, profileId: profile.id };
}

const page = (body: string) => () => async (url: string) => ({ url, status: 200, contentType: "text/html", body, ms: 1 });

describe("citation tracker: model", () => {
  it("reads status, listing link and notes, and refuses bad values", () => {
    assert.deepEqual(model.readUpdate({ status: "live", listingUrl: "bing.com/maps/x", notes: " sent by phone " }), { ok: true, update: { status: "live", listingUrl: "https://bing.com/maps/x", notes: "sent by phone" } });
    assert.deepEqual(model.readUpdate({ status: "done" }), { ok: false, error: "status" });
    assert.deepEqual(model.readUpdate({ listingUrl: "javascript:alert(1)" }), { ok: false, error: "url" });
    assert.deepEqual(model.readUpdate({ listingUrl: "" }), { ok: true, update: { listingUrl: null } });
    assert.deepEqual(model.readUpdate({}), { ok: false, error: "nothing" });
    assert.deepEqual(model.readCustom({ name: "G", url: "x.example" }), { ok: false, error: "name" });
    assert.deepEqual(model.progressOf(["live", "todo", "submitted", "live"]), { total: 4, live: 2, submitted: 1, needsFix: 0, todo: 1, percent: 50 });
  });

  it("writes the details to copy with only what the profile has", () => {
    const text = model.kitText({ name: "Bella", address: null, phone: "1", website: null, description: null, categories: ["Padaria"], hours: ["MONDAY 08:00-18:00"] }, { name: "Name", address: "Address", phone: "Phone", website: "Website", categories: "Categories", hours: "Hours", description: "Description" });
    assert.equal(text, "Name: Bella\nPhone: 1\nCategories: Padaria\nHours:\nMONDAY 08:00-18:00");
  });
});

describe("citation tracker: store", () => {
  it("lists the directories for the business's country with the details to copy and no progress yet", async () => {
    const { accountId, profileId } = await account();
    await db.googleProfile.update({ where: { id: profileId }, data: { googleLocation: "accounts/1/locations/2" } });
    const state = await store.trackerState(accountId, profileId, { google: async () => ({ description: "Pães frescos.", hours: ["MONDAY 08:00-18:00"], categories: ["Padaria", "Confeitaria"] }) });
    assert.ok(state);
    assert.ok(state.rows.some((r) => r.id === "apontador"));
    assert.ok(!state.rows.some((r) => r.id === "guiatelefonica"));
    assert.equal(state.rows.length, 16);
    assert.equal(state.kit.description, "Pães frescos.");
    assert.deepEqual(state.kit.categories, ["Padaria", "Confeitaria"]);
    assert.deepEqual(state.progress, { total: 16, live: 0, submitted: 0, needsFix: 0, todo: 16, percent: 0 });
  });

  it("saves status, link and notes, sets them back, and counts the progress", async () => {
    const { accountId, profileId } = await account();
    const live = await store.updateListing(accountId, profileId, "bing", { status: "live", listingUrl: "https://www.bing.com/maps?ss=bella", notes: "Verified by postcard" });
    assert.ok(live.ok);
    assert.equal(live.row.status, "live");
    const state = await store.trackerState(accountId, profileId, noGoogle);
    assert.equal(state?.progress.live, 1);
    assert.equal(state?.progress.percent, 6);
    const back = await store.updateListing(accountId, profileId, "bing", { status: "todo" });
    assert.ok(back.ok);
    assert.equal(back.row.status, "todo");
    assert.equal(back.row.notes, "Verified by postcard");
    assert.deepEqual(await store.updateListing(accountId, profileId, "nowhere", { status: "live" }), { ok: false, code: "unknown_directory" });
    const other = await store.updateListing(accountId, profileId, "guiatelefonica", { status: "submitted" });
    assert.ok(other.ok);
    assert.equal((await store.trackerState(accountId, profileId, noGoogle))?.rows.length, 17);
  });

  it("adds and removes a directory of your own, but never a built-in one", async () => {
    const { accountId, profileId } = await account();
    const added = await store.addCustomDirectory(accountId, profileId, { name: "Guia do Bairro", url: "guiadobairro.example/anuncie" });
    assert.ok(added.ok);
    assert.match(added.id, /^custom:[0-9a-f]{12}$/);
    assert.deepEqual(await store.addCustomDirectory(accountId, profileId, { name: "guia do bairro", url: "https://x.example" }), { ok: true, id: added.id });
    const state = await store.trackerState(accountId, profileId, noGoogle);
    assert.deepEqual(state?.rows.at(-1), { id: added.id, name: "Guia do Bairro", signupUrl: "https://guiadobairro.example/anuncie", custom: true, status: "todo", listingUrl: null, notes: "", updatedAt: state?.rows.at(-1)?.updatedAt, recheck: null, napCheck: null });
    assert.equal(await store.removeCustomDirectory(accountId, profileId, "bing"), false);
    assert.equal(await store.removeCustomDirectory(accountId, profileId, added.id), true);
  });

  it("checks a listing page against the profile with the citation check's comparison", async () => {
    const { accountId, profileId } = await account();
    assert.deepEqual(await store.recheckListing(accountId, profileId, "bing"), { ok: false, code: "no_url" });
    await store.updateListing(accountId, profileId, "bing", { listingUrl: "https://www.bing.com/maps?ss=bella" });
    const good = await store.recheckListing(accountId, profileId, "bing", { fetcher: page("<h1>Padaria Bella</h1><p>Rua Augusta, 100, São Paulo. Tel (11) 4000-1000</p>") });
    assert.ok(good.ok);
    assert.deepEqual([good.recheck.result, good.recheck.name, good.recheck.phone, good.recheck.address], ["consistent", true, "match", "match"]);
    const wrong = await store.recheckListing(accountId, profileId, "bing", { fetcher: page("<h1>Padaria Bella</h1><p>Tel (11) 3999-0000</p>") });
    assert.ok(wrong.ok);
    assert.equal(wrong.recheck.result, "divergent");
    const missing = await store.recheckListing(accountId, profileId, "bing", { fetcher: page("<h1>Another shop</h1>") });
    assert.ok(missing.ok && missing.recheck.result === "not_found");
    const blocked = await store.recheckListing(accountId, profileId, "bing", { fetcher: () => async (url: string) => ({ url, status: 403, contentType: "text/html", body: "no", ms: 1 }) });
    assert.ok(blocked.ok && blocked.recheck.result === "unreadable");
    const state = await store.trackerState(accountId, profileId, noGoogle);
    assert.equal(state?.rows.find((r) => r.id === "bing")?.recheck?.result, "unreadable");
  });

  it("shows what the last paid citation check found in each directory", async () => {
    const { accountId, profileId } = await account();
    await db.citationCheck.create({ data: { accountId, profileId, reference: `c-${profileId}`, found: 1, mismatched: 0, consistency: 100, resultJson: JSON.stringify({ citations: [{ directory: "apontador", state: "consistente", url: "https://www.apontador.com.br/bella" }], missing: [] }) } });
    const state = await store.trackerState(accountId, profileId, noGoogle);
    assert.deepEqual(state?.rows.find((r) => r.id === "apontador")?.napCheck, { state: "consistent", url: "https://www.apontador.com.br/bella" });
  });

  it("takes the status of a directory nobody marked from the last citation check, and keeps a status the person chose", async () => {
    const { accountId, profileId } = await account();
    const citation = (directory: string, state: string) => ({ directory, state, url: `https://${directory}.example/bella` });
    await db.citationCheck.create({
      data: { accountId, profileId, reference: `s-${profileId}`, found: 3, mismatched: 1, consistency: 50, resultJson: JSON.stringify({ citations: [citation("apontador", "consistente"), citation("facebook", "divergente"), citation("guiamais", "incompleta")], missing: [] }) },
    });
    const statusOf = async (directory: string) => (await store.trackerState(accountId, profileId, noGoogle))?.rows.find((r) => r.id === directory)?.status;
    assert.deepEqual([await statusOf("apontador"), await statusOf("guiamais"), await statusOf("facebook"), await statusOf("bing")], ["live", "live", "needs_fix", "todo"]);
    await store.updateListing(accountId, profileId, "facebook", { notes: "Asked for the change" });
    assert.equal(await statusOf("facebook"), "needs_fix");
    await store.updateListing(accountId, profileId, "apontador", { status: "todo" });
    assert.equal(await statusOf("apontador"), "todo");
  });

  it("names only the directories the person marked", async () => {
    const { accountId, profileId } = await account();
    await store.updateListing(accountId, profileId, "bing", { status: "submitted" });
    await store.updateListing(accountId, profileId, "waze", { notes: "Later" });
    assert.deepEqual([...(await store.markedDirectories(accountId, profileId))], [["bing", "submitted"]]);
  });
});

describe("citation tracker: account API", () => {
  it("reads the tracker, sets a status and sets it back, adds a directory and exports the CSV", async () => {
    const { accountId, profileId } = await account();
    const user = await db.user.create({ data: { accountId, name: "Ana", email: `tracker-${accountId}@example.com`, passwordHash: "x", role: "dono", emailNotifications: false } });
    const key = await db.accountApiKey.create({ data: { accountId, name: "k", prefix: "omk_test", hash: `tracker-${accountId}`, scopes: ["read", "write"], createdById: user.id } });
    const ctx = { accountId, key, locked: false };
    const call = async (name: string, args: Record<string, unknown>) => {
      const action = actionByName(name)!;
      const data = await runAccountAction(ctx, action, args);
      const parsed = action.output.safeParse(data);
      assert.ok(parsed.success, `${name}: ${parsed.success ? "" : JSON.stringify(parsed.error.issues[0])}`);
      return data as Record<string, unknown>;
    };
    const tracker = await call("get_citation_tracker", { profile_id: profileId });
    assert.equal((tracker.progress as { total: number }).total, 16);
    const set = await call("update_citation_listing", { profile_id: profileId, directory: "facebook", status: "submitted" });
    assert.equal(set.status, "submitted");
    const back = await call("update_citation_listing", { profile_id: profileId, directory: "facebook", status: "todo" });
    assert.equal(back.status, "todo");
    const added = await call("add_citation_directory", { profile_id: profileId, name: "Guia Local", add_listing_url: "https://guialocal.example/add" });
    assert.match(String(added.directory), /^custom:/);
    const csv = await call("export_citation_tracker_csv", { profile_id: profileId });
    assert.match(String(csv.csv), /^\uFEFFDirectory,Status,Listing,Add listing,Last check,Checked on,Notes\r\nFacebook,To do,/);
    assert.match(String(csv.csv), /Guia Local,To do,,https:\/\/guialocal\.example\/add/);
    try {
      await call("check_citation_listing", { profile_id: profileId, directory: "facebook" });
      assert.fail("should refuse");
    } catch (e) {
      assert.ok(e instanceof AccountApiError && e.code === "no_listing_url", String(e));
    }
  });
});
