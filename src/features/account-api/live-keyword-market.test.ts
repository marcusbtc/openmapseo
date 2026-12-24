import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

import { call, context, db, failureOf, mainProfileId, type Json } from "./live-test-account";

const { handleMcpMessages } = await import("./mcp");

const realFetch = globalThis.fetch;
const asked: Array<{ location_code?: number; language_code?: string }> = [];

type Term = { text: string; intent: string; cpc: number | null; goodForGrid: boolean };

describe("keyword market over MCP and REST", () => {
  before(async () => {
    process.env.DATAFORSEO_LOGIN = "test";
    process.env.DATAFORSEO_PASSWORD = "test";
    await db.creditBalance.upsert({ where: { accountId: context.accountId }, update: { balance: 10_000 }, create: { accountId: context.accountId, balance: 10_000 } });
    globalThis.fetch = async (_url, init) => {
      const [task] = JSON.parse(String(init?.body)) as [{ keywords: string[]; location_code?: number; language_code?: string }];
      asked.push(task);
      const result = task.keywords.map((keyword) => ({ keyword, search_volume: 500, competition: "LOW", cpc: 1.25, monthly_searches: null }));
      return Response.json({ status_code: 20000, cost: 0, tasks: [{ id: "task", status_code: 20000, cost: 0, result }] });
    };
  });

  after(() => {
    globalThis.fetch = realFetch;
    delete process.env.DATAFORSEO_LOGIN;
    delete process.env.DATAFORSEO_PASSWORD;
  });

  it("tools/list tells an assistant about both markets and to ask which one the business is", async () => {
    const [reply] = await handleMcpMessages({ accountId: context.accountId, key: context.key, locked: false }, [{ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }]);
    const tools = (reply as { result: { tools: Array<{ name: string; description: string; inputSchema: { properties: Record<string, Json>; required?: string[] } }> } }).result.tools;
    const research = tools.find((tool) => tool.name === "research_keywords");
    assert.ok(research);
    assert.match(research.description, /market online searches a whole country/);
    assert.match(research.description, /ask the user before the call/);
    assert.deepEqual(research.inputSchema.properties.market!.enum, ["local", "online"]);
    assert.equal(research.inputSchema.required?.includes("country") ?? false, false);
    assert.ok(tools.find((tool) => tool.name === "get_keyword_volume")?.inputSchema.properties.country);
  });

  it("research_keywords with market online reads the country, without a city in any phrase", async () => {
    asked.length = 0;
    const answer = await call("research_keywords", { service: "running shoes", market: "online", country: "us" });
    assert.deepEqual([answer.market, answer.city, answer.country, answer.volumeLevel], ["online", null, "US", "country"]);
    assert.ok(asked.length > 0);
    for (const task of asked) assert.deepEqual([task.location_code, task.language_code], [2840, "en"]);
    const terms = answer.terms as Term[];
    assert.equal(terms.find((term) => term.text === "cheap running shoes")?.intent, "buy");
    assert.equal(terms.every((term) => term.cpc === 1.25 && !term.goodForGrid), true);
    const again = await call("research_keywords", { service: "running shoes", market: "online", country: "US" });
    assert.equal(again.creditsCharged, 0);
  });

  it("research_keywords with more needs the same research first, then answers related keywords in pages charged once", async () => {
    const args = { service: "camping stoves", market: "online", country: "US" };
    assert.equal((await failureOf(call("research_keywords", { ...args, more: true }))).code, "research_first");
    const base = await call("research_keywords", args);
    assert.equal(base.relatedTotal, null);
    const answerAsGiven = globalThis.fetch;
    globalThis.fetch = async () => {
      const result = Array.from({ length: 120 }, (_, i) => ({ keyword: `camping stoves kit ${i}`, search_volume: 900 - i, competition: "LOW", cpc: 1, monthly_searches: null }));
      return Response.json({ status_code: 20000, cost: 0, tasks: [{ id: "task", status_code: 20000, cost: 0, result }] });
    };
    try {
      const prices = (await call("get_credits")).prices as Record<string, number>;
      const first = await call("research_keywords", { ...args, more: true });
      assert.deepEqual([first.creditsCharged, first.relatedTotal, (first.terms as Term[]).length], [prices.moreKeywords, 120, 100]);
      assert.equal((first.terms as Array<{ origin: string }>).every((term) => term.origin === "related"), true);
      const second = await call("research_keywords", { ...args, more: true, offset: 100 });
      assert.deepEqual([second.creditsCharged, (second.terms as Term[]).length], [0, 20]);
    } finally {
      globalThis.fetch = answerAsGiven;
    }
  });

  it("asks for the country before it charges, and refuses one that does not fit", async () => {
    asked.length = 0;
    for (const args of [{ market: "online" }, { market: "online", country: "ZZ" }, { market: "local", country: "US" }]) {
      assert.equal((await failureOf(call("research_keywords", { service: "hats", ...args }))).code, "invalid_params");
    }
    assert.equal((await failureOf(call("get_keyword_volume", { keywords: ["hats"], country: "ZZ" }))).code, "invalid_params");
    assert.deepEqual(asked, []);
  });

  it("get_keyword_volume measures a country for a profile that has no city", async () => {
    const saved = await db.googleProfile.findUniqueOrThrow({ where: { id: mainProfileId }, select: { city: true } });
    await db.googleProfile.update({ where: { id: mainProfileId }, data: { city: null } });
    try {
      asked.length = 0;
      const answer = await call("get_keyword_volume", { keywords: ["running shoes"], country: "GB", idempotency_key: "country-volume-1" });
      assert.equal(answer.volumeLevel, "country");
      assert.deepEqual(answer.keywords, [{ keyword: "running shoes", monthlySearches: 500, cpc: 1.25 }]);
      assert.deepEqual(asked.map((task) => task.location_code), [2826]);
      assert.equal((await failureOf(call("get_keyword_volume", { keywords: ["running shoes"] }))).code, "no_city");
    } finally {
      await db.googleProfile.update({ where: { id: mainProfileId }, data: { city: saved.city } });
    }
  });

  it("a list created with a country keeps it and reads its volume there", async () => {
    asked.length = 0;
    const list = await call("create_keyword_list", { name: "Shoes in Spain", country: "es", keywords: ["zapatillas"] });
    assert.equal(list.country, "ES");
    const read = await call("add_keyword_list_volume", { id: list.id, idempotency_key: "country-list-volume" });
    assert.deepEqual([read.volumeLevel, read.country], ["country", "ES"]);
    assert.deepEqual(asked.map((task) => task.location_code), [2724]);
    assert.equal((await failureOf(call("create_keyword_list", { name: "Nowhere", country: "ZZ" }))).code, "invalid_params");
  });
});
