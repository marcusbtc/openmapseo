import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

import { bearer, call, context, createKey, db, failureOf, mainProfileId, secondProfileId, type Context, type Json } from "./live-test-account";

const { ACCOUNT_ACTIONS, AccountApiError, actionByName, outputJsonSchema } = await import("./tools");
const { answerAccountRequest } = await import("./rest");
const { handleMcpMessages } = await import("./mcp");
const { portugueseCodes, portugueseInAnswer } = await import("./english-check");

type Action = (typeof ACCOUNT_ACTIONS)[number];

const FREE_TEXT = /(name|title|text|keyword|keywords|term|search|searches|city|category|categories|address|site|domain|url|link|anchor|author|draft|label|detail|footer|description|price|owners|attributes|services|others|email|phone|account|group|location|page|property|button|target|csv|filename|message|nextSteps|errors|sentTo|emails)(\[\])?$/i;
const GENERATED_ID = /(\.id|[a-z]Id)(\[\])?$/;
const RANDOM_KEY_PREFIX = /\.keys\[\]\.prefix$/;
const isFreeText = (where: string) => FREE_TEXT.test(where) || GENERATED_ID.test(where) || RANDOM_KEY_PREFIX.test(where);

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
    set_review_auto_reply: { status: "on", confirm: true },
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
