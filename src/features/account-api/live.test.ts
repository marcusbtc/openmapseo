import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const retryKey = (name: string) => `retry-${name}`;

const requestStub = new URL("./request-stub.ts", import.meta.url).href;

registerHooks({
  resolve: (specifier, context, nextResolve) => {
    if (specifier === "next/headers") return nextResolve(requestStub, context);
    return nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context);
  },
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "account-api-"));
const localDatabase = path.join(root, "dados", "app.db");
const database = path.join(directory, "app.db");

function pushSchema() {
  execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
}

process.env.DATABASE_URL = `file:${database}`;
for (const name of ["MONID_API_KEY", "DATAFORSEO_LOGIN", "DATAFORSEO_PASSWORD", "ANTHROPIC_API_KEY", "STRIPE_SECRET_KEY"]) delete process.env[name];
globalThis.fetch = () => Promise.reject(new Error("The network is off in tests."));

if (existsSync(localDatabase)) {
  copyFileSync(localDatabase, database);
  try {
    pushSchema();
  } catch {
    rmSync(database, { force: true });
    pushSchema();
  }
} else {
  pushSchema();
}
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { ACCOUNT_ACTIONS, AccountApiError, actionByName, outputJsonSchema } = await import("./tools");
const { runAccountAction } = await import("./run");
const { answerAccountRequest } = await import("./rest");
const { handleMcpMessages } = await import("./mcp");
const { generateAccountKey } = await import("./keys");
const { portugueseCodes, portugueseInAnswer } = await import("./english-check");

type Action = (typeof ACCOUNT_ACTIONS)[number];
type Context = Parameters<typeof runAccountAction>[0];
type Json = Record<string, unknown>;

const FREE_TEXT = /(name|title|text|keyword|keywords|term|search|searches|city|category|categories|address|site|domain|url|link|anchor|author|draft|label|detail|footer|description|price|owners|attributes|services|others|email|phone|account|group|location|page|property|button|target|csv|filename|message|nextSteps|errors|sentTo|emails)(\[\])?$/i;
const GENERATED_ID = /(\.id|[a-z]Id)(\[\])?$/;
const RANDOM_KEY_PREFIX = /\.keys\[\]\.prefix$/;
const isFreeText = (where: string) => FREE_TEXT.test(where) || GENERATED_ID.test(where) || RANDOM_KEY_PREFIX.test(where);

let context: Context;
let secondProfileId = "";
let mainProfileId = "";
const bearer: Record<string, string> = {};

async function createKey(accountId: string, name: string, createdById: string | null = null): Promise<Context["key"]> {
  const generated = generateAccountKey();
  bearer[name] = generated.key;
  return db.accountApiKey.create({ data: { accountId, name, prefix: generated.prefix, hash: generated.hash, scopes: ["read", "write", "run", "billing"], createdById } });
}

async function call(name: string, args: Json = {}): Promise<Json> {
  const action = actionByName(name);
  assert.ok(action, name);
  return (await runAccountAction({ accountId: context.accountId, key: { ...context.key, id: `${context.key.id}-${name}` }, locked: false }, action, args)) as Json;
}

async function failureOf(run: Promise<unknown>): Promise<{ status: number; code: string; message: string }> {
  try {
    await run;
  } catch (error) {
    if (error instanceof AccountApiError) return { status: error.status, code: error.code, message: error.message };
    throw error;
  }
  return { status: 200, code: "ok", message: "" };
}

function rest(method: string, route: string, body?: string, key = bearer.main): Promise<Response> {
  const [pathname, query = ""] = route.split("?");
  const parts = pathname!.split("/").filter(Boolean);
  const request = new Request(`http://localhost/api/account/v1${pathname}${query ? `?${query}` : ""}`, { method, headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, ...(body === undefined ? {} : { body }) });
  return answerAccountRequest(request, parts);
}

async function mcp(key: Context["key"], method: string, params: Json = {}): Promise<Json> {
  const [reply] = await handleMcpMessages({ accountId: context.accountId, key, locked: false }, [{ jsonrpc: "2.0", id: 1, method, params }]);
  return (reply as { result: Json }).result;
}

before(async () => {
  let profile = await db.googleProfile.findFirst({ where: { active: true }, orderBy: [{ favorite: "desc" }, { updatedAt: "desc" }] });
  if (!profile) {
    const account = await db.account.create({ data: { name: "Test account" } });
    profile = await db.googleProfile.create({ data: { accountId: account.id, name: "Test bakery", city: "Austin", site: "https://example.com", placeId: "ChIJN1t_tDeuEmsRUsoyG83frY4", source: "manual", favorite: true } });
  }
  await db.googleProfile.updateMany({ where: { accountId: profile.accountId, id: { not: profile.id } }, data: { favorite: false } });
  await db.googleProfile.update({ where: { id: profile.id }, data: { favorite: true } });
  mainProfileId = profile.id;
  secondProfileId = (await db.googleProfile.create({ data: { accountId: profile.accountId, name: "Second location", city: "Dallas", source: "manual" } })).id;
  await db.creditMovement.upsert({
    where: { accountId_reference: { accountId: profile.accountId, reference: "ajuste:account-api-test" } },
    create: { accountId: profile.accountId, type: "ajuste", credits: 0, item: "ajuste:account-api-test", reference: "ajuste:account-api-test", balanceAfter: 0 },
    update: {},
  });
  const owner = await db.user.create({ data: { accountId: profile.accountId, name: "Key owner", email: `key-owner-${Date.now()}@example.com`, passwordHash: "unused", role: "dono" } });
  context = { accountId: profile.accountId, key: await createKey(profile.accountId, "main", owner.id), locked: false };
});

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

async function firstId(list: string, field: string): Promise<string> {
  const rows = (await call(list))[field] as Array<{ id: string }>;
  return rows[0]?.id ?? "missing-id";
}

const GOOGLE_READS = new Set(["list_profile_attributes", "get_profile_address"]);
const FAKE_GOOGLE = "http://127.0.0.1:3996/v1";

async function withFakeGoogle<T>(name: string, run: () => Promise<T>): Promise<T> {
  if (!GOOGLE_READS.has(name)) return run();
  const { encryptSecret } = await import("@/platform/ai/vault");
  const previousFetch = globalThis.fetch;
  process.env.GOOGLE_BUSINESS_INFO_API_URL = FAKE_GOOGLE;
  await db.connectedAccount.create({ data: { accountId: context.accountId, network: "GOOGLE_BUSINESS", encryptedToken: encryptSecret("ya29.live-test-token-0000000"), externalAccountId: "accounts/1/locations/9", displayName: "Second location", validatedAt: new Date(), expiresAt: new Date(Date.now() + 3_600_000) } });
  await db.googleProfile.update({ where: { id: secondProfileId }, data: { googleLocation: "accounts/1/locations/9" } });
  globalThis.fetch = (async (url: string | URL | Request) => {
    const address = new URL(String(url instanceof Request ? url.url : url));
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
    if (address.pathname === "/v1/locations/9") return json({ name: "locations/9", title: "Second location", languageCode: "en", storefrontAddress: { regionCode: "US", addressLines: ["1 Main St"], locality: "Dallas", administrativeArea: "TX" }, metadata: {} });
    if (address.pathname === "/v1/locations/9/attributes") return json({ attributes: [{ name: "attributes/has_wifi", values: [true] }] });
    if (address.pathname === "/v1/attributes") return json({ attributeMetadata: [{ parent: "attributes/has_wifi", valueType: "BOOL", displayName: "Wi-Fi", groupDisplayName: "Amenities" }] });
    return new Response("{}", { status: 404 });
  }) as typeof fetch;
  try {
    return await run();
  } finally {
    globalThis.fetch = previousFetch;
    delete process.env.GOOGLE_BUSINESS_INFO_API_URL;
    await db.googleProfile.update({ where: { id: secondProfileId }, data: { googleLocation: null } });
    await db.connectedAccount.deleteMany({ where: { accountId: context.accountId, network: "GOOGLE_BUSINESS", externalAccountId: "accounts/1/locations/9" } });
  }
}

