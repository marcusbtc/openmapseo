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
const directory = mkdtempSync(path.join(tmpdir(), "profile-location-"));
const BASE = "http://127.0.0.1:3997/v1";
process.env.DATABASE_URL = `file:${path.join(directory, "location.db")}`;
process.env.GOOGLE_BUSINESS_INFO_API_URL = BASE;
process.env.APP_SECRET = "s".repeat(40);
for (const name of ["BILLING", "CREDIT_DISCOUNT_PERCENT", "CREDIT_DISCOUNT_UNTIL"]) delete process.env[name];
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });

type Json = Record<string, unknown>;
type Call = { method: string; path: string; body: unknown };

const LOCATION: Json = {
  name: "locations/222",
  title: "Padaria Bella",
  languageCode: "pt-BR",
  phoneNumbers: { primaryPhone: "(11) 4000-1000" },
  websiteUri: "https://bella.example",
  storefrontAddress: { regionCode: "BR", languageCode: "pt-BR", addressLines: ["Rua A, 10"], locality: "São Paulo", administrativeArea: "SP", postalCode: "01000-000" },
  serviceArea: { businessType: "CUSTOMER_AND_BUSINESS_LOCATION", regionCode: "BR", places: { placeInfos: [{ placeName: "Pinheiros", placeId: "ChIJ1" }, { placeName: "Moema", placeId: "ChIJ2" }] } },
  categories: { primaryCategory: { name: "categories/gcid:bakery", displayName: "Bakery" } },
  profile: { description: "Fresh bread every day." },
  openInfo: { status: "OPEN" },
};

const METADATA = [
  { parent: "attributes/has_wifi", valueType: "BOOL", displayName: "Wi-Fi", groupDisplayName: "Comodidades" },
  { parent: "attributes/url_menu", valueType: "URL", displayName: "Cardápio", groupDisplayName: "Links" },
  { parent: "attributes/wheelchair", valueType: "ENUM", displayName: "Cadeira de rodas", valueMetadata: [{ value: "yes", displayName: "Sim" }, { value: "no", displayName: "Não" }] },
];

