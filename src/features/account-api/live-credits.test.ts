import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { call, context, db, failureOf, retryKey, type Json } from "./live-test-account";

const { actionByName } = await import("./tools");

describe("the price of a read", () => {
  it("is the same in prices and regularPrices of get_credits, with no discount", async () => {
    const credits = await call("get_credits");
    assert.equal(credits.discount, null);
    assert.deepEqual(credits.prices, credits.regularPrices);
    assert.equal((credits.prices as Json).competitors, 15);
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
    const request = { service: `test service ${Date.now()}`, profile: { city, neighborhoods: [] }, synonyms: [] };
    const original = (await db.creditBalance.findUnique({ where: { accountId } }))?.balance ?? 0;
    const credentials = { login: process.env.DATAFORSEO_LOGIN, password: process.env.DATAFORSEO_PASSWORD };
    process.env.DATAFORSEO_LOGIN = "test";
    process.env.DATAFORSEO_PASSWORD = "test";
    await db.creditBalance.upsert({ where: { accountId }, update: { balance: original }, create: { accountId, balance: original } });
    try {
      const price = keywordResearchCredits();
      assert.equal(price, 72);
      await db.creditBalance.upsert({ where: { accountId }, update: { balance: price - 1 }, create: { accountId, balance: price - 1 } });
      assert.deepEqual(await researchKeywords(accountId, request), { type: "falha", reason: "saldo", balance: price - 1 });
      assert.equal(await db.creditMovement.count({ where: { accountId, reference: { startsWith: "keywords:" } } }), 0);
      await db.creditBalance.update({ where: { accountId }, data: { balance: 100 } });
      const failed = await researchKeywords(accountId, request);
      assert.equal(failed.type, "falha");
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

  it("debits exactly the quoted amount, writes it to the ledger, and a repeat charges nothing", async () => {
    const { spendCredits } = await import("@/features/gbp/record");
    const { quote } = await import("@/features/gbp/prices");
    const accountId = context.accountId;
    const original = (await db.creditBalance.findUnique({ where: { accountId } }))?.balance ?? 0;
    await db.creditBalance.upsert({ where: { accountId }, update: { balance: 100 }, create: { accountId, balance: 100 } });
    try {
      const quoted = quote("gradePonto", 49);
      assert.equal(quoted, 17);
      const spent = await spendCredits(accountId, "gradePonto", 49, "grade:price-test", { source: "real" });
      assert.deepEqual(spent, { ok: true, balance: 83, charged: quoted });
      const row = await db.creditMovement.findUnique({ where: { accountId_reference: { accountId, reference: "grade:price-test" } } });
      assert.equal(row?.credits, -17);
      assert.equal(row?.balanceAfter, 83);
      const again = await spendCredits(accountId, "gradePonto", 49, "grade:price-test", { source: "real" });
      assert.deepEqual(again, { ok: true, balance: 83, charged: 0 });
    } finally {
      await db.creditMovement.deleteMany({ where: { accountId, reference: { startsWith: "grade:price-test" } } });
      await db.creditBalance.update({ where: { accountId }, data: { balance: original } });
    }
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
      run_question_search: { subject: "how to clean a couch", country: "BR" },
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