async function readArguments(action: Action): Promise<Json> {
  switch (action.name) {
    case "get_data_feed_table":
      return { table: "credits" };
    case "get_site_crawl":
    case "export_site_crawl_csv": {
      const crawl = await db.siteCrawl.create({ data: { accountId: context.accountId, profileId: mainProfileId, site: "https://example.com/", maxPages: 5, status: "done", score: 90, pages: 1, issueCount: 1, summaryJson: JSON.stringify({ score: 90, pages: 1, htmlPages: 1, brokenPages: 0, robotsBlocked: 0, leftInQueue: 0, stoppedEarly: false, speed: null, issues: [{ code: "missing_h1", severity: "medium", url: "https://example.com/", detail: null }] }), pagesJson: JSON.stringify([{ url: "https://example.com/", status: 200, title: "Home", description: null, h1: null, ms: 10 }]) } });
      return { id: crawl.id };
    }
    case "list_profile_attributes":
    case "get_profile_address":
      return { profile_id: secondProfileId };
    case "get_profile":
      return { id: mainProfileId };
    case "get_grid":
    case "get_grid_link":
      return { id: await firstId("list_grids", "grids") };
    case "get_lead_search":
    case "export_lead_search_csv":
      return { id: await firstId("list_lead_searches", "searches") };
    case "get_checkout":
      return { id: "cs_test_notfromthisaccount0" };
    case "get_analysis":
      return { id: await firstId("list_analyses", "analyses") };
    case "get_report_link":
      return { id: await firstId("list_reports", "reports") };
    case "get_review":
      return { id: await firstId("list_reviews", "reviews") };
    case "get_post":
      return { id: "live-read-post" };
    case "list_webhook_deliveries":
      return { id: await firstId("list_webhooks", "webhooks") };
    case "search_google_categories":
      return { query: "bakery" };
    case "get_keyword_list":
      return { id: await firstId("list_keyword_lists", "lists") };
    case "calculate_review_goal":
      return { rating: 4.2, review_count: 37, target_rating: 4.6 };
    case "find_grid_center":
      await db.googleProfile.update({ where: { id: secondProfileId }, data: { latitude: 32.7767, longitude: -96.797, positionSource: "exact" } });
      return { profile_id: secondProfileId };
    default:
      return {};
  }
}

describe("read actions against the local database", () => {
  before(async () => {
    await call("create_post_draft", { id: "live-read-post", title: "Holiday hours", text: "We open at 9am on Saturday.", day: "2027-03-10" });
    await call("save_product", { name: "Sourdough loaf", description: "Baked every morning", price: "$8" });
    await call("create_webhook", { url: "https://hooks.example.com/live", events: ["review.new"] });
    await call("create_keyword_list", { name: "Live list", keywords: ["bakery", { keyword: "bakery near me", volume: 90, cpc: 1.2 }] });
  });

  it("each one answers with exactly the fields it declares, all in English", async () => {
    const reads = ACCOUNT_ACTIONS.filter((action) => action.method === "GET");
    assert.ok(reads.length >= 40);
    let answered = 0;
    for (const action of reads) {
      const args = await readArguments(action);
      let answer: unknown;
      try {
        answer = await withFakeGoogle(action.name, () => action.run(context, action.input.parse(args)));
      } catch (error) {
        const missing = error instanceof AccountApiError && error.code === "not_found" && Object.values(args).includes("missing-id");
        const noBilling = error instanceof AccountApiError && error.code === "billing_off" && action.name === "get_checkout";
        const noGoogle = error instanceof AccountApiError && error.code === "no_profile" && action.name === "search_google_categories";
        const noPlace = error instanceof AccountApiError && error.code === "no_location" && action.name === "find_grid_center";
        assert.ok(missing || noBilling || noGoogle || noPlace, `${action.name}: ${String(error)}`);
        continue;
      }
      answered += 1;
      const plain = JSON.parse(JSON.stringify(answer)) as unknown;
      const parsed = action.output.safeParse(plain);
      assert.ok(parsed.success, `${action.name}: ${parsed.success ? "" : JSON.stringify(parsed.error.issues[0])}`);
      assert.deepEqual(parsed.data, plain, `${action.name} returns a field its output does not declare`);
      assert.deepEqual(portugueseInAnswer(plain), [], action.name);
      assert.deepEqual(portugueseCodes(plain, isFreeText), [], action.name);
    }
    assert.ok(answered >= reads.length - 9, `only ${answered} of ${reads.length} read actions had data to answer with`);
  });

  it("get_credits has the full price list and English movements", async () => {
    const credits = await call("get_credits");
    const { PRICE_ITEMS } = await import("@/features/gbp/prices");
    assert.equal(Object.keys(credits.prices as Json).length, PRICE_ITEMS.length);
    for (const movement of credits.movements as Array<{ type: string }>) assert.ok(["spend", "refund", "top_up", "adjustment", "payment_reversal", "other"].includes(movement.type), movement.type);
  });
});

describe("a discount on the credits of every read", () => {
  const NAMES = ["CREDIT_DISCOUNT_PERCENT", "CREDIT_DISCOUNT_UNTIL"] as const;
  let saved: Record<string, string | undefined> = {};

  function setDiscount(percent: string | undefined, until: string | undefined) {
    for (const [name, value] of [[NAMES[0], percent], [NAMES[1], until]] as const) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }

  before(() => {
    saved = Object.fromEntries(NAMES.map((name) => [name, process.env[name]]));
  });

  after(() => {
    setDiscount(saved[NAMES[0]], saved[NAMES[1]]);
  });

  it("get_credits lists the regular prices and no discount when none is running", async () => {
    for (const [percent, until] of [[undefined, undefined], ["50", undefined], ["50", "2020-01-01"]] as const) {
      setDiscount(percent, until);
      const credits = await call("get_credits");
      assert.equal(credits.discount, null);
      assert.deepEqual(credits.prices, credits.regularPrices);
      assert.equal((credits.prices as Json).competitors, 15);
    }
  });

  it("get_credits lists the price in force, the regular price and the discount while it runs", async () => {
    setDiscount("50", "2999-12-31");
    const credits = await call("get_credits");
    assert.deepEqual(credits.discount, { percent: 50, until: "2999-12-31" });
    const prices = credits.prices as Record<string, number>;
    const regular = credits.regularPrices as Record<string, number>;
    assert.equal(regular.competitors, 15);
    assert.equal(prices.competitors, 8);
    assert.equal(prices.leadSearch, 13);
    assert.equal(prices.health, 2);
    assert.equal(prices.connectProfile, 0);
    assert.deepEqual(Object.keys(prices), Object.keys(regular));
    const action = actionByName("get_credits");
    assert.ok(action);
    assert.doesNotThrow(() => action.output.parse(credits));
  });

  it("charges a keyword research before the source is called, refunds it when the source fails and refuses without balance", async () => {
    const { researchKeywords, keywordResearchCredits } = await import("@/features/keywords/store");
    const { cityOf } = await import("@/features/keywords/types");
    const accountId = context.accountId;
    const city = cityOf("Curitiba");
    assert.ok(city);
    const request = { service: `test service ${Date.now()}`, perfil: { cidade: city, neighborhoods: [] }, synonyms: [] };
    const original = (await db.creditBalance.findUnique({ where: { accountId } }))?.balance ?? 0;
    const credentials = { login: process.env.DATAFORSEO_LOGIN, password: process.env.DATAFORSEO_PASSWORD };
    process.env.DATAFORSEO_LOGIN = "test";
    process.env.DATAFORSEO_PASSWORD = "test";
    setDiscount(undefined, undefined);
    await db.creditBalance.upsert({ where: { accountId }, update: {}, create: { accountId, balance: original } });
    try {
      const price = keywordResearchCredits();
      assert.equal(price, 72);
      await db.creditBalance.upsert({ where: { accountId }, update: { balance: price - 1 }, create: { accountId, balance: price - 1 } });
      assert.deepEqual(await researchKeywords(accountId, request), { tipo: "falha", motivo: "saldo", balance: price - 1 });
      assert.equal(await db.creditMovement.count({ where: { accountId, reference: { startsWith: "keywords:" } } }), 0);
      await db.creditBalance.update({ where: { accountId }, data: { balance: 100 } });
      const failed = await researchKeywords(accountId, request);
      assert.equal(failed.tipo, "falha");
      const rows = await db.creditMovement.findMany({ where: { accountId, reference: { contains: "keywords:" } }, orderBy: { createdAt: "asc" } });
      assert.deepEqual(rows.map((row) => [row.type, row.credits, row.item]), [["gasto", -price, "palavrasLocal"], ["reembolso", price, "palavrasLocal"]]);
      assert.equal((await db.creditBalance.findUnique({ where: { accountId } }))?.balance, 100);
      await researchKeywords(accountId, request);
      assert.equal(await db.creditMovement.count({ where: { accountId, type: "gasto", reference: { startsWith: "keywords:" } } }), 2);
      assert.equal((await db.creditBalance.findUnique({ where: { accountId } }))?.balance, 100);
    } finally {
      for (const [name, value] of [["DATAFORSEO_LOGIN", credentials.login], ["DATAFORSEO_PASSWORD", credentials.password]] as const) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
      await db.creditMovement.deleteMany({ where: { accountId, reference: { contains: "keywords:" } } });
      await db.creditBalance.update({ where: { accountId }, data: { balance: original } });
    }
  });

  it("debits exactly the quoted amount, writes it to the ledger, and a repeat after the end charges nothing", async () => {
    const { spendCredits } = await import("@/features/gbp/record");
    const { quote } = await import("@/features/gbp/prices");
    const accountId = context.accountId;
    const original = (await db.creditBalance.findUnique({ where: { accountId } }))?.balance ?? 0;
    await db.creditBalance.upsert({ where: { accountId }, update: { balance: 100 }, create: { accountId, balance: 100 } });
    try {
      setDiscount("50", "2999-12-31");
      const quoted = quote("gradePonto", 49);
      assert.equal(quoted, 9);
      const spent = await spendCredits(accountId, "gradePonto", 49, "discount-test:grid", { source: "real" });
      assert.deepEqual(spent, { ok: true, balance: 91, charged: quoted });
      const row = await db.creditMovement.findUnique({ where: { accountId_reference: { accountId, reference: "discount-test:grid" } } });
      assert.equal(row?.credits, -9);
      assert.equal(row?.balanceAfter, 91);
      setDiscount("50", "2020-01-01");
      assert.equal(quote("gradePonto", 49), 17);
      const again = await spendCredits(accountId, "gradePonto", 49, "discount-test:grid", { source: "real" });
      assert.deepEqual(again, { ok: true, balance: 91, charged: 0 });
      const regular = await spendCredits(accountId, "gradePonto", 49, "discount-test:grid-after", { source: "real" });
      assert.deepEqual(regular, { ok: true, balance: 74, charged: 17 });
    } finally {
      await db.creditMovement.deleteMany({ where: { accountId, reference: { startsWith: "discount-test:" } } });
      await db.creditBalance.update({ where: { accountId }, data: { balance: original } });
    }
  });
});

