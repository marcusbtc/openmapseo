import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const { ACCOUNT_ACTIONS, actionByName, actionForRoute, canUse, inputJsonSchema, methodsForRoute, outputJsonSchema, parseInput } = await import("./tools");
const { portugueseInSchema, portugueseWord } = await import("./english-check");
const { PRICE_NAMES, priceList, priceUnitList } = await import("./price-names");
const { PRICE_ITEMS, listPrice } = await import("@/features/gbp/prices");
const { runAccountAction } = await import("./run");
const { AccountApiError } = await import("./failures");
const { ACCOUNT_SCOPES } = await import("./scopes");
const { renderAccountApiDocs } = await import("./docs");

type Key = Parameters<typeof canUse>[0];
type Action = (typeof ACCOUNT_ACTIONS)[number];

const DOCS = new URL("../../../docs/account-api.md", import.meta.url);

function keyWith(scopes: string[]): Key {
  return { id: `test-${scopes.join("-") || "none"}`, accountId: "account", name: "test", prefix: "oms_test", hash: "hash", scopes, createdById: null, createdAt: new Date(), lastUsedAt: null, revokedAt: null } as unknown as Key;
}

function samplePath(action: Action): string[] {
  return action.path.split("/").filter(Boolean).map((part) => (part.startsWith("{") ? "sample-id" : part));
}

async function statusOf(run: Promise<unknown>): Promise<number | null> {
  try {
    await run;
    return null;
  } catch (error) {
    return error instanceof AccountApiError ? error.status : -1;
  }
}

describe("account actions", () => {
  it("every schema reads the same under draft-07 and 2020-12 JSON Schema, so MCP clients that validate with either accept the answers", () => {
    const tupleKeywords = (node: unknown, path: string): string[] => {
      if (Array.isArray(node)) return node.flatMap((item, index) => tupleKeywords(item, `${path}/${index}`));
      if (!node || typeof node !== "object") return [];
      const own = Object.entries(node as Record<string, unknown>).flatMap(([key, value]) => {
        if (key === "prefixItems" || (key === "items" && (value === false || Array.isArray(value))) || key === "additionalItems") return [`${path}/${key}`];
        return tupleKeywords(value, `${path}/${key}`);
      });
      return own;
    };
    for (const action of ACCOUNT_ACTIONS) {
      assert.deepEqual(tupleKeywords(inputJsonSchema(action), "input"), [], action.name);
      assert.deepEqual(tupleKeywords(outputJsonSchema(action), "output"), [], action.name);
    }
  });

  it("each has a unique snake_case name and a description that says what it does", () => {
    const names = ACCOUNT_ACTIONS.map((a) => a.name);
    assert.equal(new Set(names).size, names.length);
    for (const action of ACCOUNT_ACTIONS) {
      assert.match(action.name, /^[a-z][a-z0-9_]{2,63}$/, action.name);
      assert.ok(action.description.length >= 30 && action.description.length <= 600, action.name);
      assert.equal(actionByName(action.name), action);
    }
  });

  it("each has a unique method and path, and its own route resolves back to it", () => {
    const routes = ACCOUNT_ACTIONS.map((a) => `${a.method} ${a.path}`);
    assert.equal(new Set(routes).size, routes.length);
    for (const action of ACCOUNT_ACTIONS) {
      assert.match(action.path, /^\/([a-z0-9-]+|\{[a-z_]+\})?(\/([a-z0-9-]+|\{[a-z_]+\}))*$/, action.name);
      assert.equal(actionForRoute(action.method, samplePath(action))?.action.name, action.name, `${action.method} ${action.path}`);
    }
  });

  it("each has a valid scope, and only get_account is open to any key", () => {
    for (const action of ACCOUNT_ACTIONS) {
      if (action.scope === "any") assert.equal(action.name, "get_account");
      else assert.ok((ACCOUNT_SCOPES as readonly string[]).includes(action.scope), action.name);
    }
  });

  it("reads use GET with the read scope, the subscription read needs billing, and everything that changes or spends uses POST", () => {
    for (const action of ACCOUNT_ACTIONS) {
      if (action.method === "GET") assert.ok(action.scope === "read" || action.scope === "any" || (action.scope === "billing" && action.name === "get_subscription"), action.name);
      else assert.ok(action.scope === "write" || action.scope === "run" || action.scope === "billing", action.name);
    }
  });

  it("each input converts to a JSON Schema object for MCP and declares its path fields", () => {
    for (const action of ACCOUNT_ACTIONS) {
      const schema = inputJsonSchema(action) as { type?: string; properties?: Record<string, unknown>; $schema?: string };
      assert.equal(schema.type, "object", action.name);
      assert.equal(schema.$schema, undefined, action.name);
      assert.doesNotThrow(() => JSON.stringify(schema), action.name);
      for (const match of action.path.matchAll(/\{(\w+)\}/g)) assert.ok(schema.properties && match[1]! in schema.properties, `${action.name} ${match[1]}`);
    }
  });

  it("actions that say they cost credits take the run scope", () => {
    for (const action of ACCOUNT_ACTIONS) {
      if (/\bCosts \d+ credits?\b/.test(action.description)) assert.equal(action.scope, "run", action.name);
    }
  });
});

