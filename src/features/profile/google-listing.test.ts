import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { bakery, fakeGoogle } from "@/platform/google-business/listing-world";

const requestStub = new URL("../account-api/request-stub.ts", import.meta.url).href;

registerHooks({
  resolve: (specifier, context, nextResolve) => {
    if (specifier === "next/headers") return nextResolve(requestStub, context);
    return nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context);
  },
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "google-listing-"));
process.env.DATABASE_URL = `file:${path.join(directory, "listing.db")}`;
process.env.APP_SECRET = "s".repeat(40);
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });

let google = fakeGoogle({});
globalThis.fetch = ((url: string | URL | Request, init?: RequestInit) => google.handler(String(url instanceof Request ? url.url : url), init)) as typeof fetch;

const { db } = await import("@/platform/db/db");
const { encryptSecret } = await import("@/platform/ai/vault");
const listing = await import("./google-listing");
const { insightsState } = await import("@/features/insights/live-state");
const { actionByName } = await import("@/features/account-api/tools");
const { runAccountAction } = await import("@/features/account-api/run");
const { AccountApiError } = await import("@/features/account-api/failures");

after(async () => {
  await db.$disconnect();
  rmSync(directory, { recursive: true, force: true });
});

const CONNECTED = "accounts/111/locations/222";
const SECOND = "accounts/111/locations/333";

async function world() {
  google = fakeGoogle({ "222": bakery("222", "Centro Bakery"), "333": bakery("333", "Norte Bakery") });
  const account = await db.account.create({ data: { name: "Bakeries" } });
  await db.connectedAccount.create({
    data: { accountId: account.id, network: "GOOGLE_BUSINESS", encryptedToken: encryptSecret(`ya29.test-token-${account.id}`), externalAccountId: CONNECTED, displayName: "Centro Bakery", validatedAt: new Date() },
  });
  const add = (name: string, googleLocation: string | null, favorite = false) =>
    db.googleProfile.create({ data: { accountId: account.id, name, source: googleLocation ? "google_empresa" : "manual", googleLocation, favorite } });
  const business = (p: { id: string; name: string; googleLocation: string | null }) => ({ id: p.id, name: p.name, googleLocation: p.googleLocation });
  return {
    accountId: account.id,
    main: business(await add("Centro Bakery", CONNECTED, true)),
    second: business(await add("Norte Bakery", SECOND)),
    typed: business(await add("Typed Bakery", null)),
  };
}

const description = (id: string) => (google.state.locations[id]?.profile as { description?: string } | undefined)?.description;

describe("the Google listing follows the business on screen", () => {
  it("reads the listing of the business on screen, not the one the connection follows", async () => {
    const { accountId, second } = await world();
    const state = await listing.listingState(accountId, second, "en");
    assert.equal(state.tipo, "conectado");
    assert.equal(state.tipo === "conectado" && state.listing.title, "Norte Bakery");
    assert.equal(state.tipo === "conectado" && state.local, "Norte Bakery");
    assert.deepEqual(google.touched(), ["333"]);
  });

  it("says a business has no Google link and asks Google nothing", async () => {
    const { accountId, typed } = await world();
    const state = await listing.listingState(accountId, typed, "en");
    assert.equal(state.tipo, "sem_vinculo");
    assert.equal("local" in state && state.local, "Typed Bakery");
    assert.deepEqual(listing.prepareListing(accountId, typed, { description: "New text" }), { ok: false, error: "sem_vinculo" });
    assert.deepEqual(await listing.prepareServicesSubmit(accountId, typed, "en"), { ok: false, error: "sem_vinculo" });
    assert.deepEqual(await listing.readServicesFromGoogle(accountId, typed, "en", () => "id"), { ok: false, error: "sem_vinculo" });
    assert.deepEqual(await listing.saveListing(accountId, typed, "en", { input: { description: "New text" }, signature: "x", confirmed: true, local: SECOND }), { ok: false, error: "sem_vinculo" });
    assert.deepEqual(google.state.calls, []);
  });

  it("sends a confirmed edit to the business that was previewed", async () => {
    const { accountId, second } = await world();
    const preview = listing.prepareListing(accountId, second, { description: "Norte opens at six." });
    assert.ok(preview.ok);
    const saved = await listing.saveListing(accountId, second, "en", { input: preview.edit, signature: preview.signature, confirmed: true, local: SECOND });
    assert.equal(saved.ok, true);
    assert.deepEqual(
      google.patches().map((c) => c.path),
      ["/locations/333?updateMask=profile.description"],
    );
    assert.equal(description("333"), "Norte opens at six.");
    assert.equal(description("222"), "Centro Bakery bakes bread every day.");
  });

  it("refuses a preview used on another business or after the business changed its Google link", async () => {
    const { accountId, main, second } = await world();
    const preview = listing.prepareListing(accountId, second, { description: "Norte opens at six." });
    assert.ok(preview.ok);
    const send = (business: typeof second, local: string) => listing.saveListing(accountId, business, "en", { input: preview.edit, signature: preview.signature, confirmed: true, local });
    assert.deepEqual(await send(main, CONNECTED), { ok: false, error: "confirmar" });
    assert.deepEqual(await send(main, SECOND), { ok: false, error: "outro_vinculo" });
    assert.deepEqual(await send(second, CONNECTED), { ok: false, error: "outro_vinculo" });
    assert.deepEqual(await send({ ...second, googleLocation: "accounts/111/locations/444" }, SECOND), { ok: false, error: "outro_vinculo" });
    assert.deepEqual(google.patches(), []);
  });

  it("sends new services to the business on screen", async () => {
    const { accountId, main, second } = await world();
    const service = (id: string, name: string) => ({ id, name, description: "To order", price: "", photos: 0, onGoogle: false });
    await db.businessOffers.create({ data: { accountId, profileId: main.id, products: [], services: [service("s0", "Bread")] } });
    await db.businessOffers.create({ data: { accountId, profileId: second.id, products: [], services: [service("s1", "Cakes")] } });
    const preview = await listing.prepareServicesSubmit(accountId, second, "en");
    assert.ok(preview.ok);
    assert.equal(preview.local, SECOND);
    assert.deepEqual(
      preview.created.map((s) => s.name),
      ["Cakes"],
    );
    const saved = await listing.saveListing(accountId, second, "en", { input: { services: preview.services }, signature: preview.signature, confirmed: true, local: preview.local });
    assert.equal(saved.ok, true);
    assert.deepEqual(
      google.patches().map((c) => c.path),
      ["/locations/333?updateMask=serviceItems"],
    );
  });

  it("reads the performance of the business on screen and says when it has no Google link", async () => {
    const { accountId, second, typed } = await world();
    assert.deepEqual(await insightsState(accountId, typed, 30), { tipo: "sem_vinculo", oauth: false, local: "Typed Bakery" });
    assert.deepEqual(await insightsState(accountId, null, 30), { tipo: "sem_vinculo", oauth: false, local: "" });
    assert.equal(google.state.calls.length, 0);
    const state = await insightsState(accountId, second, 30);
    assert.equal(state.tipo !== "desconectado" && state.local, "Norte Bakery");
    assert.ok(google.state.calls.some((c) => c.host === "businessprofileperformance.googleapis.com"));
    assert.deepEqual(google.touched(), ["333"]);
  });
});

