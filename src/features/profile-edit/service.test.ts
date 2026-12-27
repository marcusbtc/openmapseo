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
const directory = mkdtempSync(path.join(tmpdir(), "profile-edit-"));
const BASE = "http://127.0.0.1:3998/v1";
process.env.DATABASE_URL = `file:${path.join(directory, "edit.db")}`;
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

const NAMES: Record<string, Record<string, string>> = {
  en: { "categories/gcid:bakery": "Bakery", "categories/gcid:cake_shop": "Cake shop" },
  "pt-BR": { "categories/gcid:bakery": "Padaria", "categories/gcid:cake_shop": "Confeitaria" },
  es: { "categories/gcid:bakery": "Panadería", "categories/gcid:cake_shop": "Pastelería" },
};

function fakeGoogle() {
  const state = { location: structuredClone(LOCATION), noNamesIn: null as string | null, refuse: null as null | { mask: string; status: number; body: unknown }, calls: [] as Call[] };
  const respond = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
  async function handler(url: string, init: RequestInit = {}): Promise<Response> {
    const method = init.method ?? "GET";
    const parsed = new URL(url);
    const where = parsed.pathname.replace(/^\/v1/, "");
    const body = init.body ? (JSON.parse(String(init.body)) as Json) : null;
    state.calls.push({ method, path: `${where}${parsed.search}`, body });
    if (method === "GET" && where === "/locations/222") return respond(200, { ...state.location, metadata: { hasGoogleUpdated: false } });
    if (method === "GET" && where === "/locations/222/attributes") return respond(200, { name: "locations/222/attributes", attributes: [] });
    if (method === "GET" && where === "/categories:batchGet") {
      const language = parsed.searchParams.get("languageCode") ?? "";
      if (language === state.noNamesIn) return respond(503, { error: { message: "unavailable" } });
      return respond(200, { categories: parsed.searchParams.getAll("names").map((name) => ({ name, displayName: NAMES[language]?.[name] })) });
    }
    if (method === "GET" && where === "/categories") {
      return respond(200, { categories: [{ name: "categories/gcid:cake_shop", displayName: `Cake shop ${parsed.searchParams.get("regionCode")} ${parsed.searchParams.get("languageCode")}` }] });
    }
    if (method === "PATCH" && where === "/locations/222") {
      const mask = parsed.searchParams.get("updateMask") ?? "";
      if (state.refuse && state.refuse.mask === mask) return respond(state.refuse.status, state.refuse.body);
      if (body && mask in body) state.location[mask] = body[mask];
      else delete state.location[mask];
      return respond(200, state.location);
    }
    return respond(404, { error: { message: "not found" } });
  }
  const patches = () => state.calls.filter((c) => c.method === "PATCH");
  return { state, handler, patches };
}

let google = fakeGoogle();
const anthropicCalls: Json[] = [];
const AI_OPTIONS = [
  "Padaria Bella is a bakery in São Paulo that bakes bread every morning and makes cakes to order for birthdays and parties.",
  "In São Paulo, Padaria Bella bakes bread before sunrise and serves breakfast at the counter, with cakes made to order.",
  "Padaria Bella is a neighbourhood bakery in São Paulo with fresh bread, breakfast and cakes made to order for any celebration.",
];
process.env.ANTHROPIC_API_KEY = "sk-test";
globalThis.fetch = ((url: string | URL | Request, init?: RequestInit) => {
  const address = String(url instanceof Request ? url.url : url);
  if (address.startsWith(BASE)) return google.handler(address, init);
  if (address === "https://api.anthropic.com/v1/messages") {
    anthropicCalls.push(JSON.parse(String(init?.body)) as Json);
    return Promise.resolve(new Response(JSON.stringify({ content: [{ type: "text", text: JSON.stringify({ refused: false, options: AI_OPTIONS }) }], usage: { input_tokens: 600, output_tokens: 700 } }), { status: 200 }));
  }
  return Promise.reject(new Error("The network is off in tests."));
}) as typeof fetch;