const inputFields = (action: Action) => Object.keys((inputJsonSchema(action) as { properties?: Record<string, unknown> }).properties ?? {});

describe("account action prices in descriptions", () => {
  it("every fixed price written in a description is the regular price of what the action charges", async () => {
    const { regularPrice } = await import("@/features/gbp/prices");
    const charged = { run_health: "saude", run_competitors: "concorrentes", run_citations: "citacoes", run_lead_search: "leads", run_rankings: "posicaoOrganica", run_keyword_gap: "lacunaPalavras", write_post_draft: "rascunhoIaNossa", fill_post_month: "rascunhoIaNossa", draft_review_reply: "rascunhoIaNossa", draft_review_replies_bulk: "rascunhoIaNossa", run_ai_overview: "visaoIaBusca", run_review_themes: "rascunhoIaNossa", run_competitor_review_themes: "competitorReviewThemes", generate_post_image: "postImage", run_profile_recommendations: "rascunhoIaNossa", run_ai_grid: "visaoIaBusca", research_ai_prompts: "rascunhoIaNossa" } as const;
    for (const [name, item] of Object.entries(charged)) {
      const description = actionByName(name)!.description;
      const written = [...description.matchAll(/Costs (\d+) credit/g)].map((match) => Number(match[1]));
      assert.deepEqual(written, [regularPrice(item)], name);
    }
    assert.match(actionByName("run_pre_analysis")!.description, new RegExp(`quick costs ${regularPrice("preAnaliseRapida")} credits? and reads the listing; full costs ${regularPrice("preAnaliseCompleta")} credits? and`));
    assert.match(actionByName("run_grid")!.description, new RegExp(`7 x 7 costs ${regularPrice("gradePonto", 49)}\\)`));
    assert.match(actionByName("run_domain_analysis")!.description, new RegExp(`organic overview \\(${regularPrice("dominioVisao")} credits\\) and backlinks \\(${regularPrice("dominioBacklinks")} credits\\)`));
  });

  it("every description that states a cost says it is the regular price and points to get_credits for the price in force", async () => {
    const { PRICE_NOTE } = await import("./price-text");
    assert.match(PRICE_NOTE, /regular prices; a launch discount may lower them, and get_credits has the price in force/);
    for (const action of ACCOUNT_ACTIONS) {
      if (action.name === "get_credits" || action.name === "list_credit_packs") continue;
      if (/\b\d+ credits?\b/.test(action.description)) assert.ok(action.description.includes(PRICE_NOTE), action.name);
    }
  });
});