function fakeGoogle() {
  const state = {
    location: structuredClone(LOCATION),
    attributes: [{ name: "attributes/has_wifi", valueType: "BOOL", values: [true] }] as Json[],
    refuse: null as null | { status: number; body: unknown },
    attributesOff: false,
    calls: [] as Call[],
  };
  const respond = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
  async function handler(url: string, init: RequestInit = {}): Promise<Response> {
    const method = init.method ?? "GET";
    const parsed = new URL(url);
    const where = parsed.pathname.replace(/^\/v1/, "");
    const body = init.body ? (JSON.parse(String(init.body)) as Json) : null;
    state.calls.push({ method, path: `${where}${parsed.search}`, body });
    if (method === "GET" && where === "/locations/222") return respond(200, { ...state.location, metadata: { hasGoogleUpdated: false } });
    if (method === "GET" && where === "/locations/222/attributes") return state.attributesOff ? respond(400, { error: { message: "no" } }) : respond(200, { name: "locations/222/attributes", attributes: state.attributes });
    if (method === "GET" && where === "/attributes" && parsed.searchParams.has("parent") && parsed.searchParams.has("languageCode")) return respond(400, { error: { code: 400, message: "Request contains an invalid argument.", status: "INVALID_ARGUMENT" } });
    if (method === "GET" && where === "/attributes") return respond(200, { attributeMetadata: METADATA.map((m) => ({ ...m, displayName: `${m.displayName} (${parsed.searchParams.get("languageCode")})` })) });
    if (method === "PATCH" && where === "/locations/222") {
      if (state.refuse) return respond(state.refuse.status, state.refuse.body);
      for (const mask of (parsed.searchParams.get("updateMask") ?? "").split(",")) {
        if (body && mask in body) state.location[mask] = body[mask];
        else delete state.location[mask];
      }
      return respond(200, state.location);
    }
    if (method === "PATCH" && where === "/locations/222/attributes") {
      const names = (parsed.searchParams.get("attributeMask") ?? "").split(",");
      const sent = ((body?.attributes as Json[] | undefined) ?? []).filter((a) => names.includes(String(a.name)));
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
const protection = await import("@/features/profile-protection/service");
const { actionByName } = await import("@/features/account-api/tools");
const { runAccountAction } = await import("@/features/account-api/run");
const { AccountApiError } = await import("@/features/account-api/failures");

after(() => rmSync(directory, { recursive: true, force: true }));

let serial = 0;
const clock = new Date("2026-12-20T12:00:00.000Z");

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
  const created = await db.account.create({ data: { name: `Location ${serial}` } });
  await db.creditBalance.create({ data: { accountId: created.id, balance: 100 } });
  await db.connectedAccount.create({
    data: { accountId: created.id, network: "GOOGLE_BUSINESS", encryptedToken: encryptSecret("ya29.p...0000"), externalAccountId: "accounts/111/locations/222", displayName: "Padaria Bella", validatedAt: new Date() },
  });
  const profile = await db.googleProfile.create({ data: { accountId: created.id, name: "Padaria Bella", source: "google_empresa", googleLocation: "accounts/111/locations/222", favorite: true, address: "Rua A, 10", city: "São Paulo" } });
  return { accountId: created.id, profileId: profile.id };
}

describe("profile edit: address, service area and attributes", () => {
  it("reads the service area, the language and the attributes on offer in the profile language", async () => {
    const { accountId, profileId } = await account();
    const read = await service.readEditableFields(accountId, profileId, deps());
    assert.ok(read.ok);
    assert.equal(read.languageCode, "pt-BR");
    assert.deepEqual(read.serviceArea?.places.map((p) => p.placeName), ["Pinheiros", "Moema"]);
    const options = await service.readAttributeOptions(accountId, profileId, "en", deps());
    assert.ok(options.ok);
    assert.equal(options.language, "pt-BR");
    assert.deepEqual(
      options.options.map((o) => [o.name, o.valueType, o.label, o.current]),
      [
        ["attributes/has_wifi", "BOOL", "Wi-Fi (pt-BR)", true],
        ["attributes/url_menu", "URL", "Cardápio (pt-BR)", null],
        ["attributes/wheelchair", "ENUM", "Cadeira de rodas (pt-BR)", null],
      ],
    );
    assert.equal(google.patches().length, 0);
  });

  it("previews an address change with the re-verification warning and writes nothing", async () => {
    const { accountId, profileId } = await account();
    const preview = await service.previewProfileEdit(accountId, profileId, { address: { addressLines: ["Rua B, 20"], locality: "São Paulo", administrativeArea: "SP", postalCode: "01000-001" } }, deps());
    assert.ok(preview.ok);
    assert.equal(preview.reverification, true);
    assert.deepEqual(preview.diffs.map((d) => d.field), ["address"]);
    assert.equal(google.patches().length, 0);
  });

  it("writes the address, logs it, moves the approved version and updates the local profile", async () => {
    const { accountId, profileId } = await account();
    await protection.enableProtection(accountId, profileId, { autoRestore: false }, { ...deps(), notify: async () => {} });
    const done = await service.applyProfileEdit(accountId, profileId, { address: { addressLines: ["Rua B, 20"], locality: "Campinas", administrativeArea: "SP", postalCode: "13000-000" } }, OWNER, deps());
    assert.ok(done.ok, JSON.stringify(done));
    assert.equal(done.protectionUpdated, true);
    assert.deepEqual(google.patches().map((p) => p.path), ["/locations/222?updateMask=storefrontAddress"]);
    assert.deepEqual((google.state.location.storefrontAddress as Json).addressLines, ["Rua B, 20"]);
    const approved = JSON.parse((await db.profileProtection.findFirstOrThrow({ where: { accountId, profileId } })).approvedJson) as Json;
    assert.equal((approved.address as Json).locality, "Campinas");
    const local = await db.googleProfile.findUniqueOrThrow({ where: { id: profileId } });
    assert.equal(local.address, "Rua B, 20, Campinas, SP, 13000-000");
    assert.equal(local.city, "Campinas");
    assert.deepEqual((await service.listProfileEdits(accountId, profileId)).map((e) => e.field), ["address"]);
  });

  it("hides the address and keeps the service area in one call to Google", async () => {
    const { accountId, profileId } = await account();
    const done = await service.applyProfileEdit(accountId, profileId, { hideAddress: true, keepServiceAreas: ["ChIJ2"] }, OWNER, deps());
    assert.ok(done.ok, JSON.stringify(done));
    assert.deepEqual(done.written, ["address", "serviceArea"]);
    assert.deepEqual(
      google.patches().map((p) => [p.path, p.body]),
      [["/locations/222?updateMask=storefrontAddress%2CserviceArea", { serviceArea: { businessType: "CUSTOMER_LOCATION_ONLY", regionCode: "BR", places: { placeInfos: [{ placeName: "Moema", placeId: "ChIJ2" }] } } }]],
    );
    assert.equal(google.state.location.storefrontAddress, undefined);
    assert.deepEqual(await service.previewProfileEdit(accountId, profileId, { keepServiceAreas: [] }, deps()), { ok: false, code: "area_needed" });
  });

  it("changes attributes from the list Google offers and refuses the rest", async () => {
    const { accountId, profileId } = await account();
    const done = await service.applyProfileEdit(accountId, profileId, { attributes: { has_wifi: false, wheelchair: "yes" } }, OWNER, deps());
    assert.ok(done.ok, JSON.stringify(done));
    assert.deepEqual(google.patches().map((p) => p.path), ["/locations/222/attributes?attributeMask=attributes%2Fhas_wifi%2Cattributes%2Fwheelchair"]);
    assert.deepEqual(google.state.attributes, [{ name: "attributes/has_wifi", values: [false] }, { name: "attributes/wheelchair", values: ["yes"] }]);
    const logged = await db.profileEdit.findFirstOrThrow({ where: { accountId, field: "attributes" } });
    const { changedAttributeLines } = await import("./model");
    assert.deepEqual(changedAttributeLines(JSON.parse(logged.beforeJson), JSON.parse(logged.afterJson), new Map(), { yes: "Yes", no: "No" }).after, ["Wi-Fi (pt-BR): No", "Cadeira de rodas (pt-BR): yes"]);
    assert.deepEqual(await service.previewProfileEdit(accountId, profileId, { attributes: { has_pool: true } }, deps()), { ok: false, code: "attribute_unknown" });
    google.state.attributesOff = true;
    assert.deepEqual(await service.previewProfileEdit(accountId, profileId, { attributes: { has_wifi: true } }, deps()), { ok: false, code: "attributes_unreadable" });
  });

  it("maps Google's refusal of an address to its text and keeps the approved address", async () => {
    const { accountId, profileId } = await account();
    await protection.enableProtection(accountId, profileId, { autoRestore: false }, { ...deps(), notify: async () => {} });
    google.state.refuse = { status: 400, body: { error: { message: "Address could not be verified." } } };
    const done = await service.applyProfileEdit(accountId, profileId, { address: { addressLines: ["Nowhere 1"], locality: "X" } }, OWNER, deps());
    assert.deepEqual(done, { ok: false, code: "recusado", detail: "Address could not be verified.", written: [] });
    const approved = JSON.parse((await db.profileProtection.findFirstOrThrow({ where: { accountId, profileId } })).approvedJson) as Json;
    assert.deepEqual((approved.address as Json).addressLines, ["Rua A, 10"]);
  });
});

describe("profile edit: address and attributes through the account API", () => {
  async function ownerKey(accountId: string) {
    const user = await db.user.create({ data: { accountId, name: "Ana dono", email: `owner-${accountId}@example.com`, passwordHash: "x", role: "dono", emailNotifications: false } });
    return db.accountApiKey.create({ data: { accountId, name: "key", prefix: "omk_test", hash: `hash-${accountId}`, scopes: ["read", "write"], createdById: user.id } });
  }

  async function call(accountId: string, key: Awaited<ReturnType<typeof ownerKey>>, name: string, args: Json = {}) {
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
      if (e instanceof AccountApiError) return `${e.status} ${e.code} ${e.message}`;
      throw e;
    }
    return "ok";
  }

  it("lists attributes, dry-runs an address and attributes, and refuses with clear messages", async () => {
    const { accountId, profileId } = await account();
    const key = await ownerKey(accountId);
    const listed = await call(accountId, key, "list_profile_attributes", { profile_id: profileId });
    assert.equal(listed.language, "pt-BR");
    assert.deepEqual((listed.attributes as Json[]).map((a) => [a.id, a.type, a.value]), [
      ["has_wifi", "boolean", true],
      ["url_menu", "url", null],
      ["wheelchair", "choice", null],
    ]);
    const dry = await call(accountId, key, "update_profile_fields", {
      profile_id: profileId,
      address: { lines: ["Rua B, 20"], city: "São Paulo", state: "SP", postal_code: "01000-001" },
      attributes: { has_wifi: false, url_menu: "bella.example/menu" },
      dry_run: true,
    });
    assert.equal(dry.reverificationRisk, true);
    assert.deepEqual((dry.changes as Json[]).map((c) => [c.field, c.before, c.after]), [
      ["address", ["Rua A, 10, São Paulo, SP, 01000-000"], ["Rua B, 20, São Paulo, SP, 01000-001"]],
      ["attributes", ["Wi-Fi (pt-BR): yes"], ["Wi-Fi (pt-BR): no", "Cardápio (pt-BR): https://bella.example/menu"]],
    ]);
    assert.equal(google.patches().length, 0);
    assert.match(await failure(call(accountId, key, "update_profile_fields", { profile_id: profileId, attributes: { has_pool: true }, dry_run: true })), /^400 attribute_unknown .*list_profile_attributes/);
    assert.match(await failure(call(accountId, key, "update_profile_fields", { profile_id: profileId, keep_service_areas: ["Lisboa"], dry_run: true })), /^400 area_unknown /);
    const address = await call(accountId, key, "get_profile_address", { profile_id: profileId });
    assert.deepEqual(address.address, { lines: ["Rua A, 10"], district: null, city: "São Paulo", state: "SP", postal_code: "01000-000", country: "BR" });
    assert.deepEqual(address.serviceAreas, [{ name: "Pinheiros", placeId: "ChIJ1" }, { name: "Moema", placeId: "ChIJ2" }]);
    assert.equal(address.addressHidden, false);
    const hidden = await call(accountId, key, "update_profile_fields", { profile_id: profileId, hide_address: true, dry_run: true });
    assert.deepEqual((hidden.changes as Json[]).map((c) => [c.field, c.after]), [
      ["address", []],
      ["service_areas", ["Pinheiros", "Moema"]],
    ]);
  });
});