const { db } = await import("@/platform/db/db");
const { encryptSecret } = await import("@/platform/ai/vault");
const { locationFieldsClient } = await import("@/platform/google-business/location-fields-api");
const { clearCache } = await import("@/platform/google-connection/cache");
const service = await import("./service");
const protection = await import("@/features/profile-protection/service");
const { checkProtection } = await import("@/features/profile-protection/checks");
const { approveAppEdit } = await import("@/features/profile-protection/app-edits");
const { actionByName } = await import("@/features/account-api/tools");
const { runAccountAction } = await import("@/features/account-api/run");
const { AccountApiError } = await import("@/features/account-api/failures");

after(() => rmSync(directory, { recursive: true, force: true }));

let serial = 0;
const clock = new Date("2026-12-18T12:00:00.000Z");

function deps(): import("./service").EditDeps {
  return {
    now: () => clock,
    google: (_accountId, location, run) => run(locationFieldsClient({ token: "ya29.test", location, fetch: (u, i) => google.handler(String(u), i), base: BASE })),
  };
}

const OWNER = { label: "Marcus", via: "app" as const };

async function account() {
  serial += 1;
  google = fakeGoogle();
  const created = await db.account.create({ data: { name: `Edit ${serial}` } });
  await db.creditBalance.create({ data: { accountId: created.id, balance: 100 } });
  await db.connectedAccount.create({
    data: { accountId: created.id, network: "GOOGLE_BUSINESS", encryptedToken: encryptSecret("ya29.p...0000"), externalAccountId: "accounts/111/locations/222", displayName: "Padaria Bella", validatedAt: new Date() },
  });
  const profile = await db.googleProfile.create({ data: { accountId: created.id, name: "Padaria Bella", source: "google_empresa", googleLocation: "accounts/111/locations/222", favorite: true } });
  const typed = await db.googleProfile.create({ data: { accountId: created.id, name: "Typed only", source: "manual" } });
  return { accountId: created.id, profileId: profile.id, typedId: typed.id };
}