describe("account API on the Google listing", () => {
  type Key = Awaited<ReturnType<typeof keyFor>>;

  async function keyFor(accountId: string, role: string, profiles: string[] = []) {
    const user = await db.user.create({ data: { accountId, name: role, email: `${role}-${accountId}@example.com`, passwordHash: "x", role, emailNotifications: false } });
    for (const profileId of profiles) await db.profileAccess.create({ data: { userId: user.id, profileId } });
    return db.accountApiKey.create({ data: { accountId, name: `key-${role}`, prefix: "omk_test", hash: `hash-${accountId}-${role}`, scopes: ["read", "write", "run"], createdById: user.id } });
  }

  async function call(accountId: string, key: Key, name: string, args: Record<string, unknown> = {}) {
    const action = actionByName(name);
    assert.ok(action, name);
    try {
      return { ok: true as const, data: (await runAccountAction({ accountId, key, locked: false }, action, args)) as Record<string, unknown> };
    } catch (e) {
      if (e instanceof AccountApiError) return { ok: false as const, code: `${e.status} ${e.code}` };
      throw e;
    }
  }

  async function runTool(accountId: string, key: Key, name: string, args: Record<string, unknown>) {
    const action = actionByName(name)!;
    try {
      return { ok: true as const, data: (await action.run({ accountId, key, locked: false }, action.input.parse(args))) as Record<string, unknown> };
    } catch (e) {
      if (e instanceof AccountApiError) return { ok: false as const, code: `${e.status} ${e.code}` };
      throw e;
    }
  }

  const extra = (name: string) => (name === "preview_google_listing" ? { description: "x" } : {});

  it("reads and edits the Google business of the profile given", async () => {
    const { accountId, main, second } = await world();
    const owner = await keyFor(accountId, "dono");
    const read = await call(accountId, owner, "get_google_listing", { profile_id: second.id });
    assert.equal(read.ok && read.data.location, "Norte Bakery");
    assert.equal(read.ok && (read.data.listing as { title: string }).title, "Norte Bakery");
    const preview = await call(accountId, owner, "preview_google_listing", { profile_id: second.id, description: "Norte opens at six." });
    assert.ok(preview.ok);
    const edit = { description: "Norte opens at six.", signature: preview.data.signature, confirm: true };
    assert.equal((await call(accountId, owner, "save_google_listing", { ...edit, profile_id: main.id })).ok === false, true);
    assert.deepEqual(google.patches(), []);
    assert.equal((await call(accountId, owner, "save_google_listing", { ...edit, profile_id: second.id })).ok, true);
    assert.deepEqual(
      google.patches().map((c) => c.path),
      ["/locations/333?updateMask=profile.description"],
    );
  });

  it("answers no_google_link for a profile with no Google link", async () => {
    const { accountId, typed } = await world();
    const owner = await keyFor(accountId, "dono");
    for (const name of ["get_google_listing", "get_profile_insights", "preview_google_listing", "preview_google_services"]) {
      assert.deepEqual(await call(accountId, owner, name, { profile_id: typed.id, ...extra(name) }), { ok: false, code: "409 no_google_link" }, name);
    }
    assert.deepEqual(google.state.calls, []);
  });

  it("refuses a limited member's key, and each tool itself keeps to the businesses that member may see", async () => {
    const { accountId, main, second } = await world();
    const member = await keyFor(accountId, "analista", [main.id]);
    for (const name of ["get_google_listing", "get_profile_insights", "preview_google_listing"]) {
      assert.deepEqual(await call(accountId, member, name, { profile_id: main.id, ...extra(name) }), { ok: false, code: "403 manager_only" }, name);
      assert.deepEqual(await runTool(accountId, member, name, { profile_id: second.id, ...extra(name) }), { ok: false, code: "403 forbidden" }, name);
    }
    assert.deepEqual(google.touched(), []);
    const own = await runTool(accountId, member, "get_google_listing", { profile_id: main.id });
    assert.equal(own.ok && own.data.location, "Centro Bakery");
  });
});