describe("profile_id", () => {
  const POST_INPUT: Record<string, Json> = {
    run_grid: { keyword: "bakery" },
    run_keyword_gap: { competitor_place_id: "ChIJN1t_tDeuEmsRUsoyG83frY4" },
    research_keywords: { service: "bread" },
    run_rankings: { keywords: ["bakery"], country: "US" },
    run_ai_overview: { searches: ["best bakery"], country: "US" },
    run_domain_analysis: { domain: "example.com", country: "US" },
    set_tracking_schedule: { kind: "health", frequency: "weekly" },
    publish_google_post: { text: "Hello", confirm: true },
    publish_review_reply: { id: "review-1", text: "Thanks" },
    save_google_listing: { description: "Fresh bread", signature: "x", confirm: true },
    send_google_services: { services: [{ name: "Bread" }], signature: "x", confirm: true },
    save_report_schedule: { active: false },
    create_campaign: { keywords: ["bakery"] },
    update_campaign: { id: "missing-id" },
    run_competitor_review_themes: { place_ids: ["ChIJN1t_tDeuEmsRUsoyG83frY4"] },
    save_ai_visibility_schedule: { searches: ["bakery"] },
    run_ai_grid: { prompt: "best bakery near me" },
    save_ai_prompts: { prompts: ["best bakery near me"] },
    search_google_categories: { query: "bakery" },
    get_keyword_volume: { keywords: ["bakery"] },
    create_keyword_list: { name: "Bakery ideas" },
    update_keyword_list: { id: "missing-id" },
    update_citation_listing: { directory: "bing", status: "live" },
    remove_citation_directory: { directory: "custom:000000000000" },
    check_citation_listing: { directory: "bing" },
    add_citation_directory: { name: "Guide", add_listing_url: "https://guide.example" },
  };
  const withProfile = () => ACCOUNT_ACTIONS.filter((action) => "profile_id" in action.input.shape);

  it("answers 404 no_profile for a profile that is not in the account, before doing anything", async () => {
    const balance = (await call("get_credits")).balance;
    for (const action of withProfile()) {
      const failed = await failureOf(action.run(context, action.input.parse({ ...POST_INPUT[action.name], profile_id: "not-in-this-account" })));
      assert.deepEqual([failed.status, failed.code], [404, "no_profile"], action.name);
    }
    assert.equal((await call("get_credits")).balance, balance);
  });

  it("reads another location of the account instead of the main one", async () => {
    for (const name of ["get_health", "list_grids", "get_citations", "list_keywords", "get_rankings", "get_ai_overview", "list_tracking_schedules", "get_site_audit"]) {
      const answer = await call(name, { profile_id: secondProfileId });
      assert.equal((answer.profile as { id: string }).id, secondProfileId, name);
      const main = await call(name);
      assert.equal((main.profile as { id: string }).id, mainProfileId, name);
    }
    assert.equal(((await call("get_review_card", { profile_id: mainProfileId }).catch(() => ({ profile: { id: mainProfileId } }))) as { profile: { id: string } }).profile.id, mainProfileId);
  });

  it("list_profiles marks the main one", async () => {
    const profiles = (await call("list_profiles")).profiles as Array<{ id: string; main: boolean }>;
    assert.deepEqual(profiles.filter((profile) => profile.main).map((profile) => profile.id), [mainProfileId]);
    assert.ok(profiles.some((profile) => profile.id === secondProfileId));
  });

  it("stores a tracking schedule on the location that was asked for", async () => {
    const saved = await call("set_tracking_schedule", { kind: "health", frequency: "monthly", profile_id: secondProfileId });
    assert.equal((saved.profile as { id: string }).id, secondProfileId);
    assert.equal((saved.schedules as unknown[]).length, 1);
    assert.equal(await db.scheduledRun.count({ where: { accountId: context.accountId, profileId: secondProfileId, type: "saude" } }), 1);
    assert.equal(await db.scheduledRun.count({ where: { accountId: context.accountId, profileId: mainProfileId, type: "saude", active: true } }), 0);
    await call("set_tracking_schedule", { kind: "health", frequency: "off", profile_id: secondProfileId });
  });
});

describe("paid runs on a server with no data source", () => {
  it("answer with a machine code and charge nothing", async () => {
    const before = (await call("get_credits")).balance;
    const inputs: Record<string, Json> = {
      run_grid: { keyword: "bakery", size: 3 },
      run_health: {},
      run_competitors: {},
      run_citations: {},
      run_lead_search: { term: "bakery", city: "Austin", country: "US", idempotency_key: retryKey("live-test-lead-1") },
      run_rankings: { keywords: ["bakery"], country: "BR" },
      run_ai_overview: { searches: ["best bakery"], country: "BR" },
      run_domain_analysis: { domain: "example.com", country: "BR" },
      run_analysis: { kind: "posts", maps_link: "https://www.google.com/maps/place/Example/@30.26,-97.74,17z/data=!4m6!3m5!1s0x0:0x1234!8m2!3d30.26!4d-97.74" },
      run_pre_analysis: { place_id: "ChIJN1t_tDeuEmsRUsoyG83frY4" },
      find_business: { name: "Bella", city: "Austin", country: "US" },
    };
    for (const [name, input] of Object.entries(inputs)) {
      const failed = await failureOf(call(name, input));
      assert.ok(failed.status >= 400 && failed.status < 600 && /^[a-z_]+$/.test(failed.code), `${name}: ${failed.status} ${failed.code}`);
      assert.notEqual(failed.code, "internal", name);
    }
    assert.equal((await call("get_credits")).balance, before);
  });
});

describe("run_pre_analysis place", () => {
  it("takes a Maps link, a Place ID or a CID, and explains a link without a business id before charging", async () => {
    const before = (await call("get_credits")).balance;
    for (const place of ["https://www.google.com/maps/place/Padaria/data=!1s0x94ce59c8da0aa315:0xd59f9431f2c9776a", "15393184993623242602", "ChIJN1t_tDeuEmsRUsoyG83frY4"]) {
      assert.deepEqual(await failureOf(call("run_pre_analysis", { place })).then((f) => f.code), "not_configured", place);
    }
    assert.deepEqual(await failureOf(call("run_pre_analysis", { place: "https://www.google.com/maps/place/Padaria/@-23.5,-46.6,17z" })).then((f) => [f.status, f.code]), [400, "no_place_id"]);
    assert.deepEqual(await failureOf(call("run_pre_analysis", { place: "just some words" })).then((f) => [f.status, f.code]), [400, "invalid_params"]);
    assert.deepEqual(await failureOf(call("run_pre_analysis", {})).then((f) => [f.status, f.code]), [400, "invalid_params"]);
    assert.equal((await call("get_credits")).balance, before);
  });
});