describe("profile edit: preview and write", () => {
  it("reads the four fields and the country from Google", async () => {
    const { accountId, profileId } = await account();
    const read = await service.readEditableFields(accountId, profileId, deps());
    assert.ok(read.ok);
    assert.equal(read.values.title, "Padaria Bella");
    assert.deepEqual(read.values.phone, { primaryPhone: "(11) 4000-1000", additionalPhones: [] });
    assert.equal(read.regionCode, "BR");
    assert.deepEqual(await service.readEditableFields(accountId, "nope", deps()), { ok: false, code: "no_profile" });
  });

  it("shows the difference and the re-verification warning without writing anything", async () => {
    const { accountId, profileId } = await account();
    const preview = await service.previewProfileEdit(accountId, profileId, { title: "Bella Pães", phone: "(11) 4000-1000", website: "https://bella.example/novo" }, deps());
    assert.ok(preview.ok);
    assert.deepEqual(
      preview.diffs.map((d) => [d.field, d.before, d.after]),
      [
        ["title", "Padaria Bella", "Bella Pães"],
        ["website", "https://bella.example", "https://bella.example/novo"],
      ],
    );
    assert.equal(preview.reverification, true);
    assert.equal(google.patches().length, 0);
    assert.deepEqual(await service.previewProfileEdit(accountId, profileId, { title: "Padaria Bella" }, deps()), { ok: false, code: "nothing_changed" });
    assert.deepEqual(await service.previewProfileEdit(accountId, profileId, { phone: "x" }, deps()), { ok: false, code: "phone_invalid" });
  });

  it("writes only what changed, logs who changed what, and updates the local profile", async () => {
    const { accountId, profileId } = await account();
    const done = await service.applyProfileEdit(
      accountId,
      profileId,
      { title: "Padaria Bella", phone: "(11) 4000-3000", primaryCategory: { name: "gcid:cake_shop", displayName: "Cake shop" }, additionalCategories: [{ name: "gcid:bakery", displayName: "Bakery" }] },
      OWNER,
      deps(),
    );
    assert.ok(done.ok);
    assert.deepEqual(done.written, ["phone", "categories"]);
    assert.deepEqual(
      google.patches().map((p) => p.path),
      ["/locations/222?updateMask=phoneNumbers", "/locations/222?updateMask=categories"],
    );
    assert.deepEqual(google.state.location.categories, { primaryCategory: { name: "categories/gcid:cake_shop" }, additionalCategories: [{ name: "categories/gcid:bakery" }] });
    const edits = await service.listProfileEdits(accountId, profileId);
    assert.deepEqual(
      edits.map((e) => [e.field, e.actor, e.via]),
      [
        ["categories", "Marcus", "app"],
        ["phone", "Marcus", "app"],
      ],
    );
    const phone = edits.find((e) => e.field === "phone")!;
    assert.deepEqual(phone.before, { primaryPhone: "(11) 4000-1000", additionalPhones: [] });
    assert.deepEqual(phone.after, { primaryPhone: "(11) 4000-3000", additionalPhones: [] });
    assert.equal(phone.at.toISOString(), clock.toISOString());
    const local = await db.googleProfile.findUnique({ where: { id: profileId } });
    assert.equal(local?.phone, "(11) 4000-3000");
    assert.equal(local?.category, "Cake shop");
    assert.equal(local?.categoriesJson, '["Bakery"]');
  });

  it("moves the approved version of profile protection so the next check does not revert the owner's edit", async () => {
    const { accountId, profileId } = await account();
    const on = await protection.enableProtection(accountId, profileId, { autoRestore: false }, { ...deps(), notify: async () => {} });
    assert.ok(on.ok);
    google.state.location.websiteUri = "https://someone-else.example";
    const row = await db.profileProtection.findFirstOrThrow({ where: { accountId, profileId } });
    const pDeps = { ...deps(), now: () => new Date(), notify: async () => {} };
    await checkProtection(row.id, { ...pDeps, google: async (a, l, run) => run(locationFieldsClient({ token: "ya29.test", location: l, fetch: (u, i) => google.handler(String(u), i), base: BASE })) });
    const before = await db.profileChange.findMany({ where: { protectionId: row.id } });
    assert.deepEqual(
      before.map((c) => c.field),
      ["website"],
    );
    const done = await service.applyProfileEdit(accountId, profileId, { title: "Bella Pães", website: "https://bella.example/novo" }, OWNER, deps());
    assert.ok(done.ok);
    assert.equal(done.protectionUpdated, true);
    const approved = JSON.parse((await db.profileProtection.findUniqueOrThrow({ where: { id: row.id } })).approvedJson) as Json;
    assert.equal(approved.title, "Bella Pães");
    assert.equal(approved.website, "https://bella.example/novo");
    const open = await db.profileChange.findMany({ where: { protectionId: row.id, status: { in: ["open", "failed"] } } });
    assert.deepEqual(open, []);
    const patchesBefore = google.patches().length;
    await db.profileProtection.update({ where: { id: row.id }, data: { checkedAt: null, autoRestore: true } });
    const check = await checkProtection(row.id, { ...pDeps, google: async (a, l, run) => run(locationFieldsClient({ token: "ya29.test", location: l, fetch: (u, i) => google.handler(String(u), i), base: BASE })) });
    assert.equal(check.changes, 0);
    assert.equal(check.restored, 0);
    assert.equal(google.patches().length, patchesBefore);
    assert.equal(google.state.location.title, "Bella Pães");
  });

  it("keeps the newer approval of someone else when Google refuses this edit", async () => {
    const { accountId, profileId } = await account();
    assert.ok((await protection.enableProtection(accountId, profileId, { autoRestore: false }, { ...deps(), notify: async () => {} })).ok);
    google.state.refuse = { mask: "websiteUri", status: 400, body: { error: { message: "refused" } } };
    const refusedAfterNewerApproval = async (url: string, init?: RequestInit) => {
      if (init?.method === "PATCH") await approveAppEdit(accountId, profileId, { website: "https://colleague.example" }, clock);
      return google.handler(url, init);
    };
    const slow: import("./service").EditDeps = { ...deps(), google: (_a, location, run) => run(locationFieldsClient({ token: "ya29.test", location, fetch: (u, i) => refusedAfterNewerApproval(String(u), i), base: BASE })) };
    const done = await service.applyProfileEdit(accountId, profileId, { website: "https://mine.example" }, OWNER, slow);
    assert.equal(done.ok, false);
    const row = await db.profileProtection.findFirstOrThrow({ where: { accountId, profileId } });
    assert.equal((JSON.parse(row.approvedJson) as Json).website, "https://colleague.example");
  });

  it("writes a new description, logs it and makes it the approved version under protection", async () => {
    const { accountId, profileId } = await account();
    const on = await protection.enableProtection(accountId, profileId, { autoRestore: true }, { ...deps(), notify: async () => {} });
    assert.ok(on.ok);
    const text = "Padaria Bella bakes bread and cakes in São Paulo every morning, with breakfast at the counter.";
    const preview = await service.previewProfileEdit(accountId, profileId, { description: text }, deps());
    assert.ok(preview.ok);
    assert.deepEqual(preview.diffs, [{ field: "description", before: "Fresh bread every day.", after: text }]);
    assert.equal(google.patches().length, 0);
    const done = await service.applyProfileEdit(accountId, profileId, { description: text }, OWNER, deps());
    assert.ok(done.ok);
    assert.deepEqual(done.written, ["description"]);
    assert.equal(done.protectionUpdated, true);
    assert.deepEqual(
      google.patches().map((c) => [c.path, c.body]),
      [["/locations/222?updateMask=profile.description", { profile: { description: text } }]],
    );
    const approved = JSON.parse((await db.profileProtection.findFirstOrThrow({ where: { accountId, profileId } })).approvedJson) as Json;
    assert.equal(approved.description, text);
    const logged = await service.listProfileEdits(accountId, profileId);
    assert.deepEqual(logged.map((e) => [e.field, e.before, e.after]), [["description", "Fresh bread every day.", text]]);
    assert.deepEqual(await service.previewProfileEdit(accountId, profileId, { description: "Bread daily. Call 11 4000 1000 to order." }, deps()), { ok: false, code: "description_rules" });
  });

  it("stops at the field Google refuses, keeps the ones written, and puts the approved value back for the rest", async () => {
    const { accountId, profileId } = await account();
    await protection.enableProtection(accountId, profileId, { autoRestore: false }, { ...deps(), notify: async () => {} });
    google.state.refuse = { mask: "websiteUri", status: 400, body: { error: { message: "Website is not allowed." } } };
    const done = await service.applyProfileEdit(accountId, profileId, { title: "Bella Pães", website: "https://bad.example" }, OWNER, deps());
    assert.deepEqual(done, { ok: false, code: "recusado", detail: "Website is not allowed.", written: ["title"] });
    const approved = JSON.parse((await db.profileProtection.findFirstOrThrow({ where: { accountId, profileId } })).approvedJson) as Json;
    assert.equal(approved.title, "Bella Pães");
    assert.equal(approved.website, "https://bella.example");
    assert.deepEqual(
      (await service.listProfileEdits(accountId, profileId)).map((e) => e.field),
      ["title"],
    );
  });

  it("refuses a profile that Google does not manage, and searches categories in the business's country", async () => {
    const { accountId, profileId, typedId } = await account();
    assert.deepEqual(await service.applyProfileEdit(accountId, typedId, { title: "X Y" }, OWNER, deps()), { ok: false, code: "no_profile", written: [] });
    const found = await service.searchEditCategories(accountId, profileId, "cake", "BR", "pt-BR", deps());
    assert.deepEqual(found, { ok: true, categories: [{ name: "categories/gcid:cake_shop", displayName: "Cake shop BR pt-BR" }] });
  });
});