describe("account action output contract", () => {
  it("each action declares an object output that converts to a JSON Schema for MCP", () => {
    for (const action of ACCOUNT_ACTIONS) {
      const schema = outputJsonSchema(action) as { type?: string; properties?: Record<string, unknown>; $schema?: string };
      assert.equal(schema.type, "object", action.name);
      assert.equal(schema.$schema, undefined, action.name);
      assert.ok(schema.properties && Object.keys(schema.properties).length > 0, action.name);
      assert.doesNotThrow(() => JSON.stringify(schema), action.name);
    }
  });

  it("no output key and no listed output value is Portuguese", () => {
    for (const action of ACCOUNT_ACTIONS) assert.deepEqual(portugueseInSchema(outputJsonSchema(action)), [], action.name);
  });

  it("the Portuguese check itself catches the keys the audit found", () => {
    for (const key of ["nome", "posicao", "dominio", "feitaEm", "porMes", "diasSemPostar", "tempoRespostaDias", "comFotos", "termos", "ultimas"]) assert.ok(portugueseWord(key), key);
    for (const value of ["gasto", "reembolso", "saude", "gradePonto", "sem_h1", "tempo", "ausente", "trecho", "incompleta"]) assert.ok(portugueseWord(value), value);
    for (const key of ["name", "rank", "domain", "readAt", "byMonth", "daysSinceLastPost", "withPhotos", "terms", "latest", "gridPoint", "missing_h1"]) assert.equal(portugueseWord(key), null, key);
  });
});