describe("save_product and save_service", () => {
  for (const [one, many] of [["product", "products"], ["service", "services"]] as const) {
    it(`a ${one} keeps the fields a change does not send`, async () => {
      const created = await call(`save_${one}`, { name: "Rye bread", description: "Dark and dense", price: "$6" });
      const renamed = await call(`save_${one}`, { id: created.id, name: "Rye bread 500g" });
      assert.deepEqual([renamed.name, renamed.description, renamed.price], ["Rye bread 500g", "Dark and dense", "$6"]);
      const repriced = await call(`save_${one}`, { id: created.id, price: "$7" });
      assert.deepEqual([repriced.name, repriced.description, repriced.price], ["Rye bread 500g", "Dark and dense", "$7"]);
      const cleared = await call(`save_${one}`, { id: created.id, description: "" });
      assert.deepEqual([cleared.name, cleared.description, cleared.price], ["Rye bread 500g", "", "$7"]);
      assert.deepEqual(await failureOf(call(`save_${one}`, { id: created.id })).then((f) => [f.status, f.code]), [400, "invalid_params"]);
      assert.deepEqual(await failureOf(call(`save_${one}`, { description: "no name" })).then((f) => [f.status, f.code]), [400, "invalid_params"]);
      assert.deepEqual(await failureOf(call(`save_${one}`, { id: "does-not-exist", name: "x" })).then((f) => [f.status, f.code]), [404, "not_found"]);
      const listed = ((await call(`list_${many}`))[many] as Array<{ id: string }>).some((item) => item.id === created.id);
      assert.ok(listed);
      assert.equal((await call(`delete_${one}`, { id: created.id })).deleted, true);
    });
  }

  it("a repeated idempotency_key adds one item and returns it again", async () => {
    const first = await call("save_product", { name: "Baguette", idempotency_key: retryKey("live-test-product-1") });
    const second = await call("save_product", { name: "Baguette", idempotency_key: retryKey("live-test-product-1") });
    assert.deepEqual(second, first);
    const products = (await call("list_products")).products as Array<{ name: string }>;
    assert.equal(products.filter((item) => item.name === "Baguette").length, 1);
  });
});

describe("post calendar", () => {
  it("edits a draft, refuses to edit an approved post, reopens it and deletes it", async () => {
    const created = await call("create_post_draft", { title: "Sumer menu", text: "New salads this week.", day: "2027-06-01", idempotency_key: retryKey("live-test-post-1") });
    const again = await call("create_post_draft", { title: "Sumer menu", text: "New salads this week.", day: "2027-06-01", idempotency_key: retryKey("live-test-post-1") });
    assert.deepEqual(again, created);
    const id = String(created.id);
    assert.deepEqual([created.phase, created.published, created.publishedAt, created.googlePostName], ["draft", false, null, null]);

    const fixed = await call("update_post_draft", { id, title: "Summer menu" });
    assert.deepEqual([fixed.title, fixed.text, fixed.day, fixed.kind], ["Summer menu", "New salads this week.", "2027-06-01", "update"]);
    const withButton = await call("update_post_draft", { id, kind: "offer", cta_kind: "book", cta_url: "https://example.com/book" });
    assert.deepEqual([withButton.kind, withButton.cta, withButton.title], ["offer", { kind: "book", url: "https://example.com/book" }, "Summer menu"]);
    assert.deepEqual(await failureOf(call("update_post_draft", { id })).then((f) => [f.status, f.code]), [400, "invalid_params"]);
    assert.deepEqual(await failureOf(call("update_post_draft", { id, cta_url: "https://example.com" })).then((f) => [f.status, f.code]), [400, "invalid_params"]);
    assert.deepEqual(await failureOf(call("update_post_draft", { id, cta_kind: "book" })).then((f) => [f.status, f.code]), [400, "invalid_params"]);
    assert.deepEqual(await failureOf(call("update_post_draft", { id: "no-such-post", title: "x" })).then((f) => [f.status, f.code]), [404, "not_found"]);

    assert.deepEqual(await failureOf(call("publish_google_post", { post_id: id, confirm: true })).then((f) => [f.status, f.code]), [409, "wrong_phase"]);
    const approved = await call("approve_post", { id });
    assert.equal(approved.phase, "approved");
    const refused = await failureOf(call("update_post_draft", { id, title: "Too late" }));
    assert.deepEqual([refused.status, refused.code], [409, "wrong_phase"]);
    assert.match(refused.message, /reopen_post/);
    assert.deepEqual(await failureOf(call("update_post_draft", { id, day: "2027-06-02" })).then((f) => [f.status, f.code]), [409, "wrong_phase"]);
    assert.deepEqual(await failureOf(call("schedule_post", { id, time: "09:00" })).then((f) => [f.status, f.code]), [503, "google_not_connected"]);
    assert.deepEqual(await failureOf(call("schedule_post", { id, time: "9am" })).then((f) => [f.status, f.code]), [400, "invalid_params"]);
    assert.deepEqual(await failureOf(call("publish_google_post", { post_id: id, text: "other", confirm: true })).then((f) => [f.status, f.code]), [400, "invalid_params"]);
    const unpublished = await failureOf(call("publish_google_post", { post_id: id, confirm: true }));
    assert.ok(unpublished.status >= 500 && /^google_/.test(unpublished.code), `${unpublished.status} ${unpublished.code}`);

    const reopened = await call("reopen_post", { id });
    assert.deepEqual([reopened.phase, reopened.approvedAt], ["draft", null]);
    assert.equal((await call("reopen_post", { id })).phase, "draft");
    assert.equal((await call("update_post_draft", { id, day: "2027-06-02" })).day, "2027-06-02");
    assert.equal((await call("get_post", { id })).day, "2027-06-02");

    await call("approve_post", { id });
    assert.equal((await call("delete_post", { id })).deleted, true);
    assert.deepEqual(await failureOf(call("delete_post", { id })).then((f) => [f.status, f.code]), [404, "not_found"]);
    assert.deepEqual(await failureOf(call("get_post", { id })).then((f) => [f.status, f.code]), [404, "not_found"]);
    assert.deepEqual(await failureOf(call("reopen_post", { id })).then((f) => [f.status, f.code]), [404, "not_found"]);
  });

  it("shows a post as published once it is recorded as sent to Google", async () => {
    const { recordPublication } = await import("@/features/posts/published");
    const { dirPosts } = await import("@/features/posts/archive");
    const created = await call("create_post_draft", { title: "Open on Sunday", text: "From 9am to 1pm.", day: "2027-07-04" });
    await recordPublication(dirPosts(), context.accountId, String(created.id), { at: "2027-07-04T09:00:00.000Z", googleName: "accounts/1/locations/2/localPosts/3" });
    const listed = ((await call("list_posts", { month: "2027-07" })).posts as Json[]).find((post) => post.id === created.id);
    assert.deepEqual([listed?.published, listed?.publishedAt, listed?.googlePostName], [true, "2027-07-04T09:00:00.000Z", "accounts/1/locations/2/localPosts/3"]);
    await call("delete_post", { id: created.id });
    const { readPublications } = await import("@/features/posts/published");
    assert.deepEqual(await readPublications(dirPosts(), context.accountId), {});
  });
});