describe("profile edit: the categories of the profile", () => {
  const WITH_CAKES = { primaryCategory: { name: "categories/gcid:bakery", displayName: "Bakery" }, additionalCategories: [{ name: "categories/gcid:cake_shop", displayName: "Cake shop" }] };

  it("reads them in the language of the screen and knows their names in the other languages", async () => {
    const { accountId, profileId } = await account();
    clearCache("category-names:");
    google.state.location.categories = WITH_CAKES;
    const read = await service.readOwnCategories(accountId, profileId, "pt-BR", deps());
    assert.ok(read.ok);
    assert.equal(read.own.allLanguages, true);
    assert.deepEqual(read.own.list.map((c) => [c.label, c.role]), [["Padaria", "primary"], ["Confeitaria", "additional"]]);
    assert.deepEqual(read.own.list.map((c) => [...c.names].sort()), [["Bakery", "Padaria", "Panadería"], ["Cake shop", "Confeitaria", "Pastelería"]]);
    const before = google.state.calls.length;
    assert.ok((await service.readOwnCategories(accountId, profileId, "es", deps())).ok);
    assert.deepEqual(google.state.calls.slice(before).map((c) => c.path), ["/locations/222?readMask=categories"]);
  });

  it("keeps them when Google does not translate, and says that the names cannot all be compared", async () => {
    const { accountId, profileId } = await account();
    clearCache("category-names:");
    google.state.location.categories = WITH_CAKES;
    google.state.noNamesIn = "pt-BR";
    const read = await service.readOwnCategories(accountId, profileId, "pt-BR", deps());
    assert.ok(read.ok);
    assert.equal(read.own.allLanguages, false);
    assert.deepEqual(read.own.list.map((c) => c.label), ["Bakery", "Cake shop"]);
  });

  it("does not read a profile that Google does not manage", async () => {
    const { accountId, typedId } = await account();
    const read = await service.readOwnCategories(accountId, typedId, "en", deps());
    assert.deepEqual(read, { ok: false, code: "no_profile" });
    const found = await service.findEditCategory(accountId, typedId, "Cake shop", "BR", "en", deps());
    assert.deepEqual(found, { ok: false, code: "no_profile" });
    assert.equal(google.state.calls.length, 0);
  });

  it("finds a category by its exact name, also when the name is in another language", async () => {
    const { accountId, profileId } = await account();
    const find = (name: string) => service.findEditCategory(accountId, profileId, name, "br", "pt-BR", deps());
    assert.deepEqual(await find("cake shop BR pt-br"), { ok: true, category: { name: "categories/gcid:cake_shop", displayName: "Cake shop BR pt-BR" } });
    assert.deepEqual(await find("Cake shop BR es"), { ok: true, category: { name: "categories/gcid:cake_shop", displayName: "Confeitaria" } });
    assert.deepEqual(await find("Cake"), { ok: true, category: null });
  });
});