describe("account action input rules", () => {
  it("refuses a field the action does not list, naming it", () => {
    for (const action of ACCOUNT_ACTIONS) {
      assert.throws(
        () => parseInput(action, { unknown_field: 1 }),
        (error: unknown) => error instanceof AccountApiError && error.status === 400 && error.code === "invalid_params" && error.message.startsWith("unknown_field: Unknown field."),
        action.name,
      );
      assert.equal((inputJsonSchema(action) as { additionalProperties?: unknown }).additionalProperties, false, action.name);
    }
  });

  it("names a misspelt field even when a required one is missing", () => {
    const action = actionByName("run_grid");
    assert.ok(action);
    assert.throws(() => parseInput(action, { keywrd: "dentist" }), (error: unknown) => error instanceof AccountApiError && /^keywrd: Unknown field\./.test(error.message));
  });

  it("every action that spends credits or creates something takes idempotency_key, and no other does", () => {
    const creates = [
      "create_checkout", "create_post_draft", "save_product", "save_service", "build_report", "publish_google_post", "set_tracking_schedule", "run_lead_search", "create_grid_link",
      "connect_profile", "save_google_listing", "send_google_services", "upload_post_photo", "build_all_reports", "invite_team_member", "update_profile_fields",
      "create_client", "create_proposal", "create_keyword_list",
    ];
    for (const action of ACCOUNT_ACTIONS) {
      const spends = /\bcosts? \d+ credits?\b|\(\d+ credits?\b/i.test(action.description);
      const expected = spends || creates.includes(action.name);
      assert.equal(inputFields(action).includes("idempotency_key"), expected, action.name);
      assert.equal(action.idempotency !== undefined, expected, action.name);
    }
    for (const name of creates) assert.ok(actionByName(name), name);
  });

  it("every action that works on a profile takes profile_id", () => {
    const perProfile = [
      "list_grids", "run_grid", "get_health", "run_health", "get_competitors", "run_competitors", "get_keyword_gap", "run_keyword_gap", "get_citations", "run_citations",
      "list_keywords", "research_keywords", "get_rankings", "run_rankings", "get_ai_overview", "run_ai_overview", "get_domain", "run_domain_analysis", "get_site_audit", "run_site_audit",
      "list_tracking_schedules", "set_tracking_schedule", "get_search_console", "get_review_card", "list_reports", "build_report",
      "get_google_listing", "get_profile_insights", "list_google_posts", "publish_google_post", "sync_reviews", "publish_review_reply", "get_review_auto_reply", "set_review_auto_reply",
      "preview_google_listing", "save_google_listing", "import_google_services", "preview_google_services", "send_google_services", "get_report_schedule", "save_report_schedule",
      "list_campaigns", "create_campaign", "update_campaign", "list_reviews", "draft_review_replies_bulk", "enable_protection", "disable_protection", "list_profile_changes",
      "list_profile_photos", "get_review_themes", "run_review_themes", "run_competitor_review_themes",
      "get_insights_history", "list_ai_visibility_schedules", "save_ai_visibility_schedule", "pause_ai_visibility_schedule", "resume_ai_visibility_schedule",
      "run_ai_visibility_schedule_now", "delete_ai_visibility_schedule", "run_ai_grid", "list_ai_grids", "get_ai_grid", "get_ai_prompts", "save_ai_prompts", "research_ai_prompts",
      "update_profile_fields", "list_profile_edits", "search_google_categories", "list_profile_attributes", "get_profile_address", "get_profile_brand", "save_profile_brand", "run_site_crawl", "list_site_crawls",
      "get_citation_tracker", "update_citation_listing", "add_citation_directory", "remove_citation_directory", "check_citation_listing", "export_citation_tracker_csv",
      "check_protection", "find_grid_center",
      "write_business_description", "get_profile_recommendations", "run_profile_recommendations", "calculate_review_goal", "create_proposal",
      "suggest_keywords", "suggest_keywords_ai", "get_keyword_volume", "create_keyword_list", "update_keyword_list", "get_present_link",
    ];
    assert.deepEqual(ACCOUNT_ACTIONS.filter((action) => inputFields(action).includes("profile_id")).map((action) => action.name).sort(), [...perProfile].sort());
    for (const action of ACCOUNT_ACTIONS) assert.doesNotMatch(action.description, /main profile/, action.name);
    assert.ok(actionByName("list_profiles"));
  });

  it("the post calendar can be edited, reopened and deleted", () => {
    for (const name of ["get_post", "update_post_draft", "reopen_post", "delete_post"]) assert.ok(actionByName(name), name);
    const post = (outputJsonSchema(actionByName("list_posts")!) as { properties: { posts: { items: { properties: Record<string, unknown> } } } }).properties.posts.items.properties;
    for (const field of ["id", "published", "publishedAt", "googlePostName"]) assert.ok(field in post, field);
    assert.ok(inputFields(actionByName("publish_google_post")!).includes("post_id"));
  });

  it("grids answer the top 3 share as a number next to the count, and can be shared and unshared", () => {
    type Shape = { properties: Record<string, { type?: string; items?: Shape; anyOf?: Shape[] } & Partial<Shape>> };
    const listed = (outputJsonSchema(actionByName("list_grids")!) as Shape).properties.grids!.items!.properties;
    const one = (outputJsonSchema(actionByName("get_grid")!) as Shape).properties;
    for (const fields of [listed, one]) {
      assert.equal(fields.inTop3?.type, "number");
      assert.equal(fields.total?.type, "number");
      assert.equal(fields.top3Percent?.type, "number");
    }
    for (const name of ["get_grid_link", "create_grid_link", "revoke_grid_link"]) {
      const link = (outputJsonSchema(actionByName(name)!) as Shape).properties;
      assert.deepEqual(Object.keys(link).sort(), ["id", "pageUrl", "pdfUrl", "shared"], name);
    }
    assert.equal(actionByName("get_grid_link")!.scope, "read");
    assert.equal(actionByName("create_grid_link")!.idempotency, "replay");
    assert.equal(actionByName("revoke_grid_link")!.destructive, true);
  });

  it("a report link says whether it is locked, and the password can be set and cleared but never read", () => {
    for (const name of ["list_reports", "build_report", "get_report_link", "set_report_password", "clear_report_password"]) {
      const schema = JSON.stringify(outputJsonSchema(actionByName(name)!));
      assert.match(schema, /"passwordProtected":\{"type":"boolean"/, name);
      assert.doesNotMatch(schema, /"password"|passwordHash/, name);
    }
    const set = actionByName("set_report_password")!;
    assert.equal(set.scope, "write");
    assert.deepEqual(inputFields(set).sort(), ["id", "password"]);
    assert.throws(() => parseInput(set, { id: "r1", password: "short" }), (error: unknown) => error instanceof AccountApiError && error.status === 400);
    assert.doesNotThrow(() => parseInput(set, { id: "r1", password: "long-enough" }));
    assert.deepEqual(inputFields(actionByName("clear_report_password")!), ["id"]);
  });

  it("a known route knows which methods it takes", () => {
    assert.deepEqual(methodsForRoute(["profiles"]).sort(), ["GET", "POST"]);
    assert.deepEqual(methodsForRoute(["overview"]), ["GET"]);
    assert.deepEqual(methodsForRoute(["products"]).sort(), ["GET", "POST"]);
    assert.deepEqual(methodsForRoute(["products", "abc", "delete"]), ["POST"]);
    assert.deepEqual(methodsForRoute(["nope"]), []);
  });
});

describe("price list", () => {
  it("names every priced item in English, once", () => {
    const names = PRICE_ITEMS.map((item) => PRICE_NAMES[item]);
    assert.equal(new Set(names).size, PRICE_ITEMS.length);
    for (const [item, name] of Object.entries(PRICE_NAMES)) {
      assert.ok((PRICE_ITEMS as readonly string[]).includes(item), item);
      assert.match(name, /^[a-z][A-Za-z0-9]+$/, item);
      assert.equal(portugueseWord(name), null, name);
    }
    assert.equal(Object.keys(PRICE_NAMES).length, PRICE_ITEMS.length);
  });

  it("get_credits returns a price for every priced item", () => {
    const prices = priceList((item) => PRICE_ITEMS.indexOf(item) + 1);
    assert.equal(Object.keys(prices).length, PRICE_ITEMS.length);
    for (const item of PRICE_ITEMS) assert.equal(prices[PRICE_NAMES[item]], PRICE_ITEMS.indexOf(item) + 1, item);
    const declared = (outputJsonSchema(actionByName("get_credits")!) as { properties: { prices: { properties: Record<string, unknown>; required: string[] } } }).properties.prices;
    assert.deepEqual(Object.keys(declared.properties).sort(), PRICE_ITEMS.map((item) => PRICE_NAMES[item]).sort());
    assert.equal(declared.required.length, PRICE_ITEMS.length);
  });
});

describe("account scope enforcement", () => {
  it("a key reaches exactly the actions of its scopes", () => {
    const readOnly = keyWith(["read"]);
    for (const action of ACCOUNT_ACTIONS) assert.equal(canUse(readOnly, action), action.scope === "read" || action.scope === "any", action.name);
    const none = keyWith([]);
    assert.deepEqual(ACCOUNT_ACTIONS.filter((a) => canUse(none, a)).map((a) => a.name), ["get_account"]);
  });

  it("answers 403 before running when the key lacks the scope", async () => {
    for (const scopes of [["read"], ["read", "write"], ["run"], ["billing"]]) {
      const key = keyWith(scopes);
      for (const action of ACCOUNT_ACTIONS.filter((a) => !canUse(key, a))) {
        const refused = runAccountAction({ accountId: "account", key, locked: false }, { ...action, run: () => Promise.reject(new Error(`${action.name} ran without its scope`)) }, {});
        assert.equal(await statusOf(refused), 403, `${scopes.join("+")} ${action.name}`);
      }
    }
  });

  it("answers 402 payment_required on a locked account, except for the five actions that let it buy", async () => {
    const key = keyWith(["read", "write", "run", "billing"]);
    const open: string[] = [];
    for (const action of ACCOUNT_ACTIONS) {
      const call = runAccountAction({ accountId: "account", key, locked: true }, { ...action, run: () => Promise.reject(new AccountApiError(418, "ran", action.name)) }, {});
      const refusal = await call.then(() => null, (error: unknown) => (error instanceof AccountApiError ? error : null));
      if (refusal?.code === "payment_required") assert.equal(refusal.status, 402, action.name);
      else open.push(action.name);
    }
    assert.deepEqual(open.sort(), ["create_checkout", "get_account", "get_checkout", "get_credits", "list_credit_packs"]);
  });

  it("answers 400 for input that does not fit, before running", async () => {
    for (const [name, input] of [
      ["run_rankings", { keywords: [], country: "US" }],
      ["run_ai_overview", { searches: ["a"], country: "Brazil" }],
      ["publish_google_post", { text: "Hello", confirm: false }],
      ["create_post_draft", { title: "Hi", text: "Hello", day: "tomorrow" }],
      ["draft_review_reply", { idempotency_key: "short" }],
      ["list_reviews", { stars: 9 }],
      ["run_grid", { keyword: "dentist", level: "turbo" }],
      ["run_grid", { keyword: "dentist", level: "" }],
      ["run_grid", { keyword: "dentist", level: 2 }],
    ] as const) {
      const action = actionByName(name);
      assert.ok(action, name);
      assert.throws(() => parseInput(action, input), (error: unknown) => error instanceof AccountApiError && error.status === 400 && error.code === "invalid_params", name);
    }
  });
});

describe("run_grid level", () => {
  it("defaults to standard and accepts the three levels", () => {
    const action = actionByName("run_grid");
    assert.ok(action);
    assert.equal(parseInput(action, { keyword: "dentist" }).level, "standard");
    for (const level of ["standard", "premium", "ultra"]) assert.equal(parseInput(action, { keyword: "dentist", level }).level, level);
    assert.equal(action.scope, "run");
  });

  it("keeps the strict input: a misspelled level field is refused instead of running at standard", () => {
    const action = actionByName("run_grid");
    assert.ok(action);
    for (const input of [{ keyword: "dentist", levels: "ultra" }, { keyword: "dentist", Level: "ultra" }, { keyword: "dentist", level: "ultra", depth: 100 }]) {
      assert.throws(() => parseInput(action, input), (error: unknown) => error instanceof AccountApiError && error.status === 400 && error.code === "invalid_params", JSON.stringify(input));
    }
  });

  it("declares the level in the input and in the output of the grid read actions", () => {
    type LevelSchema = { enum?: string[] };
    const levels = ["standard", "premium", "ultra"];
    const input = inputJsonSchema(actionByName("run_grid")!) as { properties: { level: LevelSchema } };
    assert.deepEqual(input.properties.level.enum, levels);
    const one = outputJsonSchema(actionByName("get_grid")!) as { properties: { level: LevelSchema }; required: string[] };
    assert.deepEqual(one.properties.level.enum, levels);
    assert.ok(one.required.includes("level"));
    const list = outputJsonSchema(actionByName("list_grids")!) as { properties: { grids: { items: { properties: { level: LevelSchema }; required: string[] } } } };
    assert.deepEqual(list.properties.grids.items.properties.level.enum, levels);
    assert.ok(list.properties.grids.items.required.includes("level"));
  });

  it("the price list states the standard grid as 1 credit per 3 points and the two level prices per point", () => {
    const prices = priceList(listPrice);
    const units = priceUnitList();
    assert.deepEqual([prices.gridPoint, prices.gridPointPremium, prices.gridPointUltra], [1, 2, 4]);
    assert.deepEqual([units.gridPoint, units.gridPointPremium, units.gridPointUltra], [3, 1, 1]);
    assert.deepEqual(Object.keys(units), Object.keys(prices));
    for (const [name, value] of Object.entries(units)) assert.equal(value, name === "gridPoint" ? 3 : 1, name);
    const output = outputJsonSchema(actionByName("get_credits")!) as { properties: { priceUnits: { properties: Record<string, unknown>; description: string }; prices: { properties: Record<string, unknown> } }; required: string[] };
    assert.ok(output.required.includes("priceUnits"));
    assert.deepEqual(Object.keys(output.properties.priceUnits.properties), Object.keys(output.properties.prices.properties));
    assert.match(output.properties.priceUnits.description, /1 credit for every 3 pins/);
  });
});

describe("account action input messages", () => {
  const messageOf = (name: string, input: Record<string, unknown>) => {
    try {
      parseInput(actionByName(name)!, input);
    } catch (error) {
      assert.ok(error instanceof AccountApiError && error.status === 400 && error.code === "invalid_params", name);
      return error.message;
    }
    assert.fail(`${name} accepted ${JSON.stringify(input)}`);
  };

  it("names the field and the expected type in one readable sentence", () => {
    assert.equal(messageOf("run_grid", {}), "keyword is required and must be a string.");
    assert.equal(messageOf("run_grid", { keyword: 5 }), "keyword must be a string.");
    assert.equal(messageOf("run_grid", { keyword: "dentist", size: "big" }), "size must be a number.");
    assert.equal(messageOf("run_grid", { keyword: "dentist", size: 40 }), "size must be at most 15.");
    assert.equal(messageOf("run_grid", { keyword: "dentist", size: 1 }), "size must be at least 3.");
    assert.equal(messageOf("run_grid", { keyword: "" }), "keyword must not be empty.");
    assert.equal(messageOf("run_grid", { keyword: "dentist", level: "gold" }), 'level must be one of "standard", "premium" or "ultra".');
    assert.equal(messageOf("run_grid", { keyword: "dentist", idempotency_key: "x" }), "idempotency_key does not have the expected format; it must match /^[A-Za-z0-9_-]{8,64}$/.");
    assert.equal(messageOf("list_reviews", { all_profiles: "yes" }), "all_profiles must be true or false.");
    for (const action of ACCOUNT_ACTIONS) {
      const required = ((inputJsonSchema(action) as { required?: string[] }).required ?? [])[0];
      if (!required) continue;
      assert.match(messageOf(action.name, {}), new RegExp(`^${required} is required and must be `), action.name);
    }
  });

  it("get_profile_insights lists the accepted periods as an enum and refuses others in words", () => {
    const action = actionByName("get_profile_insights")!;
    const days = (inputJsonSchema(action) as { properties: { days: { enum?: number[]; description?: string; default?: number } } }).properties.days;
    assert.deepEqual(days.enum, [30, 90, 180, 365, 545]);
    assert.equal(days.default, 30);
    assert.match(String(days.description), /Only 30, 90, 180, 365 or 545 is accepted/);
    assert.equal(parseInput(action, { days: "545" }).days, 545);
    assert.equal(messageOf("get_profile_insights", { days: 7 }), "days must be 30, 90, 180, 365 or 545.");
  });
});

describe("account API docs", () => {
  it("docs/account-api.md lists every action exactly as the code defines it", () => {
    const expected = renderAccountApiDocs(ACCOUNT_ACTIONS);
    if (process.env.ACCOUNT_API_DOCS === "write") writeFileSync(DOCS, expected);
    assert.equal(readFileSync(DOCS, "utf8"), expected, "Run ACCOUNT_API_DOCS=write npx tsx --test src/features/account-api/tools.test.ts to refresh docs/account-api.md");
  });

  it("explains scope-filtered tools/list, rate-limit headers, regular prices and input messages", () => {
    const docs = readFileSync(DOCS, "utf8");
    assert.match(docs, /`tools\/list` lists only the tools the key's scopes allow/);
    for (const header of ["X-RateLimit-Limit", "X-RateLimit-Remaining", "X-RateLimit-Reset"]) assert.ok(docs.includes(`\`${header}\``), header);
    assert.match(docs, /## Prices\n\nThe costs written in the action descriptions, here and in MCP `tools\/list`, are regular prices\. A launch discount may lower them/);
    assert.match(docs, /`keyword is required and must be a string\.`/);
  });

  it("has a section with scope, route and a curl example for each action", () => {
    const docs = readFileSync(DOCS, "utf8");
    for (const action of ACCOUNT_ACTIONS) {
      const start = docs.indexOf(`### \`${action.name}\``);
      assert.ok(start > 0, action.name);
      const section = docs.slice(start, docs.indexOf("\n### ", start + 1) === -1 ? undefined : docs.indexOf("\n### ", start + 1));
      assert.ok(section.includes(`- Scope: \`${action.scope}\``), action.name);
      assert.ok(section.includes(`\`${action.method} /api/account/v1${action.path === "/" ? "" : action.path}\``), action.name);
      assert.match(section, /curl (-X POST )?-H "Authorization: Bearer \$OMS_KEY"/, action.name);
    }
  });
});