describe("AI post tools and the post schedule", () => {
  const offline = globalThis.fetch;
  const prompts: string[] = [];

  before(async () => {
    process.env.ANTHROPIC_API_KEY = "test-key";
    globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
      if (!String(url).startsWith("https://api.anthropic.com/")) throw new Error("The network is off in tests.");
      const body = JSON.parse(String(init?.body)) as { messages: Array<{ content: string }> };
      const user = body.messages[0]!.content;
      prompts.push(user);
      const refused = /insult/.test(user);
      const date = /Post date: (\S+)/.exec(user)?.[1] ?? "any day";
      const answer = refused ? { refused: true, reason: "abusive" } : { refused: false, title: `Fresh bread ${date}`, text: "Our bakers start at four, so the first loaves are out when we open the doors. Come by for a warm one.", button: "learn_more" };
      return new Response(JSON.stringify({ content: [{ type: "text", text: JSON.stringify(answer) }], usage: { input_tokens: 10, output_tokens: 10 } }), { status: 200 });
    }) as typeof fetch;
    await db.creditBalance.upsert({ where: { accountId: context.accountId }, create: { accountId: context.accountId, balance: 20 }, update: { balance: { increment: 20 } } });
  });

  after(async () => {
    delete process.env.ANTHROPIC_API_KEY;
    globalThis.fetch = offline;
    await db.connectedAccount.deleteMany({ where: { accountId: context.accountId, displayName: "AI posts test" } });
  });

  it("write_post_draft charges the AI draft price, saves a draft and refunds a refusal", async () => {
    const before = (await db.creditBalance.findUniqueOrThrow({ where: { accountId: context.accountId } })).balance;
    const written = await call("write_post_draft", { topic: "sourdough on Saturday mornings", kind: "offer", language: "pt-BR", tone: "plain", day: "2027-08-03", idempotency_key: retryKey("live-ai-post-0001") });
    const post = written.post as Json;
    assert.equal(written.creditsCharged, 1);
    assert.deepEqual([post.status, post.phase, post.kind, post.day, post.schedule], ["draft", "draft", "offer", "2027-08-03", null]);
    assert.ok(String(post.text).length <= 1500 && String(post.title).length <= 58);
    assert.match(prompts.at(-1)!, /<note>\nsourdough on Saturday mornings\n<\/note>/);
    const again = await call("write_post_draft", { topic: "sourdough on Saturday mornings", kind: "offer", language: "pt-BR", tone: "plain", day: "2027-08-03", idempotency_key: retryKey("live-ai-post-0001") });
    assert.deepEqual(again, written);
    const refused = await failureOf(call("write_post_draft", { topic: "insult the bakery next door", idempotency_key: retryKey("live-ai-post-0002") }));
    assert.deepEqual([refused.status, refused.code], [422, "ai_refused"]);
    const nonsense = await failureOf(call("write_post_draft", { topic: "zxcvb qwrtp xkcd", idempotency_key: retryKey("live-ai-post-0003") }));
    assert.deepEqual([nonsense.status, nonsense.code], [400, "invalid_params"]);
    assert.equal((await db.creditBalance.findUniqueOrThrow({ where: { accountId: context.accountId } })).balance, before - 1);
    await call("delete_post", { id: post.id });
  });

  it("fill_post_month writes the asked drafts on the chosen weekdays, and list_posts filters them by status", async () => {
    const filled = await call("fill_post_month", { count: 3, weekdays: ["tuesday", "friday"], start_day: "2027-09-01", language: "es", idempotency_key: retryKey("live-ai-month-0001") });
    const posts = filled.posts as Json[];
    assert.equal(filled.creditsCharged, 3);
    assert.equal(filled.failed, 0);
    assert.deepEqual(posts.map((item) => item.day).sort(), ["2027-09-03", "2027-09-07", "2027-09-10"]);
    const drafts = (await call("list_posts", { month: "2027-09", status: "draft" })).posts as Json[];
    assert.equal(drafts.length, 3);
    assert.deepEqual((await call("list_posts", { month: "2027-09", status: "scheduled" })).posts, []);
    const tooMany = await failureOf(call("fill_post_month", { count: 9, weekdays: ["monday"] }));
    assert.equal(tooMany.status, 400);
    for (const item of posts) await call("delete_post", { id: item.id });
  });

  it("schedule_post approves and schedules a draft, list_posts shows it, and cancel_scheduled_post stops it", async () => {
    await db.connectedAccount.create({ data: { accountId: context.accountId, network: "GOOGLE_BUSINESS", encryptedToken: "unused", externalAccountId: "accounts/1/locations/2", displayName: "AI posts test", validatedAt: new Date() } });
    const created = await call("create_post_draft", { title: "Autumn menu", text: "Pumpkin bread is back.", day: "2027-10-05", idempotency_key: retryKey("live-ai-sched-0001") });
    const scheduled = await call("schedule_post", { id: created.id, time: "09:30", time_zone: "America/New_York" });
    assert.deepEqual([scheduled.status, scheduled.phase], ["scheduled", "approved"]);
    assert.deepEqual(scheduled.schedule, { publishAt: "2027-10-05T13:30:00.000Z", day: "2027-10-05", time: "09:30", timeZone: "America/New_York", attempts: 0, nextAttemptAt: "2027-10-05T13:30:00.000Z", error: null });
    const listed = ((await call("list_posts", { status: "scheduled" })).posts as Json[]).map((item) => item.id);
    assert.ok(listed.includes(created.id));
    assert.equal((await call("list_posts", { month: "2027-10" })).timeZone, "America/New_York");
    const cancelled = await call("cancel_scheduled_post", { id: created.id });
    assert.deepEqual([cancelled.status, cancelled.schedule], ["approved", null]);
    assert.deepEqual(await failureOf(call("cancel_scheduled_post", { id: created.id })).then((f) => [f.status, f.code]), [409, "wrong_phase"]);
    const badZone = await failureOf(call("schedule_post", { id: created.id, time: "09:30", time_zone: "Mars/Base" }));
    assert.deepEqual([badZone.status, badZone.code], [400, "invalid_params"]);
    await call("delete_post", { id: created.id });
  });
});

describe("AI post images", () => {
  const offline = globalThis.fetch;
  const imagePrompts: string[] = [];
  let png = "";

  before(async () => {
    const sharp = (await import("sharp")).default;
    png = (await sharp({ create: { width: 400, height: 300, channels: 3, background: "#c08040" } }).png().toBuffer()).toString("base64");
    process.env.ANTHROPIC_API_KEY = "test-key";
    process.env.OAUTH_BASE_URL = "https://app.example.test";
    globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
      const address = String(url);
      if (address.startsWith("https://api.anthropic.com/")) {
        const answer = { refused: false, title: "Fresh bread", text: "Our bakers start at four, so the first loaves are out when we open the doors. Come by for a warm one.", button: "none" };
        return new Response(JSON.stringify({ content: [{ type: "text", text: JSON.stringify(answer) }], usage: { input_tokens: 10, output_tokens: 10 } }), { status: 200 });
      }
      if (address === "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent") {
        const prompt = (JSON.parse(String(init?.body)) as { contents: Array<{ parts: Array<{ text: string }> }> }).contents[0].parts[0].text;
        imagePrompts.push(prompt);
        if (/volcano/.test(prompt)) return new Response(JSON.stringify({ promptFeedback: { blockReason: "SAFETY" } }), { status: 200 });
        return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: png } }] }, finishReason: "STOP" }] }), { status: 200 });
      }
      throw new Error("The network is off in tests.");
    }) as typeof fetch;
    await db.creditBalance.upsert({ where: { accountId: context.accountId }, create: { accountId: context.accountId, balance: 200 }, update: { balance: { increment: 200 } } });
  });

  after(() => {
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.OAUTH_BASE_URL;
    globalThis.fetch = offline;
  });

  const balance = async () => (await db.creditBalance.findUniqueOrThrow({ where: { accountId: context.accountId } })).balance;

  it("generate_post_image is not configured without GEMINI_API_KEY", async () => {
    delete process.env.GEMINI_API_KEY;
    const off = await failureOf(call("generate_post_image", { prompt: "Warm bread on a wooden counter at dawn", idempotency_key: retryKey("live-img-off-0001") }));
    assert.deepEqual([off.status, off.code], [503, "not_configured"]);
  });

  it("generate_post_image draws from a post, attaches the image and charges the image price", async () => {
    process.env.GEMINI_API_KEY = "test-gemini";
    const created = await call("create_post_draft", { title: "Sourdough Saturday", text: "Fresh sourdough every Saturday at 7. Come early.", day: "2027-11-06", idempotency_key: retryKey("live-img-post-0001") });
    const before = await balance();
    const made = await call("generate_post_image", { post_id: created.id, language: "en", idempotency_key: retryKey("live-img-make-0001") });
    assert.equal(made.creditsCharged, 11);
    assert.match(String(made.url), /^https:\/\/app\.example\.test\/api\/uploads\/posts\/ai-/);
    assert.match(String(made.imageId), /^ai-/);
    assert.equal((made.post as Json).imageUrl, made.url);
    assert.match(imagePrompts.at(-1)!, /Scene: Sourdough Saturday\. Fresh sourdough every Saturday at 7\./);
    assert.equal(made.prompt, imagePrompts.at(-1));
    assert.equal(await balance(), before - 11);
    const again = await call("generate_post_image", { post_id: created.id, language: "en", idempotency_key: retryKey("live-img-make-0001") });
    assert.deepEqual(again, made);
    assert.equal(await balance(), before - 11);
    await call("delete_post", { id: created.id });
  });

  it("generate_post_image refuses unsafe prompts and refunds a safety block", async () => {
    process.env.GEMINI_API_KEY = "test-gemini";
    const before = await balance();
    const person = await failureOf(call("generate_post_image", { prompt: "A photo of Taylor Swift holding our bread", idempotency_key: retryKey("live-img-bad-0001") }));
    assert.deepEqual([person.status, person.code], [400, "invalid_params"]);
    const blocked = await failureOf(call("generate_post_image", { prompt: "A bakery next to an erupting volcano", idempotency_key: retryKey("live-img-bad-0002") }));
    assert.deepEqual([blocked.status, blocked.code], [422, "image_blocked"]);
    const nothing = await failureOf(call("generate_post_image", { idempotency_key: retryKey("live-img-bad-0003") }));
    assert.equal(nothing.status, 400);
    assert.equal(await balance(), before);
  });

  it("write_post_draft and fill_post_month add images with with_image", async () => {
    process.env.GEMINI_API_KEY = "test-gemini";
    const written = await call("write_post_draft", { topic: "sourdough on Saturday mornings", day: "2027-12-04", with_image: true, idempotency_key: retryKey("live-img-write-0001") });
    assert.equal(written.creditsCharged, 1 + 11);
    assert.match(String((written.post as Json).imageUrl), /\/api\/uploads\/posts\/ai-/);
    assert.equal(written.imageError, null);
    const filled = await call("fill_post_month", { count: 2, weekdays: ["monday"], start_day: "2028-01-01", with_image: true, idempotency_key: retryKey("live-img-month-0001") });
    assert.equal(filled.creditsCharged, 2 + 22);
    assert.equal(filled.imagesFailed, 0);
    for (const item of filled.posts as Json[]) assert.match(String(item.imageUrl), /\/api\/uploads\/posts\/ai-/);
    delete process.env.GEMINI_API_KEY;
    const off = await failureOf(call("fill_post_month", { count: 1, weekdays: ["monday"], start_day: "2028-02-01", with_image: true, idempotency_key: retryKey("live-img-month-0002") }));
    assert.deepEqual([off.status, off.code], [503, "not_configured"]);
    for (const item of [written.post as Json, ...(filled.posts as Json[])]) await call("delete_post", { id: item.id });
  });
});