describe("profile edit: account API", () => {
  async function keyFor(accountId: string, role: string, label = role) {
    const user = await db.user.create({ data: { accountId, name: `Ana ${role}`, email: `${label}-${accountId}@example.com`, passwordHash: "x", role, emailNotifications: false } });
    return db.accountApiKey.create({ data: { accountId, name: `key-${role}`, prefix: "omk_test", hash: `hash-${accountId}-${label}`, scopes: ["read", "write", "run"], createdById: user.id } });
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

  it("previews with dry_run, writes with confirm, and lists the edit with the key's owner", async () => {
    const { accountId, profileId } = await account();
    const owner = await keyFor(accountId, "dono");
    const dry = await call(accountId, owner, "update_profile_fields", { profile_id: profileId, name: "Bella Pães", website: "bella.example/novo", dry_run: true });
    assert.equal(dry.dryRun, true);
    assert.equal(dry.reverificationRisk, true);
    assert.deepEqual(
      (dry.changes as Json[]).map((c) => [c.field, c.before, c.after]),
      [
        ["name", ["Padaria Bella"], ["Bella Pães"]],
        ["website", ["https://bella.example"], ["https://bella.example/novo"]],
      ],
    );
    assert.equal(google.patches().length, 0);
    assert.equal(await failure(call(accountId, owner, "update_profile_fields", { profile_id: profileId, name: "Bella Pães" })), "400 confirm_required");
    const done = await call(accountId, owner, "update_profile_fields", { profile_id: profileId, name: "Bella Pães", primary_category: "gcid:cake_shop", confirm: true, idempotency_key: "edit-000001" });
    assert.equal(done.dryRun, false);
    assert.deepEqual(done.written, ["name", "categories"]);
    const listed = (await call(accountId, owner, "list_profile_edits", { profile_id: profileId })).edits as Json[];
    assert.deepEqual(
      listed.map((e) => [e.field, e.by, e.via]),
      [
        ["categories", "Ana dono", "api"],
        ["name", "Ana dono", "api"],
      ],
    );
    const categories = await call(accountId, owner, "search_google_categories", { profile_id: profileId, query: "cake", language: "es" });
    assert.deepEqual(categories.categories, [{ id: "categories/gcid:cake_shop", name: "Cake shop BR es" }]);
  });

  it("writes AI options for the description, compares one with Google and writes it", async () => {
    const { accountId, profileId } = await account();
    const owner = await keyFor(accountId, "dono", "dono-description");
    const written = await call(accountId, owner, "write_business_description", { profile_id: profileId, notes: "wood oven", idempotency_key: "desc-0000001" });
    assert.deepEqual(written.options, AI_OPTIONS);
    assert.equal(written.language, "pt-BR");
    assert.equal(written.creditsCharged, 1);
    assert.equal(written.written, false);
    assert.equal(google.patches().length, 0);
    assert.match(String((anthropicCalls.at(-1) as { system: string }).system), /Brazilian Portuguese/);
    const dry = await call(accountId, owner, "write_business_description", { profile_id: profileId, text: AI_OPTIONS[1], dry_run: true, idempotency_key: "desc-0000002" });
    assert.deepEqual((dry.changes as Json[]).map((c) => [c.field, c.before, c.after]), [["description", ["Fresh bread every day."], [AI_OPTIONS[1]]]]);
    assert.equal(dry.creditsCharged, 0);
    assert.equal(await failure(call(accountId, owner, "write_business_description", { profile_id: profileId, text: AI_OPTIONS[1], idempotency_key: "desc-0000003" })), "400 confirm_required");
    assert.equal(await failure(call(accountId, owner, "write_business_description", { profile_id: profileId, text: "Bread daily, see www.bella.example", confirm: true, idempotency_key: "desc-0000004" })), "400 description_rules");
    const done = await call(accountId, owner, "write_business_description", { profile_id: profileId, text: AI_OPTIONS[1], confirm: true, idempotency_key: "desc-0000005" });
    assert.equal(done.written, true);
    assert.deepEqual(google.patches().map((c) => c.path), ["/locations/222?updateMask=profile.description"]);
    const listed = (await call(accountId, owner, "list_profile_edits", { profile_id: profileId })).edits as Json[];
    assert.deepEqual(listed.map((e) => [e.field, e.via]), [["description", "api"]]);
    assert.equal((await db.creditBalance.findUniqueOrThrow({ where: { accountId } })).balance, 99);
  });

  it("refuses readers, nothing to change and bad values", async () => {
    const { accountId, profileId } = await account();
    const reader = await keyFor(accountId, "leitor");
    const owner = await keyFor(accountId, "dono", "dono2");
    assert.equal(await failure(call(accountId, reader, "update_profile_fields", { profile_id: profileId, name: "X Y", dry_run: true })), "403 manager_only");
    assert.equal(await failure(call(accountId, owner, "update_profile_fields", { profile_id: profileId, name: "Padaria Bella", dry_run: true })), "409 nothing_changed");
    assert.equal(await failure(call(accountId, owner, "update_profile_fields", { profile_id: profileId, phone: "call me", dry_run: true })), "400 invalid_params");
  });
});