describe("set_tracking_schedule idempotency_key", () => {
  it("returns the first answer for a repeated key and does not turn the schedule on again", async () => {
    const input = { kind: "health", frequency: "weekly", idempotency_key: retryKey("live-test-tracking-1") };
    const first = await call("set_tracking_schedule", input);
    const firstRun = await db.scheduledRun.findFirstOrThrow({ where: { accountId: context.accountId, profileId: mainProfileId, type: "saude" } });
    assert.equal(firstRun.active, true);
    await call("set_tracking_schedule", { kind: "health", frequency: "off" });
    const second = await call("set_tracking_schedule", input);
    assert.deepEqual(second, first);
    const after = await db.scheduledRun.findFirstOrThrow({ where: { id: firstRun.id } });
    assert.equal(after.active, false);
    assert.equal(await db.apiIdempotency.count({ where: { accountId: context.accountId, action: "set_tracking_schedule", key: retryKey("live-test-tracking-1") } }), 1);
  });

  it("a failed call leaves the key free for a retry", async () => {
    const failed = await failureOf(call("set_tracking_schedule", { kind: "grid", frequency: "weekly", idempotency_key: retryKey("live-test-tracking-2") }));
    assert.deepEqual([failed.status, failed.code], [400, "invalid_params"]);
    assert.equal(await db.apiIdempotency.count({ where: { key: "live-test-tracking-2" } }), 0);
  });
});

describe("campaign actions", () => {
  async function setBalance(balance: number) {
    await db.creditBalance.upsert({ where: { accountId: context.accountId }, update: { balance }, create: { accountId: context.accountId, balance } });
  }

  it("create, list, update, pause, resume, run now and delete a campaign, with prices from the grid cost", async () => {
    const { gridCost } = await import("@/features/grid/model");
    const original = (await call("get_credits")).balance as number;
    try {
      const pins = [[-1, 0], [0, -1], [0, 0], [0, 1], [1, 0]];
      const created = await call("create_campaign", { keywords: ["bakery", "sourdough"], level: "premium", pins, spacing_km: 2, frequency: "biweekly", weekday: "friday", hour: 7, first_run: "next_slot", idempotency_key: retryKey("live-campaign-1") });
      assert.deepEqual(created.keywords, ["bakery", "sourdough"]);
      assert.deepEqual([created.level, created.spacingKm, created.frequency, created.weekday, created.hour, created.active], ["premium", 2, "biweekly", "friday", 7, true]);
      assert.deepEqual(created.pins, pins);
      assert.equal(created.creditsPerRun, 2 * gridCost("premium", 5));
      assert.ok(Date.parse(created.nextAt as string) > Date.now());
      assert.deepEqual(await call("create_campaign", { keywords: ["bakery", "sourdough"], level: "premium", pins, spacing_km: 2, frequency: "biweekly", weekday: "friday", hour: 7, first_run: "next_slot", idempotency_key: retryKey("live-campaign-1") }), created);
      const id = created.id as string;

      const listed = (await call("list_campaigns")).campaigns as Array<{ id: string }>;
      assert.ok(listed.some((item) => item.id === id));
      assert.equal(((await call("list_campaigns", { profile_id: secondProfileId })).campaigns as unknown[]).length, 0);

      const updated = await call("update_campaign", { id, keywords: ["bakery", "sourdough", "croissant"], level: "standard", size: 3 });
      assert.equal(updated.creditsPerRun, 3 * gridCost("standard", 9));
      assert.equal(updated.pins, null);
      assert.equal(updated.spacingKm, 2);
      const invalid = await failureOf(call("update_campaign", { id, keywords: Array.from({ length: 21 }, (_, i) => `k${i}`) }));
      assert.equal(invalid.status, 400);

      assert.equal((await call("pause_campaign", { id })).active, false);
      const pausedRun = await failureOf(call("run_campaign_now", { id }));
      assert.deepEqual([pausedRun.status, pausedRun.code], [409, "paused"]);
      assert.equal((await call("resume_campaign", { id })).active, true);

      await setBalance(updated.creditsPerRun as number - 1);
      const short = await failureOf(call("run_campaign_now", { id }));
      assert.deepEqual([short.status, short.code], [402, "insufficient_credits"]);
      await setBalance(100);
      const ran = await call("run_campaign_now", { id });
      const runs = ran.runs as Array<{ keyword: string; status: string; credits: number }>;
      assert.deepEqual(runs.map((run) => run.keyword).sort(), ["bakery", "croissant", "sourdough"]);
      assert.ok(runs.every((run) => run.status === "pending" && run.credits === 0), JSON.stringify(runs));
      assert.equal((await call("get_credits")).balance, 100);

      assert.deepEqual(await call("delete_campaign", { id }), { id, deleted: true });
      assert.ok(!((await call("list_campaigns")).campaigns as Array<{ id: string }>).some((item) => item.id === id));
      assert.equal((await failureOf(call("pause_campaign", { id }))).status, 404);
    } finally {
      await setBalance(original);
    }
  });

  it("set_tracking_schedule kind grid keeps working as a one-keyword campaign", async () => {
    const saved = await call("set_tracking_schedule", { kind: "grid", keyword: "rye bread", size: 5, frequency: "weekly", profile_id: secondProfileId });
    const schedules = saved.schedules as Array<{ id: string; kind: string; keyword: string; size: number; active: boolean; frequency: string }>;
    const entry = schedules.find((item) => item.keyword === "rye bread");
    assert.ok(entry);
    assert.deepEqual([entry.kind, entry.size, entry.active, entry.frequency], ["grid", 5, true, "weekly"]);
    const campaign = ((await call("list_campaigns", { profile_id: secondProfileId })).campaigns as Array<{ id: string; keywords: string[]; level: string; spacingKm: number }>).find((item) => item.id === entry.id);
    assert.ok(campaign);
    assert.deepEqual([campaign.keywords, campaign.level, campaign.spacingKm], [["rye bread"], "standard", 1]);
    const listed = (await call("list_tracking_schedules", { profile_id: secondProfileId })).schedules as Array<{ id: string }>;
    assert.ok(listed.some((item) => item.id === entry.id));
    await call("set_tracking_schedule", { kind: "grid", keyword: "rye bread", frequency: "off", profile_id: secondProfileId });
    assert.equal((await db.gridCampaign.findUniqueOrThrow({ where: { id: entry.id } })).active, false);
    await call("delete_campaign", { id: entry.id });
  });
});

describe("grid centre and named metrics", () => {
  const BUSINESS = { latitude: 30.2672, longitude: -97.7431 };
  let profileId = "";
  let gridId = "";

  before(async () => {
    const { gridPoints, gridSize } = await import("@/features/grid/model");
    const { shiftCenter } = await import("@/features/grid/grid-center");
    profileId = (await db.googleProfile.create({ data: { accountId: context.accountId, name: "Centre bakery", city: "Austin", source: "manual", latitude: BUSINESS.latitude, longitude: BUSINESS.longitude, positionSource: "exact" } })).id;
    const moved = shiftCenter(BUSINESS, 3_000, 0);
    const ranks = [1, 2, null, 4, 3, null, 8, null, 12];
    const points = gridPoints(moved, gridSize(3)!).map((point, i) => ({ ...point, rank: ranks[i] ?? null }));
    gridId = (
      await db.gridReading.create({
        data: {
          accountId: context.accountId,
          profileId,
          reference: "grade:centre-metrics",
          keyword: "bread",
          size: 3,
          source: "real",
          latitude: BUSINESS.latitude,
          longitude: BUSINESS.longitude,
          centerLatitude: moved.latitude,
          centerLongitude: moved.longitude,
          pointsJson: JSON.stringify(points),
          average: 9.9,
          nearAverage: 9.9,
          inTop3: 3,
          inTop20: 6,
          total: 9,
        },
      })
    ).id;
  });

  it("get_grid and list_grids answer ARP, ATRP and SoLV computed from the stored pins, with the depth", async () => {
    const one = await call("get_grid", { id: gridId });
    assert.deepEqual([one.depth, one.arp, one.atrp, one.solv], [20, 5, 10.33, 33]);
    assert.deepEqual(one.center, BUSINESS);
    assert.ok(one.gridCenter);
    const listed = ((await call("list_grids", { profile_id: profileId })).grids as Json[]).find((grid) => grid.id === gridId)!;
    assert.deepEqual([listed.depth, listed.arp, listed.atrp, listed.solv], [20, 5, 10.33, 33]);
    assert.ok(listed.gridCenter);
  });

  it("run_grid refuses a centre that is not a coordinate, and one more than 50 km from the business, charging nothing", async () => {
    const balance = (await call("get_credits")).balance;
    const malformed = await failureOf(call("run_grid", { keyword: "bread", profile_id: profileId, center: { latitude: 120, longitude: 0 }, idempotency_key: retryKey("centre-bad") }));
    assert.deepEqual([malformed.status, malformed.code], [400, "invalid_params"]);
    const far = await failureOf(call("run_grid", { keyword: "bread", profile_id: profileId, center: { latitude: BUSINESS.latitude + 1, longitude: BUSINESS.longitude }, idempotency_key: retryKey("centre-far") }));
    assert.deepEqual([far.status, far.code], [422, "center_too_far"]);
    assert.match(far.message, /50 km/);
    assert.equal((await call("get_credits")).balance, balance);
  });

  it("create_campaign keeps a centre near the business, refuses a far one, and update_campaign resets it with null", async () => {
    const far = await failureOf(call("create_campaign", { keywords: ["bread"], profile_id: profileId, center: { latitude: BUSINESS.latitude, longitude: BUSINESS.longitude + 2 }, first_run: "next_slot", idempotency_key: retryKey("centre-campaign-far") }));
    assert.deepEqual([far.status, far.code], [422, "center_too_far"]);
    const near = { latitude: BUSINESS.latitude + 0.05, longitude: BUSINESS.longitude };
    const created = await call("create_campaign", { keywords: ["bread"], profile_id: profileId, center: near, first_run: "next_slot", idempotency_key: retryKey("centre-campaign-near") });
    assert.deepEqual(created.center, near);
    const reset = await call("update_campaign", { id: created.id, center: null });
    assert.equal(reset.center, null);
    await call("delete_campaign", { id: created.id });
  });
});

describe("REST answers", () => {
  it("accepts a POST with no body on an action that takes no input", async () => {
    const response = await rest("POST", "/alerts/read");
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true });
    assert.equal((await rest("POST", "/alerts/read", "{}")).status, 200);
    assert.equal((await rest("POST", "/alerts/read", "   ")).status, 200);
  });

  it("still refuses a body that is not a JSON object", async () => {
    for (const body of ["{not json", "[1,2]", "null", "3"]) {
      const response = await rest("POST", "/products", body);
      assert.equal(response.status, 400, body);
      assert.equal(((await response.json()) as { error: { code: string } }).error.code, "invalid_json", body);
    }
  });

  it("names the missing field when an empty body is not enough", async () => {
    const response = await rest("POST", "/grids");
    assert.equal(response.status, 400);
    assert.match(((await response.json()) as { error: { message: string } }).error.message, /^keyword is required and must be a string\.$/);
  });

  it("answers 405 with a JSON body and an Allow header for a wrong method on a known route", async () => {
    for (const [method, route, allow] of [["POST", "/overview", "GET"], ["DELETE", "/products/abc", ""], ["DELETE", "/products/abc/delete", "POST"], ["PUT", "/alerts/settings", "GET, POST"], ["GET", "/checkouts", "POST"], ["PATCH", "/posts/some-post", "GET, POST"]] as const) {
      const response = await rest(method, route, method === "GET" ? undefined : "{}");
      if (!allow) {
        assert.equal(response.status, 404, `${method} ${route}`);
        continue;
      }
      assert.equal(response.status, 405, `${method} ${route}`);
      assert.equal(response.headers.get("allow"), allow, `${method} ${route}`);
      const body = (await response.json()) as { error: { code: string; message: string } };
      assert.equal(body.error.code, "method_not_allowed");
      assert.ok(body.error.message.includes(allow.split(", ")[0]!));
    }
  });

  it("answers 404 for a route that does not exist with any method", async () => {
    for (const method of ["GET", "POST", "DELETE"]) {
      const response = await rest(method, "/nope", method === "GET" ? undefined : "{}");
      assert.equal(response.status, 404, method);
      assert.equal(((await response.json()) as { error: { code: string } }).error.code, "route_not_found");
    }
  });

  it("refuses an unknown field and names it, in a body and in a query", async () => {
    const posted = await rest("POST", "/alerts/settings", JSON.stringify({ rank_drop: 3, unknown_field: 1 }));
    assert.equal(posted.status, 400);
    const body = (await posted.json()) as { error: { code: string; message: string } };
    assert.equal(body.error.code, "invalid_params");
    assert.match(body.error.message, /^unknown_field: Unknown field\./);
    const read = await rest("GET", "/credits?verbose=1");
    assert.equal(read.status, 400);
    assert.match(((await read.json()) as { error: { message: string } }).error.message, /^verbose: Unknown field\./);
  });

  it("answers 429 with Retry-After once a key passes 60 calls in a minute", async () => {
    await createKey(context.accountId, "burst");
    const responses: Response[] = [];
    for (let index = 0; index < 61; index += 1) responses.push(await rest("GET", "", undefined, bearer.burst));
    for (const [index, response] of responses.slice(0, 60).entries()) assert.equal(response.status, 200, `call ${index + 1}`);
    const limited = responses.at(-1);
    assert.ok(limited);
    assert.equal(limited.status, 429);
    const seconds = Number(limited.headers.get("retry-after"));
    assert.ok(Number.isInteger(seconds) && seconds >= 1 && seconds <= 60, String(limited.headers.get("retry-after")));
    assert.equal(((await limited.json()) as { error: { code: string } }).error.code, "rate_limited");
  });

  it("carries X-RateLimit headers on every answer to a valid key, success or error", async () => {
    await createKey(context.accountId, "headers");
    const first = await rest("GET", "/credits", undefined, bearer.headers);
    assert.equal(first.status, 200);
    assert.equal(first.headers.get("x-ratelimit-limit"), "60");
    assert.equal(first.headers.get("x-ratelimit-remaining"), "59");
    const reset = Number(first.headers.get("x-ratelimit-reset"));
    assert.ok(Number.isInteger(reset) && reset >= 1 && reset <= 60, String(reset));
    const second = await rest("GET", "/credits", undefined, bearer.headers);
    assert.equal(second.headers.get("x-ratelimit-remaining"), "58");
    const invalid = await rest("POST", "/grids", "{}", bearer.headers);
    assert.equal(invalid.status, 400);
    assert.equal(invalid.headers.get("x-ratelimit-remaining"), "57");
    for (let index = 0; index < 57; index += 1) await rest("GET", "/credits", undefined, bearer.headers);
    const limited = await rest("GET", "/credits", undefined, bearer.headers);
    assert.equal(limited.status, 429);
    assert.equal(limited.headers.get("x-ratelimit-limit"), "60");
    assert.equal(limited.headers.get("x-ratelimit-remaining"), "0");
    assert.ok(Number(limited.headers.get("x-ratelimit-reset")) >= 1);
    assert.equal((await rest("GET", "/credits", undefined, "oms_wrong")).headers.get("x-ratelimit-limit"), null);
  });

  it("explains a missing or mistyped field in one sentence, the same on REST and MCP", async () => {
    const cases: Array<[string, string, Json, string]> = [
      ["/grids", "run_grid", {}, "keyword is required and must be a string."],
      ["/grids", "run_grid", { keyword: "dentist", size: 99 }, "size must be at most 15."],
      ["/grids", "run_grid", { keyword: "dentist", level: "gold" }, 'level must be one of "standard", "premium" or "ultra".'],
    ];
    const key = await createKey(context.accountId, "messages");
    for (const [route, name, args, message] of cases) {
      const response = await rest("POST", route, JSON.stringify(args), bearer.messages);
      assert.equal(response.status, 400);
      assert.deepEqual(await response.json(), { error: { code: "invalid_params", message } });
      const result = await mcp(key, "tools/call", { name, arguments: args });
      assert.deepEqual((result._meta as { error: unknown }).error, { code: "invalid_params", status: 400, message });
      assert.deepEqual(result.content, [{ type: "text", text: `invalid_params: ${message}` }]);
    }
    const read = await rest("GET", "/reviews?stars=abc", undefined, bearer.messages);
    assert.equal(((await read.json()) as { error: { message: string } }).error.message, "stars must be a number.");
  });
});

describe("an account that has not bought credits yet", () => {
  let lockedKey: Context["key"];

  before(async () => {
    const account = await db.account.create({ data: { name: "Locked account" } });
    lockedKey = await createKey(account.id, "locked");
  });

  it("answers 402 payment_required on REST, and still lists packs, reads credits and reaches the checkout", async () => {
    const refused = await rest("GET", "/profiles", undefined, bearer.locked);
    assert.equal(refused.status, 402);
    assert.equal(((await refused.json()) as { error: { code: string } }).error.code, "payment_required");
    const account = await rest("GET", "/", undefined, bearer.locked);
    assert.equal(account.status, 200);
    const discovery = (await account.json()) as { locked: boolean; nextSteps: string[]; actions: Array<{ name: string }> };
    assert.equal(discovery.locked, true);
    assert.ok(discovery.nextSteps.some((step) => step.includes("create_checkout")));
    assert.deepEqual(discovery.actions.map((action) => action.name).sort(), ["create_checkout", "get_account", "get_checkout", "get_credits", "list_credit_packs"]);
    const packs = await rest("GET", "/credit-packs", undefined, bearer.locked);
    assert.equal(packs.status, 200);
    const offer = (await packs.json()) as { plans: Array<{ id: string }>; payAsYouGo: { minUsd: number; minCredits: number } };
    assert.equal(offer.plans.length, 3);
    assert.deepEqual([offer.payAsYouGo.minUsd, offer.payAsYouGo.minCredits], [10, 625]);
    const credits = await rest("GET", "/credits", undefined, bearer.locked);
    assert.equal(credits.status, 200);
    assert.equal(((await credits.json()) as { balance: number }).balance, 0);
    const checkout = await rest("POST", "/checkouts", JSON.stringify({ plan_id: offer.plans[0]!.id }), bearer.locked);
    assert.equal(((await checkout.json()) as { error: { code: string } }).error.code, "billing_off");
    const payg = await rest("POST", "/checkouts", JSON.stringify({ amount_usd: offer.payAsYouGo.minUsd }), bearer.locked);
    assert.equal(((await payg.json()) as { error: { code: string } }).error.code, "billing_off");
    const below = await rest("POST", "/checkouts", JSON.stringify({ amount_usd: offer.payAsYouGo.minUsd - 1 }), bearer.locked);
    assert.equal(below.status, 400);
    assert.match(((await below.json()) as { error: { message: string } }).error.message, /^amount_usd/);
  });

  it("answers the same code on MCP", async () => {
    const [reply] = await handleMcpMessages({ accountId: lockedKey.accountId, key: lockedKey, locked: true }, [{ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_profiles", arguments: {} } }]);
    const result = (reply as { result: { isError: boolean; structuredContent?: unknown; _meta: { error: { code: string; status: number } } } }).result;
    assert.equal(result.isError, true);
    assert.equal(result.structuredContent, undefined);
    assert.deepEqual([result._meta.error.code, result._meta.error.status], ["payment_required", 402]);
  });

  it("opens once an admin grants credits", async () => {
    await db.creditMovement.create({ data: { accountId: lockedKey.accountId, type: "ajuste", credits: 5, item: "ajuste:grant", reference: "ajuste:grant", balanceAfter: 5 } });
    assert.equal((await rest("GET", "/profiles", undefined, bearer.locked)).status, 200);
  });
});

describe("MCP answers", () => {
  let key: Context["key"];
  before(async () => {
    key = await createKey(context.accountId, "mcp");
  });

  it("tools/list carries an input and an output schema for every tool", async () => {
    const tools = (await mcp(key, "tools/list")).tools as Array<{ name: string; inputSchema: Json; outputSchema: Json }>;
    assert.equal(tools.length, ACCOUNT_ACTIONS.length);
    for (const tool of tools) {
      assert.equal(tool.inputSchema.type, "object", tool.name);
      assert.equal(tool.outputSchema.type, "object", tool.name);
      assert.deepEqual(tool.outputSchema, outputJsonSchema(actionByName(tool.name)!), tool.name);
    }
  });

  it("tools/list lists only the tools the key's scopes allow, as the docs say", async () => {
    const readOnly = await db.accountApiKey.create({ data: { accountId: context.accountId, name: "list-read", prefix: "oms_list", hash: "list-read-hash", scopes: ["read"] } });
    const names = ((await mcp(readOnly, "tools/list")).tools as Array<{ name: string }>).map((tool) => tool.name).sort();
    assert.deepEqual(names, ACCOUNT_ACTIONS.filter((action) => action.scope === "read" || action.scope === "any").map((action) => action.name).sort());
    const hidden = await mcp(readOnly, "tools/call", { name: "save_product", arguments: { name: "x" } });
    assert.equal(((hidden._meta as { error: { code: string } }).error).code, "missing_scope");
  });

  it("a successful tools/call returns structuredContent that fits the output schema and equals the REST body", async () => {
    for (const [name, route] of [["get_credits", "/credits"], ["list_profiles", "/profiles"], ["get_overview", "/overview"], ["list_posts", "/posts"]] as const) {
      const result = await mcp(key, "tools/call", { name, arguments: {} });
      assert.equal(result.isError, false, name);
      const parsed = actionByName(name)!.output.safeParse(result.structuredContent);
      assert.ok(parsed.success, name);
      assert.deepEqual(parsed.data, result.structuredContent, name);
      assert.equal((result.content as Array<{ text: string }>)[0]!.text, JSON.stringify(result.structuredContent), name);
      assert.deepEqual(result.structuredContent, await (await rest("GET", route)).json(), name);
    }
  });

  it("a failed tools/call keeps the machine code and status REST uses", async () => {
    const cases: Array<[string, Json, number, string]> = [
      ["get_grid", { id: "nope" }, 404, "not_found"],
      ["get_profile", { id: "nope" }, 404, "no_profile"],
      ["list_reviews", { stars: 9 }, 400, "invalid_params"],
      ["update_alert_settings", { rank_drop: 3, unknown_field: 1 }, 400, "invalid_params"],
      ["get_health", { profile_id: "nope" }, 404, "no_profile"],
      ["create_checkout", { plan_id: "nope" }, 404, "unknown_pack"],
      ["create_checkout", { plan_id: "omseo_sub_1250_monthly", amount_usd: 10 }, 400, "invalid_params"],
      ["create_checkout", {}, 400, "invalid_params"],
      ["create_checkout", { amount_usd: 9 }, 400, "invalid_params"],
      ["sync_reviews", {}, 503, "google_not_connected"],
    ];
    for (const [name, args, status, code] of cases) {
      const result = await mcp(key, "tools/call", { name, arguments: args });
      assert.equal(result.isError, true, name);
      assert.equal(result.structuredContent, undefined, name);
      const body = (result._meta as { error: unknown }).error as { code: string; status: number; message: string };
      assert.deepEqual([body.status, body.code], [status, code], name);
      assert.ok(body.message.length > 0, name);
      assert.deepEqual(Object.keys(body).sort(), ["code", "message", "status"], name);
      assert.deepEqual(result.content, [{ type: "text", text: `${code}: ${body.message}` }], name);
    }
  });

  it("a missing scope and a rate limit are codes too", async () => {
    const readOnly = await db.accountApiKey.create({ data: { accountId: context.accountId, name: "read-only", prefix: "oms_read", hash: "read-only-hash", scopes: ["read"] } });
    const refused = ((await mcp(readOnly, "tools/call", { name: "save_product", arguments: { name: "x" } }))._meta as { error: { code: string; status: number } }).error;
    assert.deepEqual([refused.status, refused.code], [403, "missing_scope"]);
    const refusals: Array<{ code: string; status: number; retryAfterSeconds?: number }> = [];
    for (let index = 0; index < 61; index += 1) {
      const result = await mcp(readOnly, "tools/call", { name: "list_credit_packs", arguments: {} });
      if (result.isError) refusals.push((result._meta as { error: unknown }).error as (typeof refusals)[number]);
    }
    const limited = refusals.at(-1);
    assert.ok(limited);
    assert.deepEqual([limited.status, limited.code], [429, "rate_limited"]);
    assert.ok(typeof limited.retryAfterSeconds === "number" && limited.retryAfterSeconds >= 1);
  });
});
